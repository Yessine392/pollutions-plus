#!/usr/bin/env python3
"""Construit public/data/nappes.json : qualité des eaux souterraines (nitrates, atrazine déséthyl,
somme de 20 PFAS) par point de mesure, sur les 24 derniers mois disponibles.

Source : Hub'Eau « Qualité des nappes d'eau souterraine » (banque ADES, BRGM et agences de l'eau),
Licence Ouverte. Même forme de fichier que rivieres.json. Bibliothèque standard uniquement."""
import datetime as dt
import json
import time
import urllib.parse
import urllib.request
from pathlib import Path

API = "https://hubeau.eaufrance.fr/api/v1/qualite_nappes/analyses"
OUT = Path(__file__).resolve().parent.parent / "public" / "data" / "nappes.json"
UA = {"User-Agent": "pollutions-plus-data-build"}
# clé -> (code Sandre du paramètre, codes Sandre des unités attendues : 162 mg/L, 173 mg de nitrate/L, 133 µg/L)
PARAMS = {"nno3": ("1340", ("162", "173")), "ades": ("1108", ("133",)), "npfas": ("8847", ("133",))}
FIELDS = "bss_id,nom_commune_actuel,noms_masse_eau_edl,codes_masse_eau_edl,longitude,latitude,date_debut_prelevement,resultat,code_remarque_analyse,code_unite"


def get(params, tries=4):
    url = API + "?" + urllib.parse.urlencode(params)
    for k in range(tries):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=120) as r:
                return json.loads(r.read())
        except Exception as exc:  # noqa: BLE001
            if k == tries - 1:
                # une page perdue passerait pour « plus rien à lire » : on arrête, le fichier publié reste en place
                raise SystemExit(f"échec : {url} ({exc}). On ne remplace rien") from exc
            time.sleep(3 * (k + 1))


def fetch(code, start, end):
    """Toutes les analyses d'un paramètre ; découpe la période tant qu'elle dépasse la profondeur de pagination."""
    base = {
        "code_param": code,
        "date_debut_prelevement": start.isoformat(),
        "date_fin_prelevement": end.isoformat(),
        "fields": FIELDS,
        "size": 1,
    }
    head = get(base)
    if not head or not head.get("count"):
        return []
    if head["count"] > 20000 and (end - start).days > 20:
        mid = start + (end - start) / 2
        return fetch(code, start, mid) + fetch(code, mid + dt.timedelta(days=1), end)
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


def main():
    end = dt.date.today()
    start = end - dt.timedelta(days=730)
    points = {}
    for key, (code, unites) in PARAMS.items():
        rows = fetch(code, start, end)
        kept = 0
        for r in rows:
            pid = r.get("bss_id")
            lon, lat, v = r.get("longitude"), r.get("latitude"), r.get("resultat")
            if not pid or lon is None or lat is None or v is None or str(r.get("code_unite")) not in unites:
                continue
            kept += 1
            if pid not in points:
                masses = r.get("noms_masse_eau_edl") or []
                nom = (r.get("nom_commune_actuel") or "").strip()
                if masses:
                    nom = f"{nom} · {masses[0]}" if nom else masses[0]
                points[pid] = {"nom": nom, "lon": lon, "lat": lat, "masses": r.get("codes_masse_eau_edl") or []}
            # remarque 1 : résultat quantifié ; sinon la valeur n'est que le seuil du laboratoire
            quant = str(r.get("code_remarque_analyse")) == "1"
            val = float(v) if quant else 0.0
            agg = points[pid].setdefault(key, {"max": 0.0, "sum": 0.0, "n": 0, "nq": 0, "date": ""})
            agg["n"] += 1
            agg["sum"] += val
            if quant:
                agg["nq"] += 1
            if val > agg["max"]:
                agg["max"] = val
            date = (r.get("date_debut_prelevement") or "")[:10]
            if date > agg["date"]:
                agg["date"] = date
        print(f"{key} ({code}) : {len(rows)} analyses, {kept} retenues")

        if not kept:
            raise SystemExit(f"aucune analyse retenue pour {key} : unité inattendue ? On ne remplace rien")

    if len(points) < 500:
        raise SystemExit("trop peu de points : réponse Hub'Eau suspecte, on ne remplace rien")
    cols = ["code", "nom", "lon", "lat"]
    for k in PARAMS:
        cols += [f"{k}_max", f"{k}_moy", f"{k}_n", f"{k}_nq", f"{k}_date"]
    # codes des masses d'eau captées, séparés par une espace : le lien avec public/data/geo/nappes.json
    cols.append("masses")
    out = []
    for pid, s in points.items():
        row = [pid, s["nom"][:80], round(s["lon"], 5), round(s["lat"], 5)]
        for k in PARAMS:
            a = s.get(k)
            if a:
                row += [round(a["max"], 3), round(a["sum"] / a["n"], 3), a["n"], a["nq"], a["date"]]
            else:
                row += [None, None, 0, 0, None]
        row.append(" ".join(s["masses"]))
        out.append(row)
    OUT.write_text(json.dumps({
        "source": "Hub'Eau, qualité des nappes d'eau souterraine (ADES : BRGM, agences de l'eau, ARS)",
        "updated": dt.datetime.now(dt.timezone.utc).isoformat(timespec="seconds"),
        "debut": start.isoformat(),
        "columns": cols,
        "rows": out,
    }, ensure_ascii=False, separators=(",", ":")))
    print(f"OK : {len(out)} points -> {OUT} ({OUT.stat().st_size // 1024} Ko)")


if __name__ == "__main__":
    main()
