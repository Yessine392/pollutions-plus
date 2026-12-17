#!/usr/bin/env python3
"""Prépare public/data/geo/cours_eau.json : le tracé simplifié des grands cours d'eau qui traversent
la France, orienté de l'amont vers l'aval. À lancer à la main (une fois) :

    python scripts/prep_cours_eau.py rivieres1.geojson rivieres2.geojson cotes.geojson

Entrées : Natural Earth 1:10m (rivers_lake_centerlines, rivers_europe) et 1:50m (coastline), domaine public.
Le sens d'écoulement est déduit de la géométrie : l'aval est l'extrémité qui touche la mer ou un autre cours d'eau."""
import json
import math
import sys
from pathlib import Path

OUT = Path(__file__).resolve().parent.parent / "public" / "data" / "geo" / "cours_eau.json"
BOX = (-5.3, 42.2, 8.4, 51.2)
NOMS = {"Maas": "Meuse", "Mosel": "Moselle", "Schelde": "Escaut", "Rhine": "Rhin", "Sane": "Saône", "Rhne": "Rhône", "Aar": None}


def km(a, b):
    k = math.cos(math.radians((a[1] + b[1]) / 2))
    return math.hypot((a[0] - b[0]) * 111.32 * k, (a[1] - b[1]) * 110.57)


def lines_of(geom):
    return geom["coordinates"] if geom["type"] == "MultiLineString" else [geom["coordinates"]]


def chain(parts):
    """Recolle bout à bout les morceaux d'un même cours d'eau."""
    parts = [list(p) for p in parts if len(p) > 1]
    line = parts.pop(0)
    while parts:
        best = None
        for i, p in enumerate(parts):
            for rev in (False, True):
                q = p[::-1] if rev else p
                for at_end in (True, False):
                    d = km(line[-1], q[0]) if at_end else km(q[-1], line[0])
                    if best is None or d < best[0]:
                        best = (d, i, q, at_end)
        d, i, q, at_end = best
        parts.pop(i)
        if d > 30:
            continue  # morceau isolé, on l'ignore
        line = line + q if at_end else q + line
    return line


def near(p, pts, lim):
    return any(abs(p[0] - q[0]) < 0.5 and abs(p[1] - q[1]) < 0.4 and km(p, q) < lim for q in pts)


def main():
    rivers = {}
    for path in sys.argv[1:3]:
        for f in json.load(open(path, encoding="utf-8"))["features"]:
            g = f.get("geometry")
            p = f["properties"]
            name = p.get("name")
            if not g or not name:
                continue
            name = NOMS.get(name, name)
            if name:
                rivers.setdefault(name, []).extend(lines_of(g))
    coast = [pt for f in json.load(open(sys.argv[3], encoding="utf-8"))["features"] for l in lines_of(f["geometry"]) for pt in l]
    coast = [p for p in coast if -12 < p[0] < 15 and 38 < p[1] < 56]
    full = {n: chain(parts) for n, parts in rivers.items()}
    out = []
    for name, line in sorted(full.items()):
        inside = [i for i, p in enumerate(line) if BOX[0] < p[0] < BOX[2] and BOX[1] < p[1] < BOX[3]]
        if len(inside) < 8:
            continue
        others = [p for n, l in full.items() if n != name for p in l if BOX[0] - 3 < p[0] < BOX[2] + 3 and BOX[1] - 3 < p[1] < BOX[3] + 3]
        ends = []
        for end in (line[0], line[-1]):
            # densifier légèrement la côte n'est pas utile : 12 km suffisent à l'échelle 1:50m
            ends.append(2 if near(end, coast, 30) else 1 if near(end, others, 8) else 0)
        if ends[0] > ends[1]:
            line = line[::-1]
            inside = [len(line) - 1 - i for i in inside][::-1]
        sens = ends[0] != ends[1]
        seg = line[max(0, inside[0] - 1) : inside[-1] + 2]
        out.append({"nom": name, "sens": sens, "ligne": [[round(x, 4), round(y, 4)] for x, y in seg]})
    OUT.write_text(json.dumps({"source": "Natural Earth 1:10m (domaine public)", "cours": out}, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(len(out), "cours d'eau ->", OUT, OUT.stat().st_size // 1024, "Ko")
    for r in out:
        print(f"  {r['nom']:14s} {len(r['ligne']):4d} pts  aval connu: {r['sens']}  fin: {r['ligne'][-1]}")


if __name__ == "__main__":
    main()
