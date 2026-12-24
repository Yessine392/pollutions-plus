#!/usr/bin/env python3
"""Construit public/data/communes.json : toutes les communes actuelles, et les anciens codes qui y mènent.

- `v` : code INSEE → [nom, lon, lat] (centre). Les fichiers de mesures (eau.json…) ne listent que les
  communes analysées : sans cette liste, une commune sans analyse n'aurait pas de fiche du tout.
- `anciens` : code d'une commune fusionnée, déléguée ou associée, ou d'un arrondissement de Paris, Lyon
  ou Marseille → code de la commune actuelle. Plusieurs sources (radon, CASIAS, SIS) gardent ces codes.

Source : geo.api.gouv.fr (DINUM, d'après le code officiel géographique de l'Insee). Bibliothèque standard.
"""
import datetime as dt
import json
import sys
import time
import urllib.request
from pathlib import Path

GEO = "https://geo.api.gouv.fr"
OUT = Path(__file__).resolve().parent.parent / "public" / "data" / "communes.json"
PLM = {"75056": range(75101, 75121), "69123": range(69381, 69390), "13055": range(13201, 13217)}


def get_json(url, tries=4):
    for k in range(tries):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": "pollutions-plus-data-build"})
            with urllib.request.urlopen(req, timeout=120) as r:
                return json.load(r)
        except Exception as e:  # noqa: BLE001
            if k == tries - 1:
                raise
            print(f"  essai {k + 1} : {e}", file=sys.stderr)
            time.sleep(3 * (k + 1))


def assembler(communes, deleguees):
    """Tables `v` et `anciens` ; un ancien code encore porté par une commune actuelle n'est jamais redirigé."""
    v = {}
    for c in communes:
        if c.get("centre"):
            lon, lat = c["centre"]["coordinates"]
            v[c["code"]] = [c["nom"], round(lon, 4), round(lat, 4)]
    liens = {x["code"]: x.get("chefLieu") for x in deleguees}
    liens.update({old: c["code"] for c in communes for old in c.get("anciensCodes") or []})
    liens.update({str(a): code for code, arr in PLM.items() for a in arr})
    return v, {old: new for old, new in sorted(liens.items()) if old not in v and new in v}


def main():
    v, anciens = assembler(
        get_json(f"{GEO}/communes?fields=code,nom,centre,anciensCodes&format=json&type=commune-actuelle"),
        get_json(f"{GEO}/communes_associees_deleguees?fields=code,chefLieu&format=json"),
    )
    if len(v) < 34000:
        raise RuntimeError(f"{len(v)} communes seulement : réponse incomplète, rien n'est écrit")
    OUT.write_text(
        json.dumps(
            {
                "source": "geo.api.gouv.fr, code officiel géographique (Insee), Licence Ouverte 2.0",
                "updated": dt.date.today().isoformat(),
                "v": v,
                "anciens": anciens,
            },
            ensure_ascii=False,
            separators=(",", ":"),
        ),
        encoding="utf-8",
    )
    print(f"OK : {len(v)} communes, {len(anciens)} anciens codes -> {OUT}")


if __name__ == "__main__":
    main()
