"""Sols consommés : la France en motte de terre, un bloc pour dix hectares de champs, prairies ou forêts bâtis.

La teinte du sol dit la part déjà artificialisée (OCS GE), la couleur des blocs la part du sol consommée à
15 km à la ronde. Le survol de la carte lit public/data/rendus/artif.json (contour visible de chaque pile)."""
import json
import math
import sys

import numpy as np
from PIL import Image

from base import PAPIER, S, SORTIE, TMP, X0, Y1, bord, fondre, lire, rgb, tuiler, wgs
from scene import lin, maillage, matiere, rendre, scene, soleil

NOIR = "#0A0F1C"  # fond foncé de la carte (src/lib/fondMap.ts)
BLOC_HA = 10.0
CASE = 5.0  # km, côté d'une case ; la grille est tournée pour montrer deux faces de chaque pile
ANGLE = math.radians(24)
HAUT = 6.0  # km de la scène par bloc : volontairement étiré, pour séparer les villes
INCL = 30
BAS = -12.0  # dessous de la motte
COUPES = (0, -1.1, -1.2, -4.2, -4.7, -7.6, -8.2, BAS)  # couches de terre visibles sur la tranche
TAUX = (0.2, 0.5, 0.9, 1.5, 2.4, 4)  # % du sol consommé alentour → couleur du bloc
OCS = (0, 3, 6, 10, 18, 35, 70)  # % du sol déjà artificialisé → teinte du terrain
THEMES = {
    "artif": {
        "sol": ("#7C9068", "#93A67B", "#ADBB90", "#C4CDA8", "#D8D8C1", "#E6DFD0", "#DDD6CE"),
        "neige": "#F3F2EC",
        "blocs": ("#F3E3C8", "#EBC79C", "#DE9A68", "#C8603F", "#972F2E", "#541628"),
        "terre": ("#4E6B35", "#4A3524", "#4A3524", "#5A3D27", "#8A5F3A", "#9A6D43", "#B98F5E", "#C7A578"),
        "table": "#E9E5DC",
        "ciel": ((0.88, 0.92, 1), 0.62),
        "soleil": (2.9, (1, 0.95, 0.87)),
    },
    # mêmes tons que la légende du mode foncé : du vert profond (sol vivant) au blanc béton
    "artif-sombre": {
        "sol": ("#0D3B2C", "#12492F", "#1C5A3C", "#35674A", "#56705A", "#6B7568", "#777A74"),
        "neige": "#7F9293",
        "blocs": ("#5B7D48", "#A2A557", "#D6B46A", "#E9906A", "#F3B9A0", "#FBF4EA"),
        "terre": ("#123A26", "#1A1512", "#1A1512", "#241B16", "#33261D", "#3B2C21", "#46362A", "#4D3C2F"),
        "table": "#0C1220",
        "ciel": ((0.55, 0.68, 1), 0.42),
        "soleil": (3.3, (1, 0.93, 0.84)),
    },
}
CT, ST = math.cos(ANGLE), math.sin(ANGLE)
CARRE = np.array([(-1, -1), (1, -1), (1, 1), (-1, 1)])


def degrade(seuils, couleurs, v):
    c = np.array([lin(h) for h in couleurs])
    return np.stack([np.interp(v, seuils, c[:, i]) for i in range(3)], -1)


def communes():
    return np.load(TMP / "communes.npy"), json.loads((TMP / "codes.json").read_text()), lire("artif-communes.json")["v"]


def hilbert(x, y, n):
    d, x, y, s = np.zeros_like(x), x.copy(), y.copy(), n // 2
    while s:
        rx, ry = ((x & s) > 0).astype(int), ((y & s) > 0).astype(int)
        d += s * s * ((3 * rx) ^ ry)
        f = (ry == 0) & (rx == 1)
        x2, y2 = np.where(f, n - 1 - x, x), np.where(f, n - 1 - y, y)
        x, y = np.where(ry == 0, y2, x2), np.where(ry == 0, x2, y2)
        s //= 2
    return d


def piles():
    """Hectares par case, puis nombre entier de blocs, en gardant le total juste de proche en proche."""
    from scipy.spatial import cKDTree

    cr, codes, com = communes()
    n = np.maximum(np.bincount(cr.ravel(), minlength=len(codes)), 1)
    yy, xx = np.nonzero(cr)
    c = cr[yy, xx]
    X, Y = X0 + (xx + 0.5) * 0.25, Y1 - (yy + 0.5) * 0.25
    i, j = np.floor((X * CT + Y * ST) / CASE).astype(int), np.floor((-X * ST + Y * CT) / CASE).astype(int)
    i0, j0 = i.min(), j.min()
    cote = 1 << int(max((i - i0).max(), (j - j0).max())).bit_length()
    u, inv, nb = np.unique((i - i0) * cote + j - j0, return_inverse=True, return_counts=True)
    ui, uj = u // cote, u % cote
    par = np.array([[(com.get(k) or [0] * 9)[t] or 0 for k in codes] for t in (1, 2)])  # total, logements
    ha, hab = (np.bincount(inv, (p / n)[c], len(u)) for p in par)
    cx, cy = (ui + i0 + 0.5) * CASE, (uj + j0 + 0.5) * CASE
    # case trop entamée par la mer : ses hectares vont à la case pleine la plus proche
    plein = nb > 0.33 * CASE * CASE / 0.0625
    idx = np.nonzero(plein)[0]
    vers = np.arange(len(u))
    vers[~plein] = idx[cKDTree(np.c_[cx, cy][plein]).query(np.c_[cx, cy][~plein])[1]]
    ha, hab = np.bincount(vers, ha, len(u)), np.bincount(vers, hab, len(u))
    o = np.argsort(hilbert(ui, uj, cote))
    blocs = np.zeros(len(u), int)
    blocs[o] = np.diff(np.r_[0, np.floor(np.cumsum(ha[o]) / BLOC_HA + 0.5)]).astype(int)
    # commune qui pèse le plus dans la case : elle donne son nom à l'infobulle
    cle, k2 = np.unique(vers[inv].astype(np.int64) * len(codes) + c, return_inverse=True)
    poids = np.bincount(k2, (par[0] / n)[c])
    prem = np.lexsort((-poids, cle // len(codes)))
    cases, d = np.unique((cle // len(codes))[prem], return_index=True)
    nom = np.zeros(len(u), int)
    nom[cases] = (cle % len(codes))[prem][d]
    k = blocs > 0
    x, y = cx * CT - cy * ST, cx * ST + cy * CT
    print(f"{par[0].sum():.0f} ha en entrée, {ha.sum():.0f} placés, {blocs.sum()} blocs, pile max {blocs.max()}")
    return x[k], y[k], blocs[k], ha[k], hab[k], [(codes[t], (com.get(codes[t]) or [""])[0]) for t in nom[k]]


def terrain(r=0.5):
    """Altitude de la scène, part artificialisée, neige et masque du pays, une valeur tous les r km."""
    from scipy.ndimage import gaussian_filter, label

    from preparer import altitude

    f = TMP / "altitude.npy"
    if not f.exists():
        np.save(f, altitude(r))
    alt = np.load(f)
    h, w = alt.shape
    cr, codes, com = communes()
    ocs = np.array([np.nan if not (com.get(c) and com[c][10] and com[c][10][3] is not None) else com[c][10][3] for c in codes])[cr]
    ok = np.isfinite(ocs) & (cr > 0)
    poids = gaussian_filter(ok.astype("f4"), 3.2)
    ocs = gaussian_filter(np.where(ok, ocs, 0).astype("f4"), 3.2) / np.maximum(poids, 1e-3)
    ocs = ocs.reshape(h, 2, w, 2).mean((1, 3))
    m = (cr > 0).reshape(h, 2, w, 2).mean((1, 3)) > 0.5
    iles, _ = label(m)
    taille = np.bincount(iles.ravel())
    taille[0] = 0
    m = np.isin(iles, np.nonzero(taille > 60)[0])
    a = np.maximum(np.where(m, alt, 0), 0)
    z = a / 1000 * 7 * (1 + 0.9 * np.exp(-gaussian_filter(a, 6) / 350))
    return z, ocs, np.clip((a - 2000) / 900, 0, 1)[..., None], m, r


def motte(z, col, m, r, terre):
    """Le pays découpé, son relief dessus et sa tranche de terre dessous."""
    from scipy.ndimage import gaussian_filter, map_coordinates

    h, w = m.shape
    coin = np.zeros((h + 1, w + 1), bool)
    for a, b in ((0, 0), (1, 0), (0, 1), (1, 1)):
        coin[a : h + a, b : w + b] |= m
    num = -np.ones((h + 1, w + 1), "i4")
    num[coin] = np.arange(coin.sum())
    L, C = np.nonzero(coin)
    lire_ = lambda g: map_coordinates(g, [L - 0.5, C - 0.5], order=1, mode="nearest")
    zz, cc = lire_(z), np.stack([lire_(col[..., i]) for i in range(3)], -1)
    # littoral adouci : les sommets du bord glissent vers le contour moyen
    doux = gaussian_filter(m.astype("f4"), 1.0)
    gy, gx = (lire_(g) for g in np.gradient(doux))
    dedans = np.zeros_like(coin)
    dedans[1:-1, 1:-1] = m[:-1, :-1] & m[1:, :-1] & m[:-1, 1:] & m[1:, 1:]
    t = np.clip((0.5 - lire_(doux)) / (gx**2 + gy**2 + 1e-4), -1, 1) * ~dedans[L, C]
    X, Y = X0 + (C + np.clip(t * gx, -0.7, 0.7)) * r, Y1 - (L + np.clip(t * gy, -0.7, 0.7)) * r
    a, b = np.nonzero(m)
    maillage(np.stack([X, Y, zz], -1), np.stack([num[a, b], num[a + 1, b], num[a + 1, b + 1], num[a, b + 1]], -1), matiere(attribut="Col", rugosite=0.95, brillant=0.05), cc, lisse=True)
    P, bords = np.pad(m, 1), []
    for (dl, dc), (p, q) in {(1, 0): ((1, 0), (1, 1)), (-1, 0): ((0, 1), (0, 0)), (0, 1): ((1, 1), (0, 1)), (0, -1): ((0, 0), (1, 0))}.items():
        k = ~P[a + 1 + dl, b + 1 + dc]
        bords.append(np.stack([num[a[k] + p[0], b[k] + p[1]], num[a[k] + q[0], b[k] + q[1]]], -1))
    u, inv = np.unique(np.concatenate(bords), return_inverse=True)
    e, n = inv.reshape(-1, 2), len(u)
    onde = 0.25 * (np.sin(X[u] / 11) + np.sin(Y[u] / 8.3 + 1) + 0.7 * np.sin((X[u] + Y[u]) / 4.1))
    V, K = [], []
    for i, (d, coul) in enumerate(zip(COUPES, terre)):
        haut = zz[u] if i == 0 else d + (0 if i in (1, 2, len(COUPES) - 1) else onde)
        V.append(np.stack([X[u], Y[u], np.minimum(haut, zz[u] - i * 0.01)], -1))
        K.append(np.tile(lin(coul), (n, 1)))
    F = np.concatenate([np.stack([e[:, 0] + i * n, e[:, 0] + (i + 1) * n, e[:, 1] + (i + 1) * n, e[:, 1] + i * n], -1) for i in range(len(COUPES) - 1)])
    maillage(np.concatenate(V), F, matiere(attribut="Col", rugosite=1, brillant=0), np.concatenate(K))


def empiler(x, y, z, blocs, ha, couleurs):
    from scipy.spatial import cKDTree

    arbre = cKDTree(np.c_[x, y])
    part = np.array([(ha[k] * np.exp(-((x[k] - a) ** 2 + (y[k] - b) ** 2) / 98)).sum() for k, a, b in zip(arbre.query_ball_point(np.c_[x, y], 21), x, y)]) / (2 * np.pi * 49)
    rep = np.repeat(np.arange(len(x)), blocs)
    rang = np.concatenate([np.arange(t) for t in blocs])
    n, d, b, h = len(rep), CASE * 0.455, 0.36, HAUT * 0.965  # demi-côté, chanfrein, joint entre blocs
    V = []
    for rayon, dz in ((d - b, 0), (d, b), (d, h - b), (d - b, h)):
        c = CARRE * rayon
        xy = np.stack([c[:, 0] * CT - c[:, 1] * ST, c[:, 0] * ST + c[:, 1] * CT], -1)
        V.append(np.concatenate([np.c_[x[rep], y[rep]][:, None] + xy, np.repeat((z[rep] - 0.5 + rang * HAUT + dz)[:, None, None], 4, 1)], -1))
    base = np.arange(n)[:, None] * 16
    F = [base + np.array([k * 4 + i, k * 4 + (i + 1) % 4, k * 4 + 4 + (i + 1) % 4, k * 4 + 4 + i]) for k in range(3) for i in range(4)] + [base + np.array([12, 13, 14, 15])]
    teinte = degrade(TAUX, couleurs, part)[rep] * np.random.default_rng(1).uniform(0.92, 1.07, (n, 1))
    maillage(np.stack(V, 1).reshape(-1, 3), np.concatenate(F), matiere(attribut="Col", rugosite=0.45, brillant=0.35), np.repeat(teinte, 16, 0))


def survol(x, y, z, blocs, ha, hab, noms):
    """Silhouette de chaque pile telle qu'on la voit, du nord au sud (la dernière passe devant).

    Contours en millièmes de degré, chaque sommet en écart au précédent ; noms sans répétition."""
    from shapely.geometry import MultiPoint

    G, t = wgs(), math.tan(math.radians(INCL))
    c = CARRE * CASE * 0.455
    pied = np.stack([c[:, 0] * CT - c[:, 1] * ST, c[:, 0] * ST + c[:, 1] * CT], -1)
    liste = sorted(set(noms))
    rang = {n: i for i, n in enumerate(liste)}
    out = []
    for i in np.argsort(-y):
        p = pied + [x[i], y[i] + z[i] * t]
        q = np.array(MultiPoint(np.r_[p, p + [0, blocs[i] * HAUT * t]]).convex_hull.exterior.coords)[:-1]
        lo, la = G(q[:, 0] * 1e3, q[:, 1] * 1e3)
        e = np.round(np.stack([lo, la], -1) * 1000).astype(int)
        e = np.r_[e[:1], np.diff(e, axis=0)]
        out.append([round(float(ha[i])), round(100 * float(hab[i] / max(ha[i], 1e-6))), rang[noms[i]], e.ravel().tolist()])
    SORTIE.mkdir(parents=True, exist_ok=True)
    (SORTIE / "artif.json").write_text(json.dumps({"case_km": CASE, "bloc_ha": BLOC_HA, "colonnes": ["ha", "pct_logements", "nom", "contour"], "noms": liste, "rows": out}, ensure_ascii=False, separators=(",", ":")))


def halo(ecart, plein=8.0, vide=55.0):
    """Opacité : 1 sur le pays, ses piles et leurs ombres (ce qui diffère de la table), 0 à `vide` km de là."""
    from scipy.ndimage import binary_opening, distance_transform_edt, zoom

    h, w = (t // 4 for t in ecart.shape)
    objet = binary_opening(ecart[: h * 4, : w * 4].reshape(h, 4, w, 4).mean((1, 3)) > 0.03, iterations=2)
    t = np.clip((distance_transform_edt(~objet) * 4 / S - plein) / (vide - plein), 0, 1)
    a = zoom(1 - t * t * (3 - 2 * t), (ecart.shape[0] / h, ecart.shape[1] / w), order=1)
    return np.clip(a, 0, 1).astype("f4") * bord()


def dessiner(nom, x, y, zb, blocs, ha, z, ocs, neige, m, r):
    t = THEMES[nom]
    scene(48, t["ciel"])
    soleil(305, 35, t["soleil"][0], 2.5, t["soleil"][1])
    motte(z, degrade(OCS, t["sol"], ocs) * (1 - neige) + lin(t["neige"]) * neige, m, r, t["terre"])
    empiler(x, y, zb, blocs, ha, t["blocs"])
    maillage([(-6000, 1000, BAS), (8000, 1000, BAS), (8000, 14000, BAS), (-6000, 14000, BAS)], [(0, 1, 2, 3)], matiere(tuple(lin(t["table"])), rugosite=1, brillant=0))
    im = rendre(INCL).astype("f4") / 255
    fond = np.median(im[: int(40 * S), : int(200 * S)].reshape(-1, 3), 0)
    if nom == "artif":
        im = fondre(np.clip(im * rgb(PAPIER) / fond, 0, 1), PAPIER)
    else:  # fond foncé : la table prend la couleur de la carte et s'efface autour du pays, qui garde ses voisins
        im = np.concatenate([np.clip(im + rgb(NOIR) - fond, 0, 1), halo(np.abs(im - fond).max(-1))[..., None]], -1)
    im = (im * 255 + 0.5).astype("u1")
    if S > 4:
        tuiler(im, nom)
    else:
        Image.fromarray(im).save(TMP / f"{nom}.png")


def main():
    x, y, blocs, ha, hab, noms = piles()
    z, ocs, neige, m, r = terrain()
    zb = z[np.clip(((Y1 - y) / r).astype(int), 0, m.shape[0] - 1), np.clip(((x - X0) / r).astype(int), 0, m.shape[1] - 1)]
    survol(x, y, zb, blocs, ha, hab, noms)
    for nom in sys.argv[1:] or THEMES:
        dessiner(nom, x, y, zb, blocs, ha, z, ocs, neige, m, r)


if __name__ == "__main__":
    main()
