#!/usr/bin/env python3
"""Construit scripts/navires_eaux.json : la part de chaque maille de 0,1° située dans les eaux françaises de
métropole, et le tracé simplifié de leur limite au large. À relancer seulement si cette limite change.

Source : Flanders Marine Institute, Marine Regions, Maritime Boundaries (zones économiques exclusives),
CC BY 4.0, https://www.marineregions.org/. Le contour d'origine n'est pas republié : on n'en garde que des
parts de maille et une ligne lissée, bonne pour dessiner, pas pour naviguer ni pour trancher un litige.
Les zones de régime partagé avec l'Espagne et l'Italie ne sont pas comptées.

Usage : python scripts/navires_eaux.py zee.geojson terres.geojson   (demande shapely et pyproj)
  zee.geojson    : WFS MarineRegions:eez, iso_ter1 = 'FRA' (champ pol_type)
  terres.geojson : pays voisins, Natural Earth, pour ne pas suivre la côte
"""
import json
import sys
from pathlib import Path

import shapely
from pyproj import Transformer
from shapely.geometry import box, shape
from shapely.ops import transform, unary_union

ICI = Path(__file__).resolve().parent
OUEST, EST, SUD, NORD = -105, 110, 405, 525  # dixièmes de degré


def mer(lon, lat):
    """0 : Manche et mer du Nord, 1 : Atlantique, 2 : Méditerranée"""
    if lon > 2.9 and lat < 44.2:
        return 2
    return 0 if lat > 48.4 and lon > -6 else 1


def main(zee, terres):
    eaux = unary_union([shape(f["geometry"]) for f in json.load(open(zee))["features"] if f["properties"]["pol_type"] == "200NM"])
    shapely.prepare(eaux)
    mailles = []
    for x in range(OUEST, EST):
        for y in range(SUD, NORD):
            c = box(x / 10, y / 10, (x + 1) / 10, (y + 1) / 10)
            if not eaux.intersects(c):
                continue
            part = 1 if eaux.contains(c) else eaux.intersection(c).area / c.area
            if part >= 0.005:
                mailles.append([x, y, round(part, 2), mer(x / 10 + 0.05, y / 10 + 0.05)])

    # la limite au large : le contour moins ce qui longe une côte
    vers, retour = (Transformer.from_crs(a, b, always_xy=True).transform for a, b in ((4326, 2154), (2154, 4326)))
    cadre = box(-12, 38, 16, 56)
    pays = [transform(vers, shape(f["geometry"]).buffer(0).intersection(cadre)).buffer(0) for f in json.load(open(terres))["features"]]
    deps = json.load(open(ICI.parent / "public/data/geo/departements.geojson"))["features"]
    france = [transform(vers, shape(f["geometry"])).buffer(100) for f in deps if f["geometry"] and str(f["properties"].get("code", ""))[:2] not in ("97", "98")]
    cotes = unary_union(pays + france).buffer(9000)
    bords = unary_union([transform(vers, p).exterior for p in getattr(eaux, "geoms", [eaux])]).difference(cotes)
    lignes = shapely.line_merge(bords)
    limite = []
    for ligne in getattr(lignes, "geoms", [lignes]):
        if ligne.length < 25000:
            continue
        p = shapely.get_coordinates(ligne.simplify(700))
        lon, lat = retour(p[:, 0], p[:, 1])
        limite.append([[round(float(a), 2), round(float(b), 2)] for a, b in zip(lon, lat)])
    sortie = {
        "source": "Flanders Marine Institute, Marine Regions (CC BY 4.0), parts de maille et limite simplifiée",
        "colonnes": ["x", "y", "part", "mer"],
        "mailles": mailles,
        "limite": limite,
    }
    (ICI / "navires_eaux.json").write_text(json.dumps(sortie, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
    print(len(mailles), "mailles,", len(limite), "lignes,", sum(map(len, limite)), "points")


if __name__ == "__main__":
    main(*sys.argv[1:3])
