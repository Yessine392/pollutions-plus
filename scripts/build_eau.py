#!/usr/bin/env python3
"""Construit public/data/eau.json : pire valeur et dernière valeur mesurées sur 12 mois,
par commune, pour les PFAS (somme de 20), les nitrates et le total des pesticides,
à partir de l'API Hub'Eau « Qualité de l'eau potable » (contrôle sanitaire des ARS).

Bibliothèque standard uniquement. Lancé chaque mois par GitHub Actions.
"""
import datetime as dt
import json
import sys
import time
import urllib.parse
import urllib.request
from pathlib import Path

HUBEAU = "https://hubeau.eaufrance.fr/api/v1/qualite_eau_potable/resultats_dis"
GEO = "https://geo.api.gouv.fr/communes?fields=code,nom,centre&format=json&type=commune-actuelle"
PARAMS = {"pfas": "8847", "no3": "1340", "pest": "6276"}
FIELDS = "code_commune,nom_commune,resultat_numerique,date_prelevement"
DEPTS = [f"{i:02d}" for i in range(1, 96) if i != 20] + ["2A", "2B", "971", "972", "973", "974", "976"]
OUT = Path(__file__).resolve().parent.parent / "public" / "data" / "eau.json"


def get_json(url, tries=4):
    for k in range(tries):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": "pollutions-plus-data-build"})
            with urllib.request.urlopen(req, timeout=120) as r:
                return json.load(r)
        except Exception as e:  # noqa: BLE001
            if k == tries - 1:
                raise
            print(f"  retry {k + 1} after {e}", file=sys.stderr)
            time.sleep(3 * (k + 1))


def fetch_param(code, dept, date_min):
    rows, page = [], 1
    while True:
        q = urllib.parse.urlencode(
            {
                "code_parametre": code,
                "code_departement": dept,
                "date_min_prelevement": date_min,
                "fields": FIELDS,
                "size": 5000,
                "page": page,
            }
        )
        data = get_json(f"{HUBEAU}?{q}")
        batch = data.get("data", [])
        rows.extend(batch)
        if len(batch) < 5000 or page * 5000 >= 20000:
            return rows
        page += 1


def main():
    today = dt.date.today()
    date_min = (today - dt.timedelta(days=365)).isoformat()

    print("Communes (geo.api.gouv.fr)…")
    centres = {}
    for c in get_json(GEO):
        if c.get("centre"):
            lon, lat = c["centre"]["coordinates"]
            centres[c["code"]] = (c["nom"], round(lon, 4), round(lat, 4))

    agg = {}  # code -> {"nom":..., key: [max, last, lastDate, n]}
    for key, code in PARAMS.items():
        for dept in DEPTS:
            rows = fetch_param(code, dept, date_min)
            print(f"{key} {dept}: {len(rows)}")
            for r in rows:
                cc = r.get("code_commune")
                v = r.get("resultat_numerique")
                d = (r.get("date_prelevement") or "")[:10]
                if not cc or v is None:
                    continue
                a = agg.setdefault(cc, {"nom": r.get("nom_commune")})
                s = a.setdefault(key, [0.0, 0.0, "", 0])
                s[0] = max(s[0], v)
                if d >= s[2]:
                    s[1], s[2] = v, d
                s[3] += 1

    out_rows = []
    for cc, a in agg.items():
        if cc not in centres:
            continue
        nom, lon, lat = centres[cc]
        row = [cc, nom, lon, lat]
        for key in PARAMS:
            s = a.get(key)
            row += [round(s[0], 4), round(s[1], 4), s[2], s[3]] if s else [None, None, None, 0]
        out_rows.append(row)

    payload = {
        "updated": today.isoformat(),
        "period": {"from": date_min, "to": today.isoformat()},
        "source": "Hub'Eau, qualité de l'eau potable (contrôle sanitaire des ARS, ministère de la Santé), Licence Ouverte 2.0",
        "columns": ["code", "nom", "lon", "lat"]
        + [f"{k}_{f}" for k in PARAMS for f in ("max", "last", "date", "n")],
        "rows": out_rows,
    }
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(payload, ensure_ascii=False, separators=(",", ":")))
    print(f"OK : {len(out_rows)} communes -> {OUT}")


if __name__ == "__main__":
    main()
