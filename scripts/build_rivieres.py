#!/usr/bin/env python3
"""Construit public/data/rivieres.json : qualité des rivières (nitrates, glyphosate, AMPA)
par station de mesure, sur les 24 derniers mois disponibles.

Source : Hub'Eau « Qualité des cours d'eau » v2 (analyse_pc), données des agences de l'eau
et de l'OFB, Licence Ouverte. Bibliothèque standard uniquement."""
import datetime as dt
import json
import time
import urllib.parse
import urllib.request
from pathlib import Path

API = "https://hubeau.eaufrance.fr/api/v2/qualite_rivieres/analyse_pc"
OUT = Path(__file__).resolve().parent.parent / "public" / "data" / "rivieres.json"
UA = {"User-Agent": "pollutions-plus-data-build"}
OUT_MOIS = OUT.with_name("rivieres_mois.json")
PARAMS = {"no3": "1340", "gly": "1506", "ampa": "1907"}
REFS = {"no3": 50, "gly": 0.1, "ampa": 0.1}
# les deux premiers chiffres du code d'une station désignent son grand bassin (agence de l'eau)
BASSINS = {"01": "Artois-Picardie", "02": "Rhin-Meuse", "03": "Seine-Normandie", "04": "Loire-Bretagne", "05": "Adour-Garonne", "06": "Rhône-Méditerranée-Corse"}
FIELDS = "code_station,libelle_station,date_prelevement,resultat,code_remarque,longitude,latitude"
DEPTS = [f"{i:02d}" for i in range(1, 96) if i != 20] + ["2A", "2B", "971", "972", "973", "974", "976"]


def get(params, tries=4):
    url = API + "?" + urllib.parse.urlencode(params)
    for k in range(tries):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=120) as r:
                return json.loads(r.read())
        except Exception as exc:  # noqa: BLE001
            if k == tries - 1:
                print("échec :", url, exc)
                return None
            time.sleep(3 * (k + 1))


def fetch(code, dept, start, end):
    """Toutes les analyses d'un paramètre dans un département ; découpe la période si > 20 000."""
    base = {
        "code_parametre": code,
        "code_departement": dept,
        "date_debut_prelevement": start.isoformat(),
        "date_fin_prelevement": end.isoformat(),
        "fields": FIELDS,
        "size": 1,
    }
    head = get(base)
    if not head or not head.get("count"):
        return []
    if head["count"] > 20000 and (end - start).days > 40:
        mid = start + (end - start) / 2
        return fetch(code, dept, start, mid) + fetch(code, dept, mid + dt.timedelta(days=1), end)
    out = []
    page = 1
    while True:
        j = get({**base, "size": 5000, "page": page})
        if not j:
            break
        out += j.get("data", [])
        if not j.get("next") or page * 5000 >= 20000:
            break
        page += 1
    return out


RETARD = dt.timedelta(days=90)  # une publication arrêtée dans les trois premiers mois de la fenêtre compte comme en retard
DEUX_ANS = dt.timedelta(days=730)


def groupe(dept, station):
    """Qui publie : un territoire d'outre-mer (« 972 ») ou une agence de l'eau (« 02 », début du code station)."""
    if dept.startswith("97"):
        return dept
    return station[:2] if station[:2] in BASSINS else None


def periodes_en_retard(jours, start):
    """Publication arrêtée depuis presque deux ans : on garde les derniers mois publiés plutôt qu'une carte vide.
    `jours` : groupe -> station -> jours d'analyse. Quelques stations encore suivies ne suffisent pas (Artois-Picardie :
    9 sur plusieurs centaines) : l'arrêt se juge au nombre de stations, sur l'année qui précède et depuis."""
    borne = start + RETARD
    limite, un_an = borne.isoformat(), (borne - dt.timedelta(days=365)).isoformat()
    out = {}
    for g, stations in jours.items():
        avant = [max(j for j in js if j < limite) for js in stations.values() if any(un_an <= j < limite for j in js)]
        depuis = [max(js) for js in stations.values() if max(js) >= limite]
        if depuis and len(depuis) * 2 >= len(avant):
            continue
        arret = max(avant or [max(js) for js in stations.values()])
        fin = max([arret, *depuis])
        out[g] = (dt.date.fromisoformat(arret) - DEUX_ANS, dt.date.fromisoformat(fin))
    return dict(sorted(out.items()))


def collecter(start, end):
    """Analyses par paramètre et département, et périodes des publications en retard. Un an de plus que la fenêtre
    est lu partout, cinq ans outre-mer, pour voir qui a cessé de publier."""
    lues, jours = {}, {}
    debuts = {d: end - dt.timedelta(days=5 * 365) if d.startswith("97") else start - dt.timedelta(days=365) for d in DEPTS}
    for key, code in PARAMS.items():
        for d in DEPTS:
            lues[key, d] = fetch(code, d, debuts[d], end)
            for r in lues[key, d]:
                g, jour = groupe(d, r.get("code_station") or ""), (r.get("date_prelevement") or "")[:10]
                if g and jour:
                    jours.setdefault(g, {}).setdefault(r["code_station"], set()).add(jour)
    periodes = periodes_en_retard(jours, start)
    # agences en retard : la première des deux années manque encore
    for (key, d), rows in lues.items():
        manque = [periodes[g][0] for g in {groupe(d, r.get("code_station") or "") for r in rows} if g in periodes]
        if manque and min(manque) < debuts[d]:
            rows += fetch(PARAMS[key], d, min(manque), debuts[d] - dt.timedelta(days=1))
    def garde(d, r):
        a, b = periodes.get(groupe(d, r.get("code_station") or ""), (start, end))
        return a.isoformat() <= (r.get("date_prelevement") or "")[:10] <= b.isoformat()
    return {k: [r for r in rows if garde(k[1], r)] for k, rows in lues.items()}, periodes


def main():
    end = dt.date.today()
    start = end - DEUX_ANS
    analyses, periodes = collecter(start, end)
    for g, (a, b) in periodes.items():
        print(f"{g} : publication en retard, analyses du {a} au {b}")
    stations = {}
    # séries mensuelles : zone -> paramètre -> mois -> [analyses, dépassements du repère, somme]
    mois = {"fr": {}, "dep": {}, "bassin": {}}

    def add_month(group, zone, key, month, val):
        cell = mois[group].setdefault(zone, {}).setdefault(key, {}).setdefault(month, [0, 0, 0.0])
        cell[0] += 1
        if val > REFS[key]:
            cell[1] += 1
        cell[2] += val
    for key, code in PARAMS.items():
        total = 0
        for d in DEPTS:
            rows = analyses[key, d]
            total += len(rows)
            for r in rows:
                sc = r.get("code_station")
                lon, lat, v = r.get("longitude"), r.get("latitude"), r.get("resultat")
                if not sc or lon is None or lat is None or v is None:
                    continue
                s = stations.setdefault(sc, {"nom": (r.get("libelle_station") or "").strip(), "lon": lon, "lat": lat})
                quant = str(r.get("code_remarque")) == "1"
                val = float(v) if quant else 0.0
                agg = s.setdefault(key, {"max": 0.0, "sum": 0.0, "n": 0, "nq": 0, "date": ""})
                agg["n"] += 1
                agg["sum"] += val
                if quant:
                    agg["nq"] += 1
                if val > agg["max"]:
                    agg["max"] = val
                if r.get("date_prelevement", "") > agg["date"]:
                    agg["date"] = r["date_prelevement"]
                month = (r.get("date_prelevement") or "")[:7]
                if len(month) == 7:
                    mois["fr"].setdefault("fr", {})
                    add_month("fr", "fr", key, month, val)
                    add_month("dep", d, key, month, val)
                    if sc[:2] in BASSINS:
                        add_month("bassin", sc[:2], key, month, val)
        print(f"{key} ({code}) : {total} analyses")

    cols = ["code", "nom", "lon", "lat"]
    for k in PARAMS:
        cols += [f"{k}_max", f"{k}_moy", f"{k}_n", f"{k}_nq", f"{k}_date"]
    rows = []
    for sc, s in stations.items():
        row = [sc, s["nom"].title()[:70], round(s["lon"], 5), round(s["lat"], 5)]
        for k in PARAMS:
            a = s.get(k)
            if a:
                row += [round(a["max"], 3), round(a["sum"] / a["n"], 3), a["n"], a["nq"], a["date"]]
            else:
                row += [None, None, 0, 0, None]
        rows.append(row)
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps({
        "source": "Hub'Eau, qualité des cours d'eau (agences de l'eau, OFB)",
        "updated": dt.datetime.now(dt.timezone.utc).isoformat(timespec="seconds"),
        "debut": start.isoformat(),
        # publications en retard, par territoire d'outre-mer (« 972 ») ou agence de l'eau (« 02 ») : période lue
        "periodes": {g: [a.isoformat(), b.isoformat()] for g, (a, b) in periodes.items()},
        "columns": cols,
        "rows": rows,
    }, ensure_ascii=False, separators=(",", ":")))
    months = []
    cur = dt.date(start.year, start.month, 1)
    while cur <= end:
        months.append(cur.strftime("%Y-%m"))
        cur = dt.date(cur.year + (cur.month == 12), cur.month % 12 + 1, 1)
    # les derniers mois ne sont pas encore publiés par les agences : on coupe la fin tant qu'elle est presque vide
    tot = [sum(s.get(month, [0])[0] for s in mois["fr"]["fr"].values()) for month in months]
    seuil = 0.2 * sorted(tot)[len(tot) // 2]
    while len(months) > 6 and tot[len(months) - 1] < seuil:
        months.pop()
    out_mois = {"months": months, "refs": REFS, "bassins": BASSINS}
    for group, zones in mois.items():
        out_mois[group] = {
            zone: {
                key: [
                    [m[0], m[1], round(m[2] / m[0], 4)] if (m := series.get(month)) else [0, 0, None]
                    for month in months
                ]
                for key, series in params.items()
            }
            for zone, params in zones.items()
        }
    OUT_MOIS.write_text(json.dumps(out_mois, ensure_ascii=False, separators=(",", ":")))
    print(f"OK : {len(months)} mois -> {OUT_MOIS} ({OUT_MOIS.stat().st_size // 1024} Ko)")
    print(f"OK : {len(rows)} stations -> {OUT} ({OUT.stat().st_size // 1024} Ko)")


if __name__ == "__main__":
    main()
