"""Relief de la mer de brume des particules (public/data/geo/brume.webp).

Une image grise en trois bandes, toutes en projection Mercator sur l'emprise de src/lib/brumeLayer.ts :
en haut l'altitude, √(altitude / 4 810 m) ; au milieu l'ombrage (lumière du nord-ouest) ; en bas le plancher de
la brume, c'est-à-dire le fond des vallées et des plaines alentour (25e centile sur 60 km, adouci), même codage.
Source : tuiles d'altitude Terrarium (Mapzen / AWS, SRTM et autres). À relancer seulement pour changer le relief :
pip install numpy scipy pillow"""
import io
import math
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter, percentile_filter

SORTIE = Path(__file__).resolve().parent.parent / "public/data/geo/brume.webp"
EMPRISE = (-5.6, 41.2, 10.0, 51.3)  # ouest, sud, est, nord
LARGEUR, Z = 1400, 8
mx = lambda lon: (lon + 180) / 360
my = lambda lat: 0.5 - math.log(math.tan(math.pi / 4 + math.radians(lat) / 2)) / (2 * math.pi)
x0, x1, y0, y1 = mx(EMPRISE[0]), mx(EMPRISE[2]), my(EMPRISE[3]), my(EMPRISE[1])
H = round(LARGEUR * (y1 - y0) / (x1 - x0))
N = 2**Z
a, b, c, d = int(x0 * N), int(x1 * N), int(y0 * N), int(y1 * N)
M = np.zeros(((d - c + 1) * 256, (b - a + 1) * 256), "f4")


def tuile(t):
    i, j = t
    u = f"https://elevation-tiles-prod.s3.amazonaws.com/terrarium/{Z}/{i}/{j}.png"
    q = np.asarray(Image.open(io.BytesIO(urllib.request.urlopen(u, timeout=60).read())).convert("RGB")).astype("f4")
    M[(j - c) * 256 : (j - c + 1) * 256, (i - a) * 256 : (i - a + 1) * 256] = q[..., 0] * 256 + q[..., 1] + q[..., 2] / 256 - 32768


list(ThreadPoolExecutor(12).map(tuile, [(i, j) for i in range(a, b + 1) for j in range(c, d + 1)]))
M = M[round((y0 * N - c) * 256) : round((y1 * N - c) * 256), round((x0 * N - a) * 256) : round((x1 * N - a) * 256)]
alt = np.asarray(Image.fromarray(np.maximum(M, 0)).resize((LARGEUR, H), Image.Resampling.BOX))
km = 40075 * math.cos(math.radians(46.5)) * (x1 - x0) / LARGEUR  # taille d'un pixel
gy, gx = np.gradient(alt / 1000 * 7, km)
nz = 1 / np.sqrt(1 + gx**2 + gy**2)
ombre = np.clip((-gx * -0.58 + -gy * -0.52 + 0.62) * nz / 0.99, 0, 1)
p = 6
petit = np.asarray(Image.fromarray(alt).resize((LARGEUR // p, H // p), Image.Resampling.BOX))
sol = gaussian_filter(percentile_filter(petit, 25, size=round(60 / (km * p))), 25 / (km * p))
sol = np.asarray(Image.fromarray(sol).resize((LARGEUR, H), Image.Resampling.BICUBIC))
code = lambda v: np.sqrt(np.clip(v, 0, 4810) / 4810)
img = np.concatenate([code(alt), ombre, code(sol)])
Image.fromarray((img * 255 + 0.5).astype("u1")).save(SORTIE, quality=88, method=6)
print(SORTIE.name, LARGEUR, H, f"{km:.2f} km par pixel", SORTIE.stat().st_size // 1024, "Ko")
