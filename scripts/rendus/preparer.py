"""Préparation commune : altitude (tuiles AWS Terrarium), communes et masque du pays, relief rendu en argile."""
import json
import math
import sys
import urllib.request
from concurrent.futures import ThreadPoolExecutor

import numpy as np
from PIL import Image, ImageDraw
from scipy.ndimage import gaussian_filter, map_coordinates

from base import DATA, TMP, X0, X1, Y0, Y1, l93, wgs


def altitude(R=0.5, Z=9):
    """Altitude en mètres sur le cadre, une valeur tous les R km."""
    xs, ys = np.arange(X0 + R / 2, X1, R), np.arange(Y1 - R / 2, Y0, -R)
    XX, YY = np.meshgrid(xs * 1e3, ys * 1e3)
    lo, la = wgs()(XX, YY)
    n = 2**Z
    px = (lo + 180) / 360 * n
    py = (1 - np.arcsinh(np.tan(np.radians(la))) / math.pi) / 2 * n
    x0, x1, y0, y1 = int(px.min()), int(px.max()) + 1, int(py.min()), int(py.max()) + 1
    cache = TMP / "terrarium"
    cache.mkdir(exist_ok=True)

    def tuile(a):
        x, y = a
        f = cache / f"{Z}_{x}_{y}.png"
        for essai in range(4):
            if f.exists():
                break
            try:
                f.write_bytes(urllib.request.urlopen(f"https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{Z}/{x}/{y}.png", timeout=30).read())
            except OSError:
                if essai == 3:
                    raise
        c = np.asarray(Image.open(f).convert("RGB")).astype("f4")
        return x, y, c[..., 0] * 256 + c[..., 1] + c[..., 2] / 256 - 32768

    M = np.zeros(((y1 - y0 + 1) * 256, (x1 - x0 + 1) * 256), "f4")
    with ThreadPoolExecutor(16) as p:
        for x, y, a in p.map(tuile, [(x, y) for x in range(x0, x1 + 1) for y in range(y0, y1 + 1)]):
            M[(y - y0) * 256 : (y - y0 + 1) * 256, (x - x0) * 256 : (x - x0 + 1) * 256] = a
    return map_coordinates(gaussian_filter(M, 0.7 * R / 0.4), [(py - y0) * 256 - 0.5, (px - x0) * 256 - 0.5], order=1, mode="nearest").astype("f4")


def communes(q=0.25):
    """communes.npy : numéro de commune par case de 250 m ; masque.png : part de la case dans le pays."""
    from shapely.geometry import shape
    from shapely.ops import transform, unary_union

    T = l93()
    W, H = round((X1 - X0) / q), round((Y1 - Y0) / q)
    im, liste = Image.new("I", (W, H), 0), {}
    for f in json.loads((DATA / "geo/communes.geojson").read_text())["features"]:
        c = f["properties"]["code_insee"]
        if c[:2] not in ("97", "98") and f["geometry"]:
            liste[c] = transform(T, shape(f["geometry"])).buffer(0)
    P = lambda r, k=1: [((x / 1e3 - X0) / q * k, (Y1 - y / 1e3) / q * k) for x, y in r]
    codes = [""] + sorted(liste)
    d = ImageDraw.Draw(im)
    for i, c in enumerate(codes[1:], 1):
        for p in getattr(liste[c], "geoms", [liste[c]]):
            if p.geom_type == "Polygon" and not p.is_empty:
                d.polygon(P(p.exterior.coords), fill=i, outline=i)
    np.save(TMP / "communes.npy", np.asarray(im).astype("i4"))
    (TMP / "codes.json").write_text(json.dumps(codes))
    deps = []
    for f in json.loads((DATA / "geo/departements.geojson").read_text())["features"]:
        g = transform(T, shape(f["geometry"])).buffer(60)
        if 0 < g.centroid.x < 1.35e6 and 5.9e6 < g.centroid.y < 7.3e6:
            deps.append(g)
    fr = unary_union(deps)
    m = Image.new("L", (W * 3, H * 3), 0)
    d = ImageDraw.Draw(m)
    for p in getattr(fr, "geoms", [fr]):
        d.polygon(P(p.exterior.coords, 3), fill=255)
    m.resize((W * 3 // 2, H * 3 // 2), Image.BOX).save(TMP / "masque.png")


def relief():
    """relief.png : le relief en argile blanche, vu du dessus, lumière au nord-ouest."""
    from scene import grille, matiere, rendre, scene, soleil

    e0 = altitude()
    e, mer = np.maximum(e0, 0), np.where(e0 < 0, np.maximum(e0, -4500), 0)
    z = e / 1000 * 9 * (1 + 0.9 * np.exp(-gaussian_filter(e, 6) / 350)) + gaussian_filter(mer, 3) / 1000 * 1.2
    scene(48, ((0.80, 0.87, 1), 0.55))
    soleil(315, 38, 2.3, 6, (1, 0.97, 0.92))
    grille(z, 0.5, matiere((0.8, 0.8, 0.8), rugosite=1, brillant=0))
    Image.fromarray(rendre()).convert("L").save(TMP / "relief.png")


if __name__ == "__main__":
    for nom in sys.argv[1:] or ["communes", "relief"]:
        globals()[nom]()
