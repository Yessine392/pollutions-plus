"""Outils communs aux rendus de la carte (voir README.md).

Tout est calculé en Lambert 93, en kilomètres, sur le cadre X0..X1 / Y0..Y1, puis découpé en tuiles
Web Mercator de 512 px par `tuiler`. Les fichiers de travail vont dans $RENDUS_TMP (/tmp/rendus)."""
import json
import math
import os
from pathlib import Path

import numpy as np
from PIL import Image

Image.MAX_IMAGE_PIXELS = None
RACINE = Path(__file__).resolve().parents[2]
DATA = RACINE / "public/data"
SORTIE = DATA / "rendus"
TMP = Path(os.environ.get("RENDUS_TMP", "/tmp/rendus"))
TMP.mkdir(parents=True, exist_ok=True)

X0, X1, Y0, Y1 = -60.0, 1360.0, 5960.0, 7240.0  # km, Lambert 93
S = float(os.environ.get("RENDUS_PX_KM", 4.5))  # pixels par km des images finales (zoom 8 en tuiles de 512)
W, H = round((X1 - X0) * S), round((Y1 - Y0) * S)
PAPIER = "#ECE8DF"  # mer et hors-carte : même valeur que --papier dans src/lib/papier.ts
NUIT = "#080C18"
SOMBRE = os.environ.get("RENDUS_THEME") == "sombre"  # même volume, éclairé de nuit ; tuiles dans <nom>-sombre/
NOIR = "#0A0F1C"  # fond foncé de la carte (src/lib/fondMap.ts)
FOND = NOIR if SOMBRE else PAPIER
teinte = lambda clair, sombre: sombre if SOMBRE else clair


def lire(f):
    return json.loads((DATA / f).read_text())


def rgb(h):
    return np.array([int(h[i : i + 2], 16) for i in (1, 3, 5)], "f4") / 255


def l93():
    from pyproj import Transformer

    return Transformer.from_crs(4326, 2154, always_xy=True).transform


def wgs():
    from pyproj import Transformer

    return Transformer.from_crs(2154, 4326, always_xy=True).transform


def bord(marge=70.0, flou=22.0):
    """Fondu vers la couleur du papier au bord du cadre : 1 au centre, 0 au bord."""
    x = np.minimum(np.arange(W) + 0.5, W - np.arange(W) - 0.5) / S
    y = np.minimum(np.arange(H) + 0.5, H - np.arange(H) - 0.5) / S
    f = lambda d: (lambda t: t * t * (3 - 2 * t))(np.clip((d - 6) / (marge - 6), 0, 1))
    return (f(y)[:, None] * f(x)[None]).astype("f4")


def fondre(img, couleur):
    """Raccorde une image RGB flottante à la couleur unie du fond de la carte."""
    e = bord()[..., None]
    return img * e + rgb(couleur) * (1 - e)


def ecarts(x, y):
    """Contour en km → millièmes de degré, chaque sommet en écart au précédent (lu par `deplier`, colonnes.ts)."""
    e = np.round(np.stack(wgs()(np.asarray(x) * 1e3, np.asarray(y) * 1e3), -1) * 1000).astype(int)
    return np.r_[e[:1], np.diff(e, axis=0)].ravel().tolist()


def tuiler(img, nom, zmax=8 if S > 4 else 7, zmin=3, qualite=82):
    """Image du cadre Lambert 93 (uint8, RGB ou RGBA) → tuiles Web Mercator 512 px en WebP."""
    import shutil

    from scipy.ndimage import map_coordinates

    if SOMBRE:
        nom += "-sombre"
    dossier = SORTIE / nom
    shutil.rmtree(dossier, ignore_errors=True)
    T, G = l93(), wgs()
    c = img.shape[2]
    if c == 4:  # alpha prémultiplié : pas de liseré sombre à l'interpolation
        a = img[..., 3:].astype("f4") / 255
        img = np.concatenate([(img[..., :3] * a + 0.5).astype("u1"), img[..., 3:]], -1)
    bx = np.r_[np.linspace(X0, X1, 40), np.linspace(X0, X1, 40), np.full(40, X0), np.full(40, X1)] * 1e3
    by = np.r_[np.full(40, Y0), np.full(40, Y1), np.linspace(Y0, Y1, 40), np.linspace(Y0, Y1, 40)] * 1e3
    lo, la = G(bx, by)
    n = 2**zmax
    mx = (lo + 180) / 360 * n
    my = (1 - np.arcsinh(np.tan(np.radians(la))) / math.pi) / 2 * n
    vide = FOND_TUILE.get(nom, rgb(FOND if SOMBRE else PAPIER))
    niveau, total, poids = {}, 0, 0
    pp = (np.arange(512) + 0.5) / 512
    gros = np.linspace(0, 1, 17)
    for tx in range(int(mx.min()), int(mx.max()) + 1):
        for ty in range(int(my.min()), int(my.max()) + 1):
            # projection exacte sur une grille grossière, interpolée ensuite (écart < 0,1 px)
            gx, gy = np.meshgrid(tx + gros, ty + gros)
            X, Y = T(gx / n * 360 - 180, np.degrees(np.arctan(np.sinh(math.pi * (1 - 2 * gy / n)))))
            i, j = np.meshgrid(pp * 16, pp * 16, indexing="ij")
            X, Y = (map_coordinates(v, [i, j], order=1) / 1e3 for v in (X, Y))
            u, v = (X - X0) * S - 0.5, (Y1 - Y) * S - 0.5
            if u.max() < 0 or v.max() < 0 or u.min() > W or v.min() > H:
                # hors du cadre mais dans l'emprise déclarée à la carte : une tuile unie plutôt qu'une erreur 404
                niveau[tx, ty] = np.zeros((512, 512, 4), "f4") if c == 4 else np.broadcast_to(vide * 255, (512, 512, 3)).astype("f4")
                continue
            u0, u1 = max(0, int(u.min()) - 3), min(W, int(u.max()) + 4)
            v0, v1 = max(0, int(v.min()) - 3), min(H, int(v.max()) + 4)
            z = img[v0:v1, u0:u1]
            t = np.stack([map_coordinates(z[..., k].astype("f4"), [v - v0, u - u0], order=1, mode="nearest" if c == 3 else "constant") for k in range(c)], -1)
            niveau[tx, ty] = t
    z = zmax
    while True:
        for (tx, ty), t in niveau.items():
            if c == 4:
                a = np.maximum(t[..., 3:], 1) / 255
                t = np.concatenate([np.clip(t[..., :3] / a, 0, 255), t[..., 3:]], -1)
            p = dossier / str(z) / str(tx)
            p.mkdir(parents=True, exist_ok=True)
            f = p / f"{ty}.webp"
            Image.fromarray((t + 0.5).clip(0, 255).astype("u1")).save(f, quality=qualite, method=5, alpha_quality=80)
            total += 1
            poids += f.stat().st_size
        if z == zmin:
            break
        haut = {}
        for (tx, ty), t in niveau.items():
            m = haut.get((tx // 2, ty // 2))
            if m is None:
                m = haut[tx // 2, ty // 2] = np.zeros((512, 512, c), "f4")
                if c == 3:
                    m[:] = vide * 255
            d = t.reshape(256, 2, 256, 2, c).mean((1, 3))
            m[(ty % 2) * 256 : (ty % 2) * 256 + 256, (tx % 2) * 256 : (tx % 2) * 256 + 256] = d
        niveau, z = haut, z - 1
    marge = 0.02
    print("emprise", [round(float(v), 2) for v in (lo.min() + marge, la.min() + marge, lo.max() - marge, la.max() - marge)])
    print(f"{nom} : {total} tuiles, {poids / 1e6:.1f} Mo")


FOND_TUILE = {"nuit": rgb(NUIT), "billes-sombre": rgb(NUIT)}
