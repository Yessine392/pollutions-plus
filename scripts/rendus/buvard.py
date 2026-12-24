"""Sols pollués : la France en papier buvard, une goutte d'encre par grappe de sites.

L'encre se sépare en anneaux, un par famille de polluants, dans l'ordre de FAMILLES (du centre vers le bord). Dans une tache,
la surface de chaque anneau est sa part exacte des mentions ; la surface de la tache suit leur nombre. Deux gouttes
voisines se mêlent. De près (src/lib/cinqVues.ts), une goutte par site."""
import json

import numpy as np
from PIL import Image
from scipy.ndimage import distance_transform_edt, gaussian_filter, label

from base import FOND, H, S, SOMBRE, SORTIE, TMP, W, X0, Y1, bord, ecarts, l93, lire, rgb, teinte, tuiler

FAMILLES = ["Métaux", "BTEX / benzène", "Pesticides", "Solvants chlorés", "PCB", "Cyanures", "Hydrocarbures"]
ENCRES = teinte(["#DB4F27", "#F2A81C", "#8BB02A", "#D8357A", "#159C98", "#2A62DA", "#2A2358"], ["#FF6A3D", "#FFBE3B", "#A6D13A", "#FF5A9C", "#26C6BE", "#5B93FF", "#8E7BE8"])
BUVARD = teinte("#FAF6EC", "#232C42")
MAILLE = 30.0  # km entre deux gouttes
RAYON = 2.25  # km par racine de mention
rs = np.random.default_rng(2)


def bruit(s, sx=None):
    s, sx = s * S / 1.75, (sx or s) * S / 1.75
    k = max(1, int(min(s, sx) / 2))
    a = gaussian_filter(rs.normal(size=(H // k + 4, W // k + 4)).astype("f4"), (s / k, sx / k))
    a /= a.std()
    return np.asarray(Image.fromarray(a).resize((W + 3 * k, H + 3 * k), Image.BICUBIC))[:H, :W]


lisse = lambda z: (lambda t: t * t * (3 - 2 * t))(np.clip(z, 0, 1))


def encrer(cx, cy, R, P, k=5.0):
    """cx, cy, R en pixels, P : mentions par famille. Renvoie (couverture, couleur de l'encre, frange d'eau)."""
    u = S / 1.75
    # l'encre file le long des fibres : on déforme le plan avant de mesurer les distances
    w1 = (bruit(26) * 5 + bruit(9) * 1.9 + bruit(1.1, 7) * 0.55) * u
    w2 = (bruit(26) * 5 + bruit(9) * 1.9 + bruit(7, 1.1) * 0.55) * u
    somme, parts = np.zeros((H, W), "f4"), np.zeros((H, W, 7), "f4")
    for x, y, r, p in zip(cx, cy, R, P):
        m = r * 1.75 + 14 * u
        a0, a1, b0, b1 = max(0, int(y - m)), min(H, int(y + m) + 1), max(0, int(x - m)), min(W, int(x + m) + 1)
        f = min(1.0, r / (26 * u))  # les petites gouttes se déforment moins
        Y, X = np.mgrid[a0:a1, b0:b1].astype("f4")
        e = np.exp(-k * ((X + 0.5 - x + f * w1[a0:a1, b0:b1]) ** 2 + (Y + 0.5 - y + f * w2[a0:a1, b0:b1]) ** 2) / r**2)
        somme[a0:a1, b0:b1] += e
        parts[a0:a1, b0:b1] += e[..., None] * (p / p.sum()).astype("f4")
    del w1, w2
    rho = np.sqrt(np.maximum(-np.log(np.maximum(somme, 1e-12)) / k, 0))
    parts /= np.maximum(somme, 1e-12)[..., None]
    # dans une tache, chaque anneau reçoit exactement sa part de surface
    lb, n = label(rho < 1)
    idx = np.flatnonzero(lb.ravel())
    idx = idx[np.lexsort((rho.ravel()[idx], lb.ravel()[idx]))]
    g = lb.ravel()[idx]
    t = np.bincount(g, minlength=n + 1)
    debut = np.r_[0, np.cumsum(t)[:-1]]
    rho.ravel()[idx] = np.sqrt((np.arange(len(idx)) - debut[g] + 0.5) / t[g])
    total = np.zeros((n + 1, 7))
    for x, y, p in zip(cx, cy, P):
        a, b = min(max(int(y), 0), H - 1), min(max(int(x), 0), W - 1)
        total[lb[a, b] or lb[max(a - 9, 0) : a + 10, max(b - 9, 0) : b + 10].max()] += p
    total[0] = 1
    total[total.sum(1) == 0] = P.sum(0)
    dedans = lb > 0
    parts[dedans] = (total / total.sum(1, keepdims=True)).astype("f4")[lb[dedans]]
    gy, gx = np.gradient(rho)
    px = np.hypot(gx, gy) + 1e-5
    limites = np.sqrt(np.cumsum(parts, -1))
    grain = bruit(2.2) * 0.05 + bruit(0.8, 5) * 0.035 + bruit(40) * 0.05
    encres = np.array([rgb(h) for h in ENCRES])
    voile = np.ones((H, W, 3), "f4")
    avant = np.zeros((H, W), "f4")
    couvre = np.zeros((H, W), "f4")
    clair = np.zeros((H, W, 3), "f4")
    for i in range(7):
        fin = limites[..., i] if i < 6 else np.ones_like(avant)
        large = np.maximum(fin - avant, 1e-4)
        e = np.maximum(np.minimum(large * 0.5, 0.10), px * 1.2)
        entre = np.where(avant > 0, lisse((rho - avant) / e + 0.5), 1)
        sort = lisse((fin - rho) / np.where(fin > 0.9995, np.maximum(px * 1.3, 0.012), e) + 0.5)
        v = np.clip((rho - avant) / large, 0, 1)
        d = np.clip(entre * sort * (0.58 + 0.42 * v**2.4) * (1 + grain), 0, 1) * (large > 0.004)
        voile *= 1 - d[..., None] * (1 - encres[i])
        clair += d[..., None] * encres[i]
        couvre = np.maximum(couvre, d)
        avant = fin
    frange = np.clip((1.22 - rho) / 0.22, 0, 1) ** 1.5 * np.clip((rho - 1) / (px * 1.3) + 0.5, 0, 1) * 0.16
    return voile, clair, couvre, frange


def main():
    d = lire("sols.json")
    i = {c: k for k, c in enumerate(d["columns"])}
    rows = [r for r in d["rows"] if r[i["lat"]] > 41 and -6 < r[i["lon"]] < 10]
    x, y = (np.array(v) / 1e3 for v in l93()([r[i["lon"]] for r in rows], [r[i["lat"]] for r in rows]))
    V = np.array([[f in r[i["polluants"]] for f in FAMILLES] for r in rows], float)
    nomme = V.sum(1) > 0
    # une goutte par maille en quinconce, au barycentre de ses sites
    ligne = np.round(y / (MAILLE * 0.866))
    colonne = np.round((x - np.where(ligne % 2, MAILLE / 2, 0)) / MAILLE)
    _, g = np.unique(np.c_[ligne, colonne][nomme], axis=0, return_inverse=True)
    g = g.ravel()
    n = np.bincount(g)
    P = np.stack([np.bincount(g, V[nomme][:, k]) for k in range(7)], 1)
    cx, cy = np.bincount(g, x[nomme]) / n, np.bincount(g, y[nomme]) / n
    R = RAYON * np.sqrt(P.sum(1))
    print(len(rows), "sites,", int(nomme.sum()), "avec un polluant nommé,", len(n), "gouttes")
    if not SOMBRE:
        lignes = []
        sites = [r for r, o in zip(rows, nomme) if o]
        for k in np.argsort(R):  # les petites gouttes d'abord : elles répondent avant les grandes qui les entourent
            noms = {}
            for q in np.flatnonzero(g == k):
                c = sites[q][i["commune"]]
                noms[c] = noms.get(c, 0) + 1
            t = np.linspace(0, 2 * np.pi, 25)
            lignes.append([int(n[k]), P[k].astype(int).tolist(), max(noms, key=lambda c: (noms[c], c)), ecarts(cx[k] + R[k] * np.cos(t), cy[k] + R[k] * np.sin(t))])
        (SORTIE / "buvard.json").write_text(json.dumps({"familles": FAMILLES, "rows": lignes}, ensure_ascii=False, separators=(",", ":")))

    voile, clair, couvre, frange = encrer((cx - X0) * S, (Y1 - cy) * S, R * S, P)
    papier = rgb(BUVARD) * (1 + (0.010 * bruit(0.7) + 0.008 * bruit(1.6) + 0.006 * bruit(22) + 0.008 * bruit(0.6, 3.5)) * teinte(1, 3.2))[..., None]
    if SOMBRE:  # sur papier noir l'encre est opaque et claire
        im = papier * (1 - 0.55 * frange[..., None])
        im = im * (1 - couvre[..., None]) + np.clip(clair * 1.04, 0, 1) * np.clip(couvre[..., None] * 1.15, 0, 1) * 0.94
    else:
        im = papier * voile * (1 - frange[..., None] * (1 - rgb("#8478A8")))
    del voile, clair
    # la feuille déchirée : le pays, débordé par ses taches de côte
    pays = np.asarray(Image.open(TMP / "masque.png").convert("L").resize((W, H), Image.BILINEAR)) > 127
    pays |= couvre > 0.2
    ds = (distance_transform_edt(pays) - distance_transform_edt(~pays)).astype("f4") / S + 8 + 1.1 * bruit(14) + 0.8 * bruit(4) + 0.35 * bruit(1.2)
    feuille = np.clip(ds * S / 1.6 + 0.5, 0, 1)
    dechire = np.clip(1 - ds / 2.2, 0, 1) * feuille
    im = im + dechire[..., None] * teinte(0.3, 0.16) * (1 - im)
    r = lambda a, km, flou: gaussian_filter(np.roll(a, (round(km * S), round(km * 0.85 * S)), (0, 1)), flou * S)
    ombre = r(feuille, 4.5, 3) * teinte(0.26, 0.5) + r(feuille, 1.6, 1) * teinte(0.16, 0.3)
    fond, e = rgb(FOND), bord()
    if SOMBRE:
        a = np.clip(feuille + ombre * (1 - feuille), 0, 1)
        out = np.concatenate([np.clip(im * (feuille / np.maximum(a, 1e-3))[..., None], 0, 1), (a * e)[..., None]], -1)
    else:
        out = im * feuille[..., None] + fond * ((1 - ombre) * (1 - feuille))[..., None]
        out = np.clip(out, 0, 1) * e[..., None] + fond * (1 - e[..., None])
    tuiler((out * 255 + 0.5).astype("u1"), "buvard", qualite=84)


main()
