"""Socle en relief de la carte : deux images calculées une fois, servies par le site.

public/data/geo/socle.webp    Le fond sous les données : terres voisines ombrées, plateau continental et
                              fosses, filets d'eau gravés le long des côtes. Bords fondus.
public/data/geo/ombrage.webp  Le relief de la France seule, noir ou blanc transparent, posé PAR-DESSUS les
                              aplats et les champs : une nappe ou une commune épouse ses vallées.

Altitudes et profondeurs : Mapzen Terrain Tiles (AWS Open Data ; SRTM, ETOPO1, IGN…), format terrarium.
Les images couvrent des emprises Mercator : MapLibre les étire sans déformation entre leurs coins.
Les emprises sont recopiées dans src/lib/socle.ts ; les changer ici impose de les changer là-bas.

Usage : python3 scripts/build_socle.py [dossier_cache]   (nécessite numpy, scipy, pillow, shapely)
"""

import io
import json
import math
import sys
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw
from scipy.ndimage import distance_transform_edt, gaussian_filter

ROOT = Path(__file__).resolve().parent.parent
GEO = ROOT / "public/data/geo"
TUILES = "https://elevation-tiles-prod.s3.amazonaws.com/terrarium/{z}/{x}/{y}.png"

# ouest, sud, est, nord : mêmes valeurs que SOCLE et OMBRAGE dans src/lib/socle.ts
SOCLE = (-24.0, 33.0, 28.0, 60.0)
OMBRAGE = (-5.6, 41.0, 10.0, 51.5)


def merc_y(lat):
    return 0.5 - math.log(math.tan(math.pi / 4 + math.radians(lat) / 2)) / (2 * math.pi)


def altitudes(emprise, z, cache):
    """Mosaïque des tuiles, recadrée au pixel sur l'emprise. Renvoie les altitudes en mètres."""
    o, s, e, n = emprise
    monde = 256 * 2**z
    x0, x1 = (o + 180) / 360 * monde, (e + 180) / 360 * monde
    y0, y1 = merc_y(n) * monde, merc_y(s) * monde
    tx = range(int(x0 // 256), int(x1 // 256) + 1)
    ty = range(int(y0 // 256), int(y1 // 256) + 1)

    def lire(c):
        f = cache / f"{z}-{c[0]}-{c[1]}.png"
        if not f.exists():
            with urllib.request.urlopen(TUILES.format(z=z, x=c[0], y=c[1]), timeout=60) as r:
                f.write_bytes(r.read())
        a = np.asarray(Image.open(io.BytesIO(f.read_bytes())).convert("RGB"), dtype=np.float32)
        return c, a[..., 0] * 256 + a[..., 1] + a[..., 2] / 256 - 32768

    m = np.zeros((len(ty) * 256, len(tx) * 256), np.float32)
    with ThreadPoolExecutor(8) as ex:
        for (x, y), a in ex.map(lire, [(x, y) for x in tx for y in ty]):
            m[(y - ty[0]) * 256 : (y - ty[0] + 1) * 256, (x - tx[0]) * 256 : (x - tx[0] + 1) * 256] = a
    ox, oy = tx[0] * 256, ty[0] * 256
    return m[round(y0 - oy) : round(y1 - oy), round(x0 - ox) : round(x1 - ox)]


def ombre(h, emprise, exageration):
    """Éclairage du nord-ouest adouci par deux lumières d'appoint, 0 sur terrain plat, environ -1 à 1."""
    _, s, _, n = emprise
    lat = np.degrees(2 * np.arctan(np.exp((0.5 - np.linspace(merc_y(n), merc_y(s), h.shape[0])) * 2 * np.pi)) - np.pi / 2)
    m = 40075016.7 * np.cos(np.radians(lat)) * (emprise[2] - emprise[0]) / 360 / h.shape[1]
    dy, dx = np.gradient(h)
    k = (exageration / m)[:, None].astype(np.float32)
    dx, dy = dx * k, dy * k
    norme = np.sqrt(dx * dx + dy * dy + 1)
    total = 0
    for az, poids in ((315, 0.6), (270, 0.2), (0, 0.2)):
        a = math.radians(az)
        lx, ly, lz = math.sin(a) * 0.707, -math.cos(a) * 0.707, 0.707
        total = total + poids * ((-dx * lx - dy * ly + lz) / norme - lz)
    return total / 0.5


def masque_france(emprise, taille):
    o, s, e, n = emprise
    w, h = taille
    y0, y1 = merc_y(n), merc_y(s)
    img = Image.new("L", (w * 2, h * 2))
    d = ImageDraw.Draw(img)
    for poly in json.loads((GEO / "france.json").read_text())["geometry"]["coordinates"]:
        d.polygon([((x - o) / (e - o) * w * 2, (merc_y(y) - y0) / (y1 - y0) * h * 2) for x, y in poly[0]], fill=255)
    return np.asarray(img.resize((w, h), Image.BOX), np.float32) / 255


def degrade(v, stops):
    xs = [a for a, _ in stops]
    return np.stack([np.interp(v, xs, [c[i] for _, c in stops]) for i in range(3)], -1)


def lisse(a, b, v):
    t = np.clip((v - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def socle(cache):
    h = altitudes(SOCLE, 6, cache)
    H, W = h.shape
    # les polders sont sous le niveau de la mer : terre si le voisinage n'est pas franchement marin
    mer = lisse(0.5, -1.5, gaussian_filter(h, 0.7))
    terre_nette = mer < 0.5
    rel = np.clip(ombre(gaussian_filter(h, 0.6), SOCLE, 9), -1, 1)
    fond = np.clip(ombre(gaussian_filter(h, 1.6), SOCLE, 5), -1, 1)

    terre = degrade(np.maximum(h, 0), [(0, (19, 27, 44)), (400, (24, 33, 51)), (1500, (34, 43, 62)), (3200, (54, 62, 80))])
    # pas d'ombre sur la France ici : ombrage.webp s'en charge, plus finement
    fr = masque_france(SOCLE, (W, H))
    terre = terre * (1 + 0.75 * (rel * (1 - fr))[..., None])
    eau = degrade(h, [(-5200, (4, 8, 18)), (-2500, (5, 11, 23)), (-200, (8, 18, 35)), (-60, (11, 25, 46)), (0, (15, 33, 58))])
    eau = eau * (1 + 0.45 * fond[..., None])

    # filets d'eau : des lignes parallèles à la côte, de plus en plus pâles, comme sur les cartes gravées
    d = distance_transform_edt(~terre_nette)
    d = gaussian_filter(d, 1.2)
    filets = np.zeros_like(d)
    for rang, dist in enumerate((3.5, 8.5, 15.5, 24.5)):
        filets = np.maximum(filets, np.exp(-(((d - dist) / 0.8) ** 2)) * (0.2 - 0.04 * rang))
    eau = eau + filets[..., None] * np.array([90, 130, 165]) + (np.exp(-d / 7) * 0.2)[..., None] * np.array([40, 80, 120])
    rgb = terre * (1 - mer[..., None]) + eau * mer[..., None]

    # la France se détache : un peu plus claire, et une ombre douce sur ses voisins et sur la mer
    portee = np.clip(gaussian_filter(np.roll(fr, (3, 2), (0, 1)), 6) * 1.1, 0, 1) * (1 - fr)
    rgb = rgb * (1 - 0.5 * portee[..., None])
    rgb = rgb * (1 + 0.14 * fr[..., None])

    # bords fondus : l'image se perd dans le fond uni de la carte
    x = np.minimum(np.arange(W), np.arange(W)[::-1]) / W
    y = np.minimum(np.arange(H), np.arange(H)[::-1]) / H
    a = lisse(0, 0.17, x)[None, :] * lisse(0, 0.17, y)[:, None]
    # tramage léger : sans lui, les dégradés sombres se découpent en marches
    rgb = rgb + np.random.default_rng(1).uniform(-0.5, 0.5, rgb.shape[:2])[..., None]
    img = np.dstack([np.clip(rgb, 0, 255), a * 255]).astype(np.uint8)
    Image.fromarray(img, "RGBA").save(GEO / "socle.webp", quality=84, method=6)
    return W, H


def ombrage(cache):
    h = altitudes(OMBRAGE, 8, cache)
    W = 1792
    H = round(h.shape[0] * W / h.shape[1])
    h = np.asarray(Image.fromarray(h).resize((W, H), Image.LANCZOS))
    # deux échelles : le détail des vallées, et la masse des massifs lisible de loin
    s = 0.6 * ombre(gaussian_filter(h, 0.9), OMBRAGE, 4.5) + 0.55 * ombre(gaussian_filter(h, 5), OMBRAGE, 9)
    s = np.tanh(s * 1.3) * masque_france(OMBRAGE, (W, H))
    s = np.sign(s) * np.clip(np.abs(s) - 0.035, 0, 1)  # les plaines restent parfaitement nettes (et légères)
    alpha = np.where(s < 0, -s * 0.62, s * 0.3)
    gris = np.where(s < 0, 0, 255)
    img = np.dstack([gris, np.clip(alpha, 0, 1) * 255]).astype(np.uint8)
    Image.fromarray(img, "LA").convert("RGBA").save(GEO / "ombrage.webp", quality=80, alpha_quality=35, method=6)
    return W, H


def main():
    cache = Path(sys.argv[1] if len(sys.argv) > 1 else "/tmp/pp-terrarium")
    cache.mkdir(parents=True, exist_ok=True)
    for nom, f in (("socle", socle), ("ombrage", ombrage)):
        w, h = f(cache)
        print(f"{nom}.webp : {w} × {h}, {(GEO / f'{nom}.webp').stat().st_size // 1024} Ko")


if __name__ == "__main__":
    main()
