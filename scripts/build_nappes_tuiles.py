#!/usr/bin/env python3
"""Contours des nappes pour la carte, tirés de public/data/geo/nappes.json (build_nappes_contours.py) :

- geo/nappes/{z}/{x}/{y}.pbf : tuiles vectorielles, couche « nappe », propriété « code » (survol, clic, vue de près) ;
- geo/nappes-noms.json : pour chaque nappe, son nom et la place de son étiquette, au plus large de son étendue.

    pip install shapely mapbox-vector-tile && python scripts/build_nappes_tuiles.py"""
import json
import math
import re
from pathlib import Path

import shapely
from shapely.geometry import shape

from build_communes_tiles import decouper

GEO = Path(__file__).resolve().parent.parent / "public" / "data" / "geo"
PETITS = {"de", "du", "des", "la", "le", "les", "et", "en", "à", "au", "aux", "sur", "sous", "entre", "dans", "par"}


def nettoyer(nom):
    """Nom officiel lisible : certains bassins écrivent tout en capitales, avec des espaces en trop."""
    nom = re.sub(r"\s+", " ", nom).strip(" .-")
    if nom != nom.upper():
        return nom
    mots = [m if m in PETITS else re.sub(r"(^|[-'’(])(\w)", lambda k: k[1] + k[2].upper(), m) for m in nom.lower().split(" ")]
    return " ".join(mots)[0].upper() + " ".join(mots)[1:]


def main():
    f = json.loads((GEO / "nappes.json").read_text())
    noms, contours = {}, []
    for a in f["features"]:
        g = shapely.make_valid(shape(a["geometry"]))
        code = a["properties"]["code"]
        contours.append((None, {"code": code}, g))
        grand = max(shapely.get_parts(g), key=lambda p: p.area)
        # degrés de longitude ramenés à ceux de latitude, pour un vrai cercle
        k = math.cos(math.radians(grand.centroid.y))
        l = shapely.maximum_inscribed_circle(shapely.transform(grand, lambda c: c * [k, 1]), 0.01)
        x, y = l.coords[0]
        noms[code] = [nettoyer(a["properties"]["nom"]), round(x / k, 3), round(y, 3), round(l.length * 111)]
    decouper(contours, str(GEO / "nappes"), 4, 9, "nappe", marge=0.07)  # les berges sont des traits larges, ombre comprise : leur coupe doit rester hors de la tuile
    (GEO / "nappes-noms.json").write_text(json.dumps({"source": f["source"], "columns": ["nom", "lon", "lat", "rayon_km"], "v": noms}, ensure_ascii=False, separators=(",", ":")))


if __name__ == "__main__":
    main()
