"""Achats de pesticides : une colonne hexagonale par 45 km², haute et foncée comme les kilos par km².

`pesticides.py sombre` rend la même scène pour le mode foncé : les colonnes seules, sur fond transparent,
posées par le site sur son relief de nuit.

Le survol de la carte lit public/data/rendus/pesticides.json (contour visible de chaque colonne)."""
import json
import math
import sys

import numpy as np
from scipy.ndimage import gaussian_filter as flou

from base import DATA, PAPIER, S, SORTIE, TMP, X0, Y1, fondre, lire, rgb, tuiler, wgs
from scene import lin, maillage, matiere, rendre, scene, soleil

LARGEUR = 7.2  # km, plat à plat
RAYON = LARGEUR / math.sqrt(3)
INCL = 30
PALIERS = [(0, "#F4EBD3"), (40, "#F2DCA6"), (100, "#EFBE6C"), (200, "#E98F4A"), (350, "#DD5A41"), (600, "#B92A4B"), (1000, "#7A1650"), (1800, "#3D0B3C")]
# mode foncé : du bleu nuit au jaune, les couleurs d'origine de la carte ; mêmes valeurs que PEST_SOMBRE dans src/lib/papier.ts
PALIERS_SOMBRES = [(0, "#1E2A3D"), (40, "#3A2A52"), (100, "#5E2F70"), (200, "#8B3A8F"), (350, "#D9556B"), (600, "#F07F50"), (1000, "#F8B544"), (1800, "#FDE047")]


def hauteur(v):
    return 3 + v * 0.044


def hexagones():
    cr = np.load(TMP / "communes.npy")
    codes = json.loads((TMP / "codes.json").read_text())
    par = {k: r[1] or 0 for r in lire("pesticides.json")["rows"] for k in r[6]}
    v = np.array([par.get(c, np.nan) for c in codes])
    yy, xx = np.nonzero(cr)
    X, Y = X0 + (xx + 0.5) * 0.25, Y1 - (yy + 0.5) * 0.25
    q, r = (math.sqrt(3) / 3 * X - Y / 3) / RAYON, (2 / 3 * Y) / RAYON
    x, z = q, r
    y = -x - z
    rx, ry, rz = np.round(x), np.round(y), np.round(z)
    dx, dy, dz = abs(rx - x), abs(ry - y), abs(rz - z)
    a = (dx > dy) & (dx > dz)
    rx[a] = -ry[a] - rz[a]
    b = ~a & ~(dy > dz)
    rz[b] = -rx[b] - ry[b]
    cle = (rx.astype(int) + 5000) * 20000 + rz.astype(int) + 5000
    u, inv, n = np.unique(cle, return_inverse=True, return_counts=True)
    val = v[cr[yy, xx]]
    ok = np.isfinite(val)
    som, nb = np.bincount(inv[ok], val[ok], len(u)), np.bincount(inv[ok], minlength=len(u))
    k = n > LARGEUR**2 * math.sqrt(3) / 2 / 0.0625 * 0.45
    Q, R = u // 20000 - 5000, u % 20000 - 5000
    m = np.where(nb > 0, som / np.maximum(nb, 1), np.nan)
    return (RAYON * math.sqrt(3) * (Q + R / 2))[k], (RAYON * 1.5 * R)[k], m[k]


def survol(x, y, v):
    """Silhouette de chaque colonne telle qu'on la voit : pied et sommet décalé vers le nord."""
    from shapely.geometry import MultiPoint

    G = wgs()
    ang = np.radians(np.arange(6) * 60 + 30)
    out = []
    for i in np.argsort(-y):
        p = np.stack([x[i] + RAYON * np.cos(ang), y[i] + RAYON * np.sin(ang)], 1)
        d = 0 if np.isnan(v[i]) else hauteur(v[i]) * math.tan(math.radians(INCL))
        c = np.array(MultiPoint(np.r_[p, p + [0, d]]).convex_hull.exterior.coords)[:-1]
        lo, la = G(c[:, 0] * 1e3, c[:, 1] * 1e3)
        sx, sy = G(x[i] * 1e3, (y[i] + d) * 1e3)
        out.append([None if np.isnan(v[i]) else round(float(v[i])), [round(float(sx), 3), round(float(sy), 3)], [round(float(t), 3) for q in zip(lo, la) for t in q]])
    SORTIE.mkdir(parents=True, exist_ok=True)
    (SORTIE / "pesticides.json").write_text(json.dumps({"largeur_km": LARGEUR, "colonnes": ["kg_km2", "sommet", "contour"], "rows": out}, separators=(",", ":")))


def main(sombre=False):
    x, y, v0 = hexagones()
    if not sombre:
        survol(x, y, v0)
    v = np.nan_to_num(v0)
    paliers = PALIERS_SOMBRES if sombre else PALIERS
    st = np.array([a for a, _ in paliers])
    cs = np.array([lin(c) for _, c in paliers])
    col = np.stack([np.interp(v, st, cs[:, i]) for i in range(3)], -1)
    col[np.isnan(v0)] = lin("#232A36" if sombre else "#D8D4CC")
    h = hauteur(v)
    ang = np.radians(np.arange(6) * 60 + 30)
    c, s = np.cos(ang), np.sin(ang)
    R, b = RAYON * 0.985, 0.42  # joint fin, arête chanfreinée
    anneaux = [(R, 0 * h), (R, h - b), (R - b * 0.75, h - b * 0.2), (R - b * 1.7, h)]
    V = np.stack([np.stack([x[:, None] + r * c, y[:, None] + r * s, np.repeat(z[:, None], 6, 1)], -1) for r, z in anneaux], 1).reshape(-1, 3)
    base = np.arange(len(x))[:, None] * 24
    F = [np.concatenate([base + k * 6 + i, base + k * 6 + (i + 1) % 6, base + k * 6 + 6 + (i + 1) % 6, base + k * 6 + 6 + i], 1) for k in range(3) for i in range(6)]
    F += [np.concatenate([base + 18 + i for i in (0, 1, 2, 3)], 1), np.concatenate([base + 18 + i for i in (0, 3, 4, 5)], 1)]
    if sombre:
        # ciel bas et soleil rasant : flancs dans la nuit, sommets pleins de couleur
        scene(64, ((0.62, 0.74, 1), 0.42))
        soleil(300, 38, 3.8, 3, (1, 0.96, 0.9))
    else:
        scene(64, ((0.86, 0.91, 1), 0.62))
        soleil(300, 36, 2.7, 3, (1, 0.95, 0.87))
    maillage(V, np.concatenate(F), matiere(attribut="Col", rugosite=0.42, brillant=0.35), np.repeat(col, 24, 0))
    if sombre:
        im = rendre(INCL, transparent=True).astype("f4")
        # ombre portée au sud-est, dans la même image
        a = im[..., 3] / 255
        d = round(2.2 * S)
        o = 0.55 * np.roll(flou(a, 2 * S), (d, d), (0, 1))
        A = a + o * (1 - a)
        c = im[..., :3] * a[..., None] / np.maximum(A, 1e-4)[..., None]
        tuiler(np.concatenate([np.clip(c, 0, 255), A[..., None] * 255], -1).astype("u1"), "pesticides-sombre")
        return
    maillage([(-6000, 1000, 0), (8000, 1000, 0), (8000, 14000, 0), (-6000, 14000, 0)], [(0, 1, 2, 3)], matiere(tuple(lin("#E9E5DC")), rugosite=1, brillant=0))
    im = rendre(INCL).astype("f4") / 255
    sol = np.median(im[: int(40 * S), : int(200 * S)].reshape(-1, 3), 0)
    im = fondre(np.clip(im * rgb(PAPIER) / sol, 0, 1), PAPIER)
    tuiler((im * 255 + 0.5).astype("u1"), "pesticides")


if __name__ == "__main__":
    main("sombre" in sys.argv[1:])
