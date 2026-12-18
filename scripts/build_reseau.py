#!/usr/bin/env python3
"""Réseau hydrographique détaillé de la France métropolitaine, orienté de l'amont vers l'aval.

Source : HydroRIVERS v1.0 (HydroSHEDS, WWF / McGill), Europe, au format Shapefile. Gratuit pour un usage
commercial ou non, avec citation : Lehner, B., Grill G. (2013). Global river hydrography and network
routing: baseline data and new approaches to study the world's large river systems. Hydrological
Processes, 27(15): 2171–2186. https://www.hydrosheds.org/products/hydrorivers

Chaque tronçon garde :
- son identifiant et celui du tronçon en aval (NEXT_DOWN), pour suivre le réseau ;
- sa distance à l'embouchure (DIST_DN_KM, au point aval du tronçon) : la carte s'en sert comme
  coordonnée commune à tout le réseau, pour que l'eau s'écoule sans à-coup d'un tronçon à l'autre ;
- son débit moyen estimé (DIS_AV_CMS, m³/s) : la largeur du trait ;
- son tracé simplifié (Douglas-Peucker, ~150 m), orienté vers l'aval (vérifié avec le tronçon suivant),
  en entiers au 1/10 000 de degré, codés en différences.

On garde les tronçons dont le bassin amont dépasse SEUIL_KM2 et dont le milieu est en France
(contours des départements de public/data/geo/departements.geojson).

Usage : python scripts/build_reseau.py [HydroRIVERS_v10_eu_shp.zip]
Sans argument, télécharge le fichier (68 Mo). Sortie : public/data/geo/reseau.json
"""
import io
import json
import math
import sys
import urllib.request
import zipfile
from datetime import date
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "public" / "data" / "geo" / "reseau.json"
URL = "https://data.hydrosheds.org/file/HydroRIVERS/HydroRIVERS_v10_eu_shp.zip"
BBOX = (-5.4, 41.2, 9.8, 51.2)  # France métropolitaine et Corse
SEUIL_KM2 = 50
TOL = 0.0015  # tolérance de simplification, en degrés (~120 à 170 m)
MAX_OCTETS = 4_500_000


def douglas_peucker(pts, tol):
    if len(pts) < 3:
        return pts
    keep = [False] * len(pts)
    keep[0] = keep[-1] = True
    pile = [(0, len(pts) - 1)]
    while pile:
        a, b = pile.pop()
        ax, ay = pts[a]
        bx, by = pts[b]
        dx, dy = bx - ax, by - ay
        L = math.hypot(dx, dy) or 1e-12
        best, idx = -1.0, -1
        for i in range(a + 1, b):
            d = abs(dy * (pts[i][0] - ax) - dx * (pts[i][1] - ay)) / L
            if d > best:
                best, idx = d, i
        if best > tol:
            keep[idx] = True
            pile += [(a, idx), (idx, b)]
    return [p for p, k in zip(pts, keep) if k]


def charge_france():
    """Polygones des départements de métropole (anneaux extérieurs), avec leur emprise."""
    g = json.loads((ROOT / "public" / "data" / "geo" / "departements.geojson").read_text(encoding="utf-8"))
    polys = []
    for f in g["features"]:
        code = str(f["properties"].get("code", ""))
        if code.startswith("97"):
            continue
        geom = f["geometry"]
        parts = geom["coordinates"] if geom["type"] == "MultiPolygon" else [geom["coordinates"]]
        for p in parts:
            ring = p[0]
            xs = [c[0] for c in ring]
            ys = [c[1] for c in ring]
            polys.append((min(xs), min(ys), max(xs), max(ys), ring))
    return polys


def dans(ring, x, y):
    inside = False
    j = len(ring) - 1
    for i in range(len(ring)):
        xi, yi = ring[i][0], ring[i][1]
        xj, yj = ring[j][0], ring[j][1]
        if (yi > y) != (yj > y) and x < (xj - xi) * (y - yi) / (yj - yi) + xi:
            inside = not inside
        j = i
    return inside


def en_france(polys, x, y):
    return any(a <= x <= c and b <= y <= d and dans(r, x, y) for a, b, c, d, r in polys)


def lire(zip_bytes):
    import shapefile  # pyshp

    z = zipfile.ZipFile(io.BytesIO(zip_bytes))
    noms = z.namelist()
    base = next(n[:-4] for n in noms if n.lower().endswith(".shp"))
    r = shapefile.Reader(shp=io.BytesIO(z.read(base + ".shp")), shx=io.BytesIO(z.read(base + ".shx")), dbf=io.BytesIO(z.read(base + ".dbf")))
    champs = [f[0] for f in r.fields[1:]]
    for sr in r.iterShapeRecords():
        yield dict(zip(champs, sr.record)), sr.shape.points


def construit(enregistrements, polys, seuil=SEUIL_KM2):
    """enregistrements : (attributs, points). Renvoie la liste des tronçons retenus, orientés vers l'aval."""
    x0, y0, x1, y1 = BBOX
    brut = {}
    for a, pts in enregistrements:
        if float(a.get("UPLAND_SKM", 0)) < seuil or len(pts) < 2:
            continue
        xs = [p[0] for p in pts]
        ys = [p[1] for p in pts]
        if max(xs) < x0 or min(xs) > x1 or max(ys) < y0 or min(ys) > y1:
            continue
        brut[int(a["HYRIV_ID"])] = (a, [(float(p[0]), float(p[1])) for p in pts])
    troncons = []
    retournes = 0
    for rid, (a, pts) in brut.items():
        mid = pts[len(pts) // 2]
        if not en_france(polys, mid[0], mid[1]):
            continue
        nxt = int(a.get("NEXT_DOWN", 0) or 0)
        # orientation : le dernier point doit être le plus proche du tronçon aval
        if nxt in brut:
            n0 = brut[nxt][1][0]
            n1 = brut[nxt][1][-1]
            d_fin = min(math.dist(pts[-1], n0), math.dist(pts[-1], n1))
            d_deb = min(math.dist(pts[0], n0), math.dist(pts[0], n1))
            if d_deb < d_fin:
                pts = pts[::-1]
                retournes += 1
        pts = douglas_peucker(pts, TOL)
        q = [(round(x * 1e4), round(y * 1e4)) for x, y in pts]
        flat = [q[0][0], q[0][1]]
        for i in range(1, len(q)):
            if q[i] == q[i - 1]:
                continue
            flat += [q[i][0] - q[i - 1][0], q[i][1] - q[i - 1][1]]
        if len(flat) < 4:
            continue
        troncons.append([rid, nxt, round(float(a.get("DIST_DN_KM", 0)), 1), round(float(a.get("DIS_AV_CMS", 0)), 2), flat])
    return troncons, retournes


def main():
    if len(sys.argv) > 1:
        data = Path(sys.argv[1]).read_bytes()
    else:
        print(f"téléchargement de {URL}")
        req = urllib.request.Request(URL, headers={"User-Agent": "pollutions-plus (donnees ouvertes)"})
        with urllib.request.urlopen(req, timeout=600) as rep:
            data = rep.read()
    polys = charge_france()
    recs = list(lire(data))
    print(f"{len(recs)} tronçons en Europe")
    seuil = SEUIL_KM2
    while True:
        troncons, retournes = construit(recs, polys, seuil)
        out = {
            "source": "HydroRIVERS v1.0 (HydroSHEDS) — Lehner & Grill 2013, Hydrological Processes 27(15)",
            "licence": "HydroSHEDS : usage libre, commercial ou non, avec citation",
            "url": "https://www.hydrosheds.org/products/hydrorivers",
            "updated": date.today().isoformat(),
            "seuil_km2": seuil,
            "colonnes": ["id", "aval", "dist_km", "debit_m3s", "trace"],
            "troncons": troncons,
        }
        s = json.dumps(out, separators=(",", ":"))
        if len(s) <= MAX_OCTETS or seuil >= 1000:
            break
        seuil *= 2
        print(f"{len(s)} octets : seuil relevé à {seuil} km²")
    if len(troncons) < 3000:
        raise SystemExit(f"{len(troncons)} tronçons seulement : rien n'est publié")
    OUT.write_text(s, encoding="utf-8")
    print(f"{len(troncons)} tronçons (bassin > {seuil} km², {retournes} retournés vers l'aval), {len(s) // 1024} Ko → {OUT}")


if __name__ == "__main__":
    main()
