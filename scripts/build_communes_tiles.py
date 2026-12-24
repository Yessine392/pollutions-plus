#!/usr/bin/env python3
"""Découpe les contours des communes (public/data/geo/communes.geojson) en tuiles vectorielles
statiques (Mapbox Vector Tile, couche « commune », identifiant numérique tiré du code INSEE), du zoom 3 au zoom 8 (la carte passe ensuite aux tuiles IGN Admin Express).

La carte ne charge plus 7 Mo de GeoJSON à découper dans le navigateur : elle ne lit que les
quelques tuiles visibles, déjà simplifiées pour leur zoom. Les contours ne changent pas d'un mois
à l'autre : le script ne tourne qu'à la main, quand communes.geojson change.

Dépendances : pip install shapely mapbox-vector-tile
Sortie : public/data/geo/communes/{z}/{x}/{y}.pbf, compressées en gzip (tuiles vides omises)"""
import gzip
import json
import math
import os
import shutil

import mapbox_vector_tile
from shapely.geometry import box, shape
from shapely.ops import transform, unary_union
from shapely import make_valid, set_precision

ROOT = os.path.join(os.path.dirname(__file__), "..", "public", "data", "geo")
OUT = os.path.join(ROOT, "communes")
ZMIN, ZMAX = 3, 8
EXTENT = 4096
BUFFER = 64 / EXTENT  # marge autour de chaque tuile, en part de tuile, pour éviter les coutures
R = 6378137.0
WORLD = 2 * math.pi * R  # largeur du monde en mètres Web Mercator


def merc(x, y, z=None):
    lat = max(min(y, 85.05), -85.05)
    return (math.radians(x) * R, math.log(math.tan(math.pi / 4 + math.radians(lat) / 2)) * R)


def num_id(code):
    """Identifiant numérique de la commune, plus léger qu'une chaîne dans la tuile :
    le code INSEE tel quel, la Corse 2A/2B devenant 200/201 (200004 pour 2A004).
    Le client fait la même conversion (comIdNum dans PollutionMap.tsx)."""
    return int(code.replace("2A", "200").replace("2B", "201"))


def tile_bounds(z, x, y):
    size = WORLD / 2**z
    minx = -WORLD / 2 + x * size
    maxy = WORLD / 2 - y * size
    return minx, maxy - size, minx + size, maxy


def tile_range(z, minx, miny, maxx, maxy):
    size = WORLD / 2**z
    tx0 = int((minx + WORLD / 2) // size)
    tx1 = int((maxx + WORLD / 2) // size)
    ty0 = int((WORLD / 2 - maxy) // size)
    ty1 = int((WORLD / 2 - miny) // size)
    return range(tx0, tx1 + 1), range(ty0, ty1 + 1)


def decouper(feats, out, zmin, zmax, couche, marge=BUFFER):
    """Tuiles d'une couche, débordant de `marge` (part de tuile). `feats` : [(identifiant numérique ou None, propriétés, géométrie en longitude et latitude)]."""
    feats = [(i, p, make_valid(transform(lambda x, y, z=None: merc(x, y), g))) for i, p, g in feats]
    feats = [f for f in feats if not f[2].is_empty]
    print(f"{len(feats)} contours")
    shutil.rmtree(out, ignore_errors=True)
    total = 0
    count = 0
    for z in range(zmin, zmax + 1):
        size = WORLD / 2**z
        # un demi-pixel d'une tuile affichée en 512 px : invisible, mais divise le poids des petits zooms
        tol = size / 1024
        tiles: dict[tuple[int, int], list] = {}
        for i, p, g in feats:
            s = g.simplify(tol, preserve_topology=True) if z < zmax else g
            if s.is_empty:
                continue
            xs, ys = tile_range(z, *s.bounds)
            for tx in xs:
                for ty in ys:
                    tiles.setdefault((tx, ty), []).append((i, p, s))
        zbytes = 0
        for (tx, ty), items in tiles.items():
            minx, miny, maxx, maxy = tile_bounds(z, tx, ty)
            pad = size * marge
            clip = box(minx - pad, miny - pad, maxx + pad, maxy + pad)
            features = []
            for i, p, g in items:
                c = g.intersection(clip) if not clip.contains(g) else g
                if c.is_empty or c.geom_type not in ("Polygon", "MultiPolygon", "GeometryCollection"):
                    continue
                if c.geom_type == "GeometryCollection":
                    polys = [q for q in c.geoms if q.geom_type in ("Polygon", "MultiPolygon")]
                    if not polys:
                        continue
                    c = unary_union(polys)
                features.append({"geometry": c, "properties": p, **({} if i is None else {"id": i})})
            if not features:
                continue
            data = mapbox_vector_tile.encode(
                [{"name": couche, "features": features}],
                default_options={"quantize_bounds": (minx, miny, maxx, maxy), "extents": EXTENT if z == zmax else 2048},
            )
            path = os.path.join(out, str(z), str(tx))
            os.makedirs(path, exist_ok=True)
            # compressées d'avance : le site les sert avec Content-Encoding: gzip (next.config.ts),
            # le navigateur les décompresse seul. mtime=0 : fichiers identiques d'une exécution à l'autre
            data = gzip.compress(data, compresslevel=9, mtime=0)
            with open(os.path.join(path, f"{ty}.pbf"), "wb") as f:
                f.write(data)
            zbytes += len(data)
            count += 1
        total += zbytes
        print(f"z{z}: {len(tiles)} tuiles, {zbytes / 1e6:.2f} Mo")
    print(f"{count} tuiles, {total / 1e6:.2f} Mo")


def main():
    with open(os.path.join(ROOT, "communes.geojson"), encoding="utf-8") as f:
        fc = json.load(f)
    decouper([(num_id(ft["properties"]["code_insee"]), {}, shape(ft["geometry"])) for ft in fc["features"] if ft.get("geometry")], OUT, ZMIN, ZMAX, "commune")


if __name__ == "__main__":
    main()
