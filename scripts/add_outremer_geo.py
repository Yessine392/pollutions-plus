#!/usr/bin/env python3
"""Ajoute les cinq départements et régions d'outre-mer (Guadeloupe, Martinique, Guyane,
La Réunion, Mayotte) aux contours du site : public/data/geo/communes.geojson,
departements.geojson et regions.geojson. Les contours viennent du même jeu que la métropole
(IGN Admin Express via gregoiredavid/france-geojson, fichiers « avec-outre-mer »), simplifiés
et arrondis comme les contours déjà présents. Le script est idempotent : il remplace les
entités d'outre-mer s'il les trouve déjà.

À lancer à la main (les contours ne changent pas), puis : python scripts/build_communes_tiles.py
et python scripts/build_territoires.py.
Dépendance : pip install shapely"""
import json
import os
import urllib.request

from shapely.geometry import mapping, shape
from shapely import make_valid

ROOT = os.path.join(os.path.dirname(__file__), "..", "public", "data", "geo")
SRC = "https://raw.githubusercontent.com/gregoiredavid/france-geojson/master/"
DROM_DEPS = {"971", "972", "973", "974", "976"}
DROM_REGS = {"01", "02", "03", "04", "06"}


def get(name):
    cache = os.environ.get("GEO_CACHE")
    if cache and os.path.exists(os.path.join(cache, name)):
        with open(os.path.join(cache, name), encoding="utf-8") as f:
            return json.load(f)
    req = urllib.request.Request(SRC + name, headers={"User-Agent": "pollutions-plus-data-build"})
    with urllib.request.urlopen(req, timeout=300) as r:
        return json.loads(r.read())


def rounded(geom, nd):
    def rr(c):
        if isinstance(c[0], (int, float)):
            return [round(c[0], nd), round(c[1], nd)]
        return [rr(x) for x in c]

    g = mapping(geom)
    return {"type": g["type"], "coordinates": rr(g["coordinates"])}


def simplify(geom_json, tol, nd):
    g = make_valid(shape(geom_json)).simplify(tol, preserve_topology=True)
    if g.geom_type == "GeometryCollection":
        g = max((p for p in g.geoms if p.area > 0), key=lambda p: p.area)
    return rounded(g, nd)


def merge(target, src_name, is_drom, props, tol, nd):
    path = os.path.join(ROOT, target)
    with open(path, encoding="utf-8") as f:
        fc = json.load(f)
    key = "code_insee" if "code_insee" in fc["features"][0]["properties"] else "code"
    keep = [f for f in fc["features"] if not is_drom(f["properties"][key])]
    add = []
    for f in get(src_name)["features"]:
        code = f["properties"]["code"]
        if not is_drom(code):
            continue
        add.append({"type": "Feature", "properties": props(f["properties"]), "geometry": simplify(f["geometry"], tol, nd)})
    fc["features"] = keep + sorted(add, key=lambda f: f["properties"][key])
    with open(path, "w", encoding="utf-8") as f:
        if target == "communes.geojson":  # une commune par ligne, comme le fichier d'origine (diffs lisibles)
            dump = lambda ft: json.dumps({"type": "Feature", "geometry": ft["geometry"], "properties": ft["properties"]},
                                         ensure_ascii=False, separators=(",", ":"))
            f.write('{"type":"FeatureCollection", "features": [\n' + ",\n".join(dump(ft) for ft in fc["features"]) + "\n]}\n")
        else:
            json.dump(fc, f, ensure_ascii=False, separators=(",", ":"))
    print(f"{target} : {len(keep)} + {len(add)} entités d'outre-mer")


def silhouettes():
    """Petites silhouettes SVG (boîte 100 × 100) et emprise de chaque territoire, pour les encarts
    de la carte : public/data/geo/outremer.json. La métropole (avec la Corse) sert de bouton retour."""
    import math
    from shapely.ops import unary_union

    with open(os.path.join(ROOT, "departements.geojson"), encoding="utf-8") as f:
        deps = json.load(f)["features"]
    groups = {c: [d for d in deps if d["properties"]["code"] == c] for c in sorted(DROM_DEPS)}
    groups["fx"] = [d for d in deps if d["properties"]["code"] not in DROM_DEPS]
    noms = {d["properties"]["code"]: d["properties"]["nom"] for d in deps}
    out = []
    for code, feats in groups.items():
        g = unary_union([make_valid(shape(d["geometry"])) for d in feats])
        x0, y0, x1, y1 = g.bounds
        k = math.cos(math.radians((y0 + y1) / 2))  # équirectangulaire corrigée : formes non écrasées
        w, h = (x1 - x0) * k, (y1 - y0)
        s = 92 / max(w, h)
        ox, oy = (100 - w * s) / 2, (100 - h * s) / 2
        gs = g.simplify(max(w, h) / 160, preserve_topology=True)
        polys = list(gs.geoms) if gs.geom_type == "MultiPolygon" else [gs]
        d = ""
        for p in polys:
            if p.area < g.area * 0.0004:  # îlots invisibles à cette taille
                continue
            pts = [(ox + (x - x0) * k * s, oy + (y1 - y) * s) for x, y in p.exterior.coords]
            d += "M" + "L".join(f"{x:.1f} {y:.1f}" for x, y in pts) + "Z"
        out.append({"code": code, "nom": "Métropole" if code == "fx" else noms[code],
                    "bbox": [round(x0, 3), round(y0, 3), round(x1, 3), round(y1, 3)], "d": d})
    with open(os.path.join(ROOT, "outremer.json"), "w", encoding="utf-8") as f:
        json.dump(out, f, ensure_ascii=False, separators=(",", ":"))
    print("outremer.json :", ", ".join(f"{o['nom']} ({len(o['d'])} car.)" for o in out))


def main():
    merge("communes.geojson", "communes-avec-outre-mer.geojson", lambda c: c[:3] in DROM_DEPS,
          lambda p: {"code_insee": p["code"]}, 0.0008, 3)
    merge("departements.geojson", "departements-avec-outre-mer.geojson", lambda c: c in DROM_DEPS,
          lambda p: {"code": p["code"], "nom": p["nom"]}, 0.002, 4)
    merge("regions.geojson", "regions-avec-outre-mer.geojson", lambda c: c in DROM_REGS,
          lambda p: {"code": p["code"], "nom": p["nom"]}, 0.002, 4)
    silhouettes()


if __name__ == "__main__":
    main()
