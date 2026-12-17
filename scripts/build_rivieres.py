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
PARAMS = {"no3": "1340", "gly": "1506", "ampa": "1907"}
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


def main():
    end = dt.date.today()
    start = end - dt.timedelta(days=730)
    stations = {}
    for key, code in PARAMS.items():
        total = 0
        for d in DEPTS:
            rows = fetch(code, d, start, end)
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
        "columns": cols,
        "rows": rows,
    }, ensure_ascii=False, separators=(",", ":")))
    print(f"OK : {len(rows)} stations -> {OUT} ({OUT.stat().st_size // 1024} Ko)")


if __name__ == "__main__":
    main()
