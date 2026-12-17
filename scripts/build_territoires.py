#!/usr/bin/env python3
"""Agrège les données déjà construites (eau, rivières, industrie, sols, data centers)
par département et par région. Aucune requête réseau : lit public/data/*.json et les
contours de public/data/geo/ (IGN Admin Express simplifié, via gregoiredavid/france-geojson).
Sortie : public/data/territoires.json"""
import json
import os
from datetime import date

ROOT = os.path.join(os.path.dirname(__file__), "..", "public", "data")
WATER_LIM = {"pfas": 0.1, "no3": 50, "pest": 0.5}
RIVER_REF = {"no3": 50, "gly": 0.1, "ampa": 0.1}
INDUS = ["co2", "nox", "so2", "pm10", "nh3", "cov", "metaux", "pfas"]


def load(name):
    with open(os.path.join(ROOT, name), encoding="utf-8") as f:
        return json.load(f)


def rings(geom):
    polys = geom["coordinates"] if geom["type"] == "MultiPolygon" else [geom["coordinates"]]
    return [p[0] for p in polys]  # anneaux extérieurs (les trous sont négligeables ici)


def inside(ring, x, y):
    ok = False
    j = len(ring) - 1
    for i in range(len(ring)):
        xi, yi = ring[i]
        xj, yj = ring[j]
        if (yi > y) != (yj > y) and x < (xj - xi) * (y - yi) / (yj - yi) + xi:
            ok = not ok
        j = i
    return ok


class Zones:
    def __init__(self, fc):
        self.z = []
        for f in fc["features"]:
            rs = rings(f["geometry"])
            xs = [p[0] for r in rs for p in r]
            ys = [p[1] for r in rs for p in r]
            self.z.append((f["properties"]["code"], f["properties"]["nom"], rs, (min(xs), min(ys), max(xs), max(ys))))

    def find(self, x, y):
        for code, _, rs, (x0, y0, x1, y1) in self.z:
            if x0 <= x <= x1 and y0 <= y <= y1 and any(inside(r, x, y) for r in rs):
                return code
        return None

    def samples(self, step):
        """Points intérieurs sur une trame régulière : servent à moyenner le modèle d'air côté navigateur."""
        out = {}
        for code, _, rs, (x0, y0, x1, y1) in self.z:
            pts = []
            s = step
            while len(pts) < 4 and s > 0.02:
                pts = []
                y = y0 + s / 2
                while y < y1:
                    x = x0 + s / 2
                    while x < x1:
                        if any(inside(r, x, y) for r in rs):
                            pts.append([round(x, 3), round(y, 3)])
                        x += s
                    y += s
                s /= 2
            out[code] = pts
        return out


def blank():
    return {
        "eau": {k: [0, 0, 0] for k in WATER_LIM},  # communes testées, au-dessus de la limite, maximum
        "riv": {k: [0, 0, 0] for k in RIVER_REF},  # stations testées, avec détection, au-dessus du repère
        "ind": {"n": 0, **{k: 0 for k in INDUS}},
        "sols": 0,
        "dc": 0,
        "topInd": [],  # [nom, commune, co2] des plus gros émetteurs de CO2
        "topEau": [],  # [code, nom, paramètre, maximum, rapport à la limite] des pires communes
    }


def main():
    deps = Zones(load("geo/departements.geojson"))
    regs = Zones(load("geo/regions.geojson"))
    dep_pts = deps.samples(0.35)
    reg_pts = regs.samples(0.7)
    out = {"dep": {}, "reg": {}}
    dep_reg = {}
    for code, nom, _, _ in deps.z:
        c = dep_pts[code]
        cx = sum(p[0] for p in c) / len(c)
        cy = sum(p[1] for p in c) / len(c)
        dep_reg[code] = regs.find(cx, cy) or regs.find(*c[0])
        out["dep"][code] = {"nom": nom, "reg": dep_reg[code], "pts": c, **blank()}
    for code, nom, _, _ in regs.z:
        out["reg"][code] = {"nom": nom, "pts": reg_pts[code][:40], **blank()}

    def both(dep):
        d = out["dep"].get(dep)
        if not d:
            return []
        return [d, out["reg"][d["reg"]]] if d["reg"] in out["reg"] else [d]

    eau = load("eau.json")
    c = eau["columns"]
    for r in eau["rows"]:
        code = r[0]
        dep = code[:2]
        for t in both(dep):
            for k, lim in WATER_LIM.items():
                n = r[c.index(f"{k}_n")]
                mx = r[c.index(f"{k}_max")]
                if not n or mx is None:
                    continue
                e = t["eau"][k]
                e[0] += 1
                if mx > lim:
                    e[1] += 1
                e[2] = max(e[2], mx)
                if mx > lim:
                    t["topEau"].append([code, r[1], k, mx, round(mx / lim, 2)])

    riv = load("rivieres.json")
    c = riv["columns"]
    ilon, ilat = c.index("lon"), c.index("lat")
    for r in riv["rows"]:
        dep = deps.find(r[ilon], r[ilat])
        for t in both(dep):
            for k, ref in RIVER_REF.items():
                if not r[c.index(f"{k}_n")]:
                    continue
                e = t["riv"][k]
                e[0] += 1
                if (r[c.index(f"{k}_nq")] or 0) > 0:
                    e[1] += 1
                if (r[c.index(f"{k}_max")] or 0) > ref:
                    e[2] += 1

    ind = load("industrie.json")
    c = ind["columns"]
    ilon, ilat = c.index("lon"), c.index("lat")
    for r in ind["rows"]:
        for t in both(deps.find(r[ilon], r[ilat])):
            t["ind"]["n"] += 1
            if r[c.index("co2")]:
                t["topInd"].append([r[c.index("nom")], r[c.index("commune")], r[c.index("co2")]])
            for k in INDUS:
                t["ind"][k] += r[c.index(k)] or 0

    for name in ("sols", "dc"):
        d = load("sols.json" if name == "sols" else "datacenters.json")
        c = d["columns"]
        ilon, ilat = c.index("lon"), c.index("lat")
        for r in d["rows"]:
            for t in both(deps.find(r[ilon], r[ilat])):
                t[name] += 1

    for grp in out.values():
        for t in grp.values():
            for k in INDUS:
                t["ind"][k] = round(t["ind"][k])
            t["topInd"] = sorted(t["topInd"], key=lambda x: -x[2])[:5]
            t["topEau"] = sorted(t["topEau"], key=lambda x: -x[4])[:6]
    out["updated"] = date.today().isoformat()
    out["annee_industrie"] = ind.get("annee")
    with open(os.path.join(ROOT, "territoires.json"), "w", encoding="utf-8") as f:
        json.dump(out, f, ensure_ascii=False, separators=(",", ":"))
    print(len(out["dep"]), "départements,", len(out["reg"]), "régions")


if __name__ == "__main__":
    main()
