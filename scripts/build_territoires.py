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
NAPPE_REF = {"nno3": 50, "ades": 0.1, "npfas": 0.1}  # eaux souterraines, rangées avec les rivières
OUTREMER = ["971", "972", "973", "974", "976"]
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


def tile_grid(centres, cols=12, rows=12):
    """Place chaque département sur une case d'une grille, au plus près de sa position réelle
    (affectation gloutonne puis échanges tant que la distance totale baisse)."""
    codes = list(centres)
    xs = [centres[c][0] for c in codes]
    ys = [centres[c][1] for c in codes]
    x0, x1, y0, y1 = min(xs), max(xs), min(ys), max(ys)
    pos = {c: ((centres[c][0] - x0) / (x1 - x0) * (cols - 1), (y1 - centres[c][1]) / (y1 - y0) * (rows - 1)) for c in codes}

    def cost(c, cell):
        return (pos[c][0] - cell[0]) ** 2 + (pos[c][1] - cell[1]) ** 2

    cells = [(i, j) for i in range(cols) for j in range(rows)]
    free = set(cells)
    place = {}
    pairs = sorted(((cost(c, cell), c, cell) for c in codes for cell in cells))
    for _, c, cell in pairs:
        if c in place or cell not in free:
            continue
        place[c] = cell
        free.discard(cell)
    better = True
    while better:
        better = False
        for a in codes:
            for cell in list(free):  # déplacement vers une case libre
                if cost(a, cell) < cost(a, place[a]) - 1e-9:
                    free.add(place[a])
                    free.discard(cell)
                    place[a] = cell
                    better = True
            for b in codes:  # échange de deux départements
                if a < b and cost(a, place[b]) + cost(b, place[a]) < cost(a, place[a]) + cost(b, place[b]) - 1e-9:
                    place[a], place[b] = place[b], place[a]
                    better = True
    return place


def blank():
    return {
        "eau": {k: [0, 0, 0] for k in WATER_LIM},  # communes testées, au-dessus de la limite, maximum
        "riv": {k: [0, 0, 0] for k in {**RIVER_REF, **NAPPE_REF}},  # stations testées, avec détection, au-dessus du repère
        "ind": {"n": 0, **{k: 0 for k in INDUS}},
        "sols": 0,
        "sols_clos": 0,  # parmi eux, ceux dont l'instruction est clôturée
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
    # l'outre-mer étirerait la grille d'un océan à l'autre : il se range en colonne, dans le coin de l'Atlantique
    grid = tile_grid({code: (sum(p[0] for p in dep_pts[code]) / len(dep_pts[code]), sum(p[1] for p in dep_pts[code]) / len(dep_pts[code])) for code in dep_pts if code not in OUTREMER})
    # la Corse quitte le bord droit, où les boutons de la carte la couvrent
    pris = set(grid.values())
    for code in ("2A", "2B"):
        col, row = grid[code]
        if (col - 1, row) not in pris:
            grid[code] = (col - 1, row)
    pris = set(grid.values())
    libres = [(c, r) for c in (0, 1) for r in range(11, 0, -1) if (c, r) not in pris]
    grid.update(zip(reversed(OUTREMER), libres))
    for code, cell in grid.items():
        out["dep"][code]["grid"] = list(cell)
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
        dep = code[:3] if code.startswith("97") else code[:2]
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

    for fichier, refs in (("rivieres.json", RIVER_REF), ("nappes.json", NAPPE_REF)):
        if not os.path.exists(os.path.join(ROOT, fichier)):
            continue
        riv = load(fichier)
        periodes = riv.get("periodes", {})
        c = riv["columns"]
        ilon, ilat = c.index("lon"), c.index("lat")
        for r in riv["rows"]:
            dep = deps.find(r[ilon], r[ilat])
            periode = periodes.get(dep if dep and dep.startswith("97") else r[c.index("code")][:2])
            for t in both(dep):
                if periode:
                    t["riv_periode"] = periode
                for k, ref in refs.items():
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
                if name == "sols" and r[c.index("statut")] == "Clôturée":
                    t["sols_clos"] += 1

    for grp in out.values():
        for t in grp.values():
            for k in INDUS:
                t["ind"][k] = round(t["ind"][k]) if t["ind"][k] >= 10 else round(t["ind"][k], 3)
            t["topInd"] = sorted(t["topInd"], key=lambda x: -x[2])[:5]
            t["topEau"] = sorted(t["topEau"], key=lambda x: -x[4])[:6]
    out["updated"] = date.today().isoformat()
    out["annee_industrie"] = ind.get("annee")
    with open(os.path.join(ROOT, "territoires.json"), "w", encoding="utf-8") as f:
        json.dump(out, f, ensure_ascii=False, separators=(",", ":"))
    print(len(out["dep"]), "départements,", len(out["reg"]), "régions")


if __name__ == "__main__":
    main()
