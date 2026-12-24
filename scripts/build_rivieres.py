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


def periode_outremer(dept, start, end):
    """Outre-mer, la publication peut s'arrêter plus de deux ans : à défaut d'analyses récentes, les 24 derniers
    mois publiés (cinq ans en arrière au plus). None si la période courante convient ou si rien n'existe."""
    params = {"code_parametre": ",".join(PARAMS.values()), "code_departement": dept, "fields": FIELDS, "size": 1, "sort": "desc",
              "date_debut_prelevement": (end - dt.timedelta(days=5 * 365)).isoformat(), "date_fin_prelevement": end.isoformat()}
    derniere = next((r["date_prelevement"][:10] for r in (get(params) or {}).get("data", [])), None)
    if not derniere or dt.date.fromisoformat(derniere) >= start + dt.timedelta(days=90):
        return None
    fin = dt.date.fromisoformat(derniere)
    return fin - dt.timedelta(days=730), fin


def main():
    end = dt.date.today()
    start = end - dt.timedelta(days=730)
    periodes = {d: p for d in DEPTS if d.startswith("97") and (p := periode_outremer(d, start, end))}
    for d, (a, b) in periodes.items():
        print(f"{d} : dernières analyses publiées du {a} au {b}")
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
            rows = fetch(code, d, *periodes.get(d, (start, end)))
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
        # départements dont la publication est en retard : période réellement lue
        "periodes": {d: [a.isoformat(), b.isoformat()] for d, (a, b) in periodes.items()},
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
