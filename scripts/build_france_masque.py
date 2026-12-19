"""Contour de la France (métropole, Corse et DROM), pour le masque de la carte.

Union des régions de public/data/geo/regions.geojson , simplifiée.
Sortie : public/data/geo/france.json, un MultiPolygon.
  - la carte s'en sert pour estomper le reste du monde et « détacher » la France,
    à la manière des cartes de mapped.earth où seule la région étudiée est dessinée.

Usage : python3 scripts/build_france_masque.py   (nécessite shapely)
"""

import json
from pathlib import Path

from shapely.geometry import mapping, shape
from shapely.geometry.polygon import orient
from shapely.ops import unary_union

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "public/data/geo/regions.geojson"
OUT = ROOT / "public/data/geo/france.json"


def arrondi(coords):
    if isinstance(coords[0], (int, float)):
        return [round(coords[0], 4), round(coords[1], 4)]
    return [arrondi(c) for c in coords]


def main():
    d = json.loads(SRC.read_text())
    geoms = [shape(f["geometry"]).buffer(0) for f in d["features"]]
    # métropole et outre-mer : les DROM restent nets quand on vole vers eux
    u = unary_union(geoms).buffer(0.002).buffer(-0.002).simplify(0.004, preserve_topology=True)
    polys = [u] if u.geom_type == "Polygon" else list(u.geoms)
    # les îlots minuscules alourdissent sans rien montrer à l'échelle du pays
    polys = [p for p in polys if p.area > 0.0004]
    # anneaux extérieurs dans le sens horaire : ils servent tels quels de trous dans le voile (dont le
    # cadre tourne dans le sens direct), et le décalage positif de l'ombre tombe hors du pays
    polys = [orient(p, -1.0) for p in polys]
    geom = {"type": "MultiPolygon", "coordinates": [arrondi(mapping(p)["coordinates"]) for p in polys]}
    # l'ombre portée suit un contour très lissé : décalée, une côte dentelée ferait des pointes
    lisse = [orient(p.simplify(0.05, preserve_topology=True), -1.0) for p in polys]
    ombre = [arrondi(list(mapping(p)["coordinates"][0])) for p in lisse if p.area > 0.01]
    props = {"nom": "France", "ombre": ombre}
    OUT.write_text(json.dumps({"type": "Feature", "properties": props, "geometry": geom}, separators=(",", ":")))
    print(f"{OUT.relative_to(ROOT)} : {len(polys)} polygones, {OUT.stat().st_size // 1024} Ko")


if __name__ == "__main__":
    main()
