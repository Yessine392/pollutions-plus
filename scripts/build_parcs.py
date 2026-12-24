#!/usr/bin/env python3
"""Parcs nationaux et parcs naturels régionaux : contours (OpenStreetMap, via Overpass) et bilan
de ce qui est mesuré à l'intérieur, à partir des fichiers déjà construits dans public/data.

Sorties : public/data/geo/parcs.geojson (contours simplifiés) et public/data/parcs.json (bilans).
Données © contributeurs OpenStreetMap, licence ODbL. Bibliothèque standard uniquement."""
import json
import time
import urllib.parse
import urllib.request
from pathlib import Path

DATA = Path(__file__).resolve().parent.parent / "public" / "data"
UA = {"User-Agent": "pollutions-plus-data-build"}
ENDPOINTS = [
    "https://overpass-api.de/api/interpreter",
    "https://overpass.kumi.systems/api/interpreter",
    "https://overpass.private.coffee/api/interpreter",
    "https://maps.mail.ru/osm/tools/overpass/api/interpreter",
]
# sud, ouest, nord, est : métropole et Corse, puis Antilles, Guyane, La Réunion et Mayotte
EMPRISES = ["41.2,-5.6,51.3,9.8", "14.2,-62,16.7,-60.6", "2,-54.8,6,-51.4", "-21.6,55,-20.7,56", "-13.2,44.8,-12.4,45.5"]
# « Parc amazonien de Guyane » est un parc national
FILTRES = ["""["boundary"="national_park"]["name"~"^Parc (national|amazonien)"]""",
           """["boundary"="protected_area"]["name"~"^Parc (national|amazonien|naturel régional)"]""",
           """["boundary"="protected_area"]["protection_title"~"^[Pp]arc naturel régional"]"""]
QUERY = "[out:json][timeout:600];(" + "".join(f"relation{f}({b});" for b in EMPRISES for f in FILTRES) + ");out geom;"
WATER_LIM = {"pfas": 0.1, "no3": 50, "pest": 0.5}
RIVER_REF = {"no3": 50, "gly": 0.1, "ampa": 0.1}
TOL = 0.003  # simplification des contours, environ 300 m


def fetch():
    body = urllib.parse.urlencode({"data": QUERY}).encode()
    for k in range(3):
        for url in ENDPOINTS:
            try:
                with urllib.request.urlopen(urllib.request.Request(url, data=body, headers=UA), timeout=700) as r:
                    data = json.loads(r.read())
                if data.get("elements"):
                    return data
                print("réponse vide", url, data.get("remark"))
            except Exception as exc:  # noqa: BLE001
                print("échec", url, exc)
        time.sleep(30 * (k + 1))
    raise SystemExit("Overpass indisponible")


def stitch(ways):
    """Assemble des tronçons en anneaux fermés."""
    ways = [w[:] for w in ways if len(w) > 1]
    rings = []
    while ways:
        ring = ways.pop(0)
        while ring[0] != ring[-1]:
            for i, w in enumerate(ways):
                if w[0] == ring[-1]:
                    ring += w[1:]
                elif w[-1] == ring[-1]:
                    ring += w[-2::-1]
                elif w[-1] == ring[0]:
                    ring = w[:-1] + ring
                elif w[0] == ring[0]:
                    ring = w[:0:-1] + ring
                else:
                    continue
                ways.pop(i)
                break
            else:
                break  # anneau ouvert : contour incomplet dans OSM
        if ring[0] == ring[-1] and len(ring) >= 4:
            rings.append(ring)
    return rings


def simplify(pts, tol):
    """Douglas-Peucker, sans récursion."""
    keep = [False] * len(pts)
    keep[0] = keep[-1] = True
    stack = [(0, len(pts) - 1)]
    while stack:
        a, b = stack.pop()
        ax, ay = pts[a]
        bx, by = pts[b]
        dx, dy = bx - ax, by - ay
        L2 = dx * dx + dy * dy
        best, idx = 0.0, -1
        for i in range(a + 1, b):
            px, py = pts[i]
            if L2 == 0:
                d = (px - ax) ** 2 + (py - ay) ** 2
            else:
                t = max(0.0, min(1.0, ((px - ax) * dx + (py - ay) * dy) / L2))
                d = (px - ax - t * dx) ** 2 + (py - ay - t * dy) ** 2
            if d > best:
                best, idx = d, i
        if idx >= 0 and best > tol * tol:
            keep[idx] = True
            stack += [(a, idx), (idx, b)]
    return [p for p, k in zip(pts, keep) if k]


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


def load(name):
    return json.loads((DATA / name).read_text(encoding="utf-8"))


def main():
    data = fetch()
    parcs = {}
    for el in data["elements"]:
        if el.get("type") != "relation":
            continue
        tags = el.get("tags", {})
        nom = (tags.get("name") or "").strip()
        if not nom:
            continue
        kind = "pn" if nom.lower().startswith(("parc national", "parc amazonien")) else "pnr"
        outers = [[(round(p["lon"], 5), round(p["lat"], 5)) for p in m["geometry"]] for m in el.get("members", []) if m.get("type") == "way" and m.get("role") in ("outer", "") and m.get("geometry")]
        rings = [simplify(r, TOL) for r in stitch(outers)]
        rings = [r for r in rings if len(r) >= 4]
        if not rings:
            print("contour incomplet :", nom)
            continue
        # un parc national peut avoir plusieurs relations (cœur, aire d'adhésion) : on garde la plus étendue
        area = sum(abs(sum(r[i][0] * r[i + 1][1] - r[i + 1][0] * r[i][1] for i in range(len(r) - 1))) / 2 for r in rings)
        base = nom.split(" - ")[0].split(" (")[0].strip()
        if base not in parcs or area > parcs[base]["area"]:
            parcs[base] = {"nom": base, "type": kind, "rings": rings, "area": area}
    def zone(p):
        xs = [x for r in p["rings"] for x, _ in r]
        ys = [y for r in p["rings"] for _, y in r]
        return min(xs), min(ys), max(xs), max(ys)

    # Overpass renvoie aussi des parcs belges et suisses de même nom : on garde ceux dont le contour est en France
    fr = []
    for f in load("geo/regions.geojson")["features"]:
        g = f["geometry"]
        fr += [poly[0] for poly in (g["coordinates"] if g["type"] == "MultiPolygon" else [g["coordinates"]])]

    def en_france(p):
        pts = [q for r in p["rings"] for q in r[:: max(1, len(r) // 40)]]
        if sum(any(inside(r, x, y) for r in fr) for x, y in pts) >= 0.5 * len(pts):
            return True
        # parcs surtout marins (Port-Cros, Armorique, Golfe du Morbihan) : loin des frontières belge et suisse
        x0, y0, x1, y1 = zone(p)
        return (y0 + y1) / 2 < 45.5 or (x0 + x1) / 2 < 0

    liste = sorted((p for p in parcs.values() if en_france(p)), key=lambda p: (p["type"], p["nom"]))
    print(len(liste), "parcs :", sum(p["type"] == "pn" for p in liste), "nationaux,", sum(p["type"] == "pnr" for p in liste), "régionaux")
    if len(liste) < 20:
        raise SystemExit("trop peu de parcs : réponse Overpass suspecte, on ne remplace rien")

    for p in liste:
        p["bbox"] = zone(p)
        p["eau"] = {k: [0, 0, 0] for k in WATER_LIM}
        p["riv"] = {k: [0, 0, 0] for k in RIVER_REF}
        p["ind"] = {"n": 0, "co2": 0}
        p["sols"] = 0

    def owners(lon, lat):
        for p in liste:
            x0, y0, x1, y1 = p["bbox"]
            if x0 <= lon <= x1 and y0 <= lat <= y1 and any(inside(r, lon, lat) for r in p["rings"]):
                yield p

    eau = load("eau.json")
    c = eau["columns"]
    for r in eau["rows"]:
        for p in owners(r[2], r[3]):
            for k, lim in WATER_LIM.items():
                if not r[c.index(f"{k}_n")]:
                    continue
                mx = r[c.index(f"{k}_max")] or 0
                e = p["eau"][k]
                e[0] += 1
                e[1] += mx > lim
                e[2] = max(e[2], mx)
    riv = load("rivieres.json")
    c = riv["columns"]
    for r in riv["rows"]:
        for p in owners(r[2], r[3]):
            for k, ref in RIVER_REF.items():
                if not r[c.index(f"{k}_n")]:
                    continue
                e = p["riv"][k]
                e[0] += 1
                e[1] += (r[c.index(f"{k}_nq")] or 0) > 0
                e[2] += (r[c.index(f"{k}_max")] or 0) > ref
    ind = load("industrie.json")
    c = ind["columns"]
    for r in ind["rows"]:
        for p in owners(r[c.index("lon")], r[c.index("lat")]):
            p["ind"]["n"] += 1
            p["ind"]["co2"] += round(r[c.index("co2")] or 0)
    sols = load("sols.json")
    c = sols["columns"]
    for r in sols["rows"]:
        for p in owners(r[c.index("lon")], r[c.index("lat")]):
            p["sols"] += 1

    features = []
    bilans = []
    for i, p in enumerate(liste):
        features.append({
            "type": "Feature",
            "id": i,
            "properties": {"i": i, "nom": p["nom"], "type": p["type"]},
            "geometry": {"type": "MultiPolygon", "coordinates": [[[list(pt) for pt in r]] for r in p["rings"]]},
        })
        bilans.append({"nom": p["nom"], "type": p["type"], "bbox": [round(v, 3) for v in p["bbox"]], "eau": p["eau"], "riv": p["riv"], "ind": p["ind"], "sols": p["sols"]})
    (DATA / "geo").mkdir(parents=True, exist_ok=True)
    geo = DATA / "geo" / "parcs.geojson"
    geo.write_text(json.dumps({"type": "FeatureCollection", "features": features}, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    (DATA / "parcs.json").write_text(json.dumps({"source": "Contours © contributeurs OpenStreetMap (ODbL)", "parcs": bilans}, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print("OK ->", geo, geo.stat().st_size // 1024, "Ko")


if __name__ == "__main__":
    main()
