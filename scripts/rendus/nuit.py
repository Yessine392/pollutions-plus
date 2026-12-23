"""Lumière la nuit : chaque point est une part de lumière, posée au hasard dans sa commune.

Or : la lumière qui reste la dernière année. Bleu : celle qui s'est éteinte depuis la première."""
import json

import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter as flou

from base import H, NUIT, S, TMP, W, X0, X1, Y0, Y1, fondre, lire, tuiler
from papier import relief_et_masque

POINTS = 0.9  # points par unité de radiance et par km²


def semis():
    L = lire("lumiere-communes.json")["v"]
    cr = np.load(TMP / "communes.npy")
    codes = json.loads((TMP / "codes.json").read_text())
    ordre = np.argsort(cr.ravel(), kind="stable")
    deb = np.searchsorted(cr.ravel()[ordre], np.arange(len(codes) + 1))
    rng = np.random.default_rng(2)
    reste, eteint = np.zeros((H, W), "f4"), np.zeros((H, W), "f4")
    for i, c in enumerate(codes):
        px = ordre[deb[i] : deb[i + 1]]
        if not i or c not in L or not L[c][2] or len(px) < 1:
            continue
        a, b = L[c][2][0] or 0, L[c][2][-1] or 0
        m = max(a, b)
        n = rng.poisson(m * len(px) * 0.0625 * POINTS)
        if not n:
            continue
        y, x = np.divmod(px, cr.shape[1])
        # le bourg au centre de la commune ; plus elle est lumineuse, plus la ville la remplit
        dens = min(1, a / 25)
        cy, cx = y.mean(), x.mean()
        sg = (0.20 + 0.8 * dens) * np.sqrt(len(px))
        w = np.exp(-((x - cx) ** 2 + (y - cy) ** 2) / (2 * sg**2)) + 0.02 + dens * 0.8
        k = rng.choice(len(px), n, p=w / w.sum())
        X, Y = (x[k] + rng.random(n)) * 0.25 * S, (y[k] + rng.random(n)) * 0.25 * S
        la = rng.random(n) < b / m
        for t, s in ((reste, la), (eteint, ~la if a > b else np.zeros(n, bool))):
            np.add.at(t, (np.clip(Y[s].astype(int), 0, H - 1), np.clip(X[s].astype(int), 0, W - 1)), 1)
    return reste, eteint


def halo(a, rayons):
    # flous larges calculés au quart de la taille : même résultat, dix fois moins de calcul
    out = np.zeros_like(a)
    q = a[: H // 4 * 4, : W // 4 * 4].reshape(H // 4, 4, W // 4, 4).mean((1, 3))
    for s, c in rayons:
        s = s * S / 2.5
        if s < 5:
            out += c * flou(a, s) * (S / 2.5) ** 2
        else:
            g = Image.fromarray(flou(q, s / 4)).resize((W, H), Image.BICUBIC)
            out += c * np.asarray(g) * (S / 2.5) ** 2
    return out


def main():
    reste, eteint = semis()
    rel, m = relief_et_masque()
    lw = halo(reste, [(0.45, 1.0), (1.4, 0.9), (4, 0.7), (13, 0.55), (40, 0.35)])
    lb = halo(eteint, [(0.45, 1.0), (1.4, 0.9), (4, 0.75), (12, 0.6)])
    rel = 1 + (rel - 1) * (0.25 + 0.75 * m)  # hors de France : relief à peine deviné, sans les marches des fonds marins
    sh = np.clip(np.nan_to_num(rel, nan=1.0), 0.1, 1.2) ** 2.2
    a = (np.array([9, 14, 30], "f4") / 255 * (1 - m[..., None]) * 0.95 + np.array([30, 40, 68], "f4") / 255 * m[..., None]) * sh[..., None]
    tw, tb = 1 - np.exp(-(lw**0.82) * 0.42), 1 - np.exp(-(lb**0.85) * 0.46)
    cw = np.stack([np.interp(tw, [0, 0.25, 0.55, 0.85, 1], c) for c in ((0, 0.50, 0.92, 1, 1), (0, 0.22, 0.60, 0.88, 0.98), (0, 0.05, 0.20, 0.58, 0.90))], -1)
    cb = np.stack([np.interp(tb, [0, 0.3, 0.7, 1], c) for c in ((0, 0.05, 0.16, 0.42), (0, 0.20, 0.50, 0.78), (0, 0.42, 0.86, 1))], -1)
    r = (0.45 + 0.55 * sh)[..., None]
    o = 1 - (1 - np.clip(a, 0, 1)) * (1 - np.clip(cb * 0.95 * r * (1 - tw[..., None] * 0.45), 0, 1)) * (1 - np.clip(cw * r, 0, 1))
    o = np.clip(np.nan_to_num(fondre(o.astype("f4"), NUIT)), 0, 1)
    tuiler((o * 255 + 0.5).astype("u1"), "nuit", qualite=84)


if __name__ == "__main__":
    main()
