"""Extinction des lumières : un carton percé d'un trou par commune, une lampe derrière.

Surface du trou : la lumière des deux premières années de mesure. Un cache en bouche le milieu : c'est la part disparue
depuis ; l'anneau qui reste est la lumière d'aujourd'hui. Couleur : ce que la commune a fait de ses rues (src/lib/cinqVues.ts).
Les trous trop serrés s'écartent (`carton.json` garde ces écarts, que la carte résorbe en approchant, et la lumière d'avant)."""
import json
import math

import numpy as np
from PIL import Image
from scipy.ndimage import distance_transform_edt, gaussian_filter
from scipy.spatial import cKDTree

from base import FOND, H, S, SOMBRE, SORTIE, TMP, W, X0, X1, Y0, Y1, bord, lire, rgb, teinte, tuiler, wgs

U = 0.86  # km de rayon par racine de radiance
PLAFOND = 115  # seules deux communes de serres éclairées (Avoine, La Chapelle-des-Fougeretz) dépassent : leur trou chasserait ses voisins à 40 km
JEU = 0.35  # km, carton laissé entre deux trous
ETEINTE, RALLUMEE, SOMBRES = 0, 2, 5  # rangs de `pratiques` dans lumiere.json
CARTON = teinte("#F3EBDA", "#141A2B")
LUEUR = teinte(["#F0A30F", "#2F6BD8", "#DB2B39"], ["#FFC46B", "#76B0FF", "#FF5454"])  # allumée, éteinte, rallumée


def communes():
    codes = json.loads((TMP / "codes.json").read_text())
    com = np.load(TMP / "communes.npy")
    n = np.maximum(np.bincount(com.ravel(), minlength=len(codes)), 1)
    lig, col = np.indices(com.shape, dtype="f4")
    x = X0 + 0.25 * (np.bincount(com.ravel(), col.ravel(), len(codes)) / n + 0.5)
    y = Y1 - 0.25 * (np.bincount(com.ravel(), lig.ravel(), len(codes)) / n + 0.5)
    return {c: (x[i], y[i]) for i, c in enumerate(codes) if c}


def bruit(rs, h, w, s, sx=None):
    k = max(1, int(min(s, sx or s) / 2))
    a = gaussian_filter(rs.normal(size=(h // k + 4, w // k + 4)).astype("f4"), (s / k, (sx or s) / k))
    a /= a.std()
    return np.asarray(Image.fromarray(a).resize((w + 3 * k, h + 3 * k), Image.BICUBIC))[:h, :w]


def ecarter(p, r):
    q = p.copy()
    for _ in range(160):
        paires = cKDTree(q).query_pairs(14.6, output_type="ndarray")
        d = q[paires[:, 0]] - q[paires[:, 1]]
        l = np.hypot(*d.T) + 1e-6
        v = d / l[:, None] * (np.maximum(r[paires].sum(1) + JEU - l, 0) * 0.25)[:, None]
        for a in (0, 1):
            q[:, a] += np.bincount(paires[:, 0], v[:, a], len(q)) - np.bincount(paires[:, 1], v[:, a], len(q))
        q += (p - q) * 0.05
    return q


def flou(a, s):
    """Flou large, calculé en petit puis agrandi."""
    k = max(1, int(s / 2))
    b = np.asarray(Image.fromarray(a).resize((max(W // k, 1), max(H // k, 1)), Image.BOX))
    return np.asarray(Image.fromarray(gaussian_filter(b, s / k)).resize((W, H), Image.BICUBIC))


def main():
    rs = np.random.default_rng(4)
    ou = communes()
    v = {c: r for c, r in lire("lumiere.json")["v"].items() if c in ou and r[0] is not None}
    codes = list(v)
    p = np.array([ou[c] for c in codes], float)
    reste = np.array([v[c][0] for c in codes], float)
    # moyenne des deux premières années ; sans évolution publiée, la lumière d'aujourd'hui
    serie = lire("lumiere-communes.json")["v"]
    debut = [[x for x in serie[c][2][:2] if x is not None] if v[c][1] is not None else [] for c in codes]
    avant = np.array([sum(d) / len(d) if d else r for d, r in zip(debut, reste)])
    avant, reste = np.minimum(avant, PLAFOND), np.minimum(reste, PLAFOND)
    pratique = np.array([v[c][2] for c in codes])
    noire = pratique == SOMBRES
    R = U * np.sqrt(np.maximum(np.maximum(reste, avant), 0.02))
    cache = U * np.sqrt(np.maximum(avant - reste, 0))
    q = p.copy()
    q[~noire] = ecarter(p[~noire], R[~noire] * 0.86)
    e = np.hypot(*(q - p).T)
    print(len(codes), "communes, écart médian", round(float(np.median(e)), 2), "km, 99 % sous", round(float(np.quantile(e, 0.99)), 1), "max", round(float(e.max()), 1))
    if not SOMBRE:
        g, g2 = np.array(wgs()(*(p.T * 1e3))), np.array(wgs()(*(q.T * 1e3)))
        d = np.round((g2 - g) * 1e4).astype(int)
        ici = np.round(g * 1e3).astype(int)
        lignes = {c: [int(ici[0, k]), int(ici[1, k]), round(float(avant[k]) * 100), *([int(d[0, k]), int(d[1, k])] if e[k] > 0.25 else [])] for k, c in enumerate(codes)}
        (SORTIE / "carton.json").write_text(json.dumps({"km": U, "columns": ["lon_e3", "lat_e3", "avant_e2", "ecart_lon_e4", "ecart_lat_e4"], "v": lignes}, separators=(",", ":")))

    # trous, anneaux de lumière et piqûres d'épingle, au pixel près
    trou, pique = np.zeros((H, W), "f4"), np.zeros((H, W), "f4")
    lum = np.zeros((H, W, 3), "f4")
    couleurs = np.array([rgb(c) for c in LUEUR])
    for i in np.argsort(-R):
        x, y, r = (q[i, 0] - X0) * S, (Y1 - q[i, 1]) * S, max(R[i] * S, 0.55)
        if noire[i]:
            r = 0.4 * S
        a0, a1, b0, b1 = max(0, int(y - r - 2)), min(H, int(y + r + 3)), max(0, int(x - r - 2)), min(W, int(x + r + 3))
        if a1 <= a0 or b1 <= b0:
            continue
        Y, X = np.ogrid[a0:a1, b0:b1]
        d = np.hypot(X + 0.5 - x, Y + 0.5 - y)
        m = np.clip(r - d + 0.5, 0, 1).astype("f4")
        if noire[i]:
            pique[a0:a1, b0:b1] = np.maximum(pique[a0:a1, b0:b1], m)
            continue
        anneau = m * np.clip(d - cache[i] * S + 0.5, 0, 1) if cache[i] * S > 0.3 else m
        trou[a0:a1, b0:b1] = np.maximum(trou[a0:a1, b0:b1], m)
        c = couleurs[1 if pratique[i] == ETEINTE else 2 if pratique[i] == RALLUMEE else 0]
        t = lum[a0:a1, b0:b1]
        t[:] = t * (1 - m[..., None]) + c * anneau[..., None]
    allume = lum.max(-1) / couleurs.max(1).min()
    allume = np.clip(allume, 0, 1)

    # la feuille de carton : le pays, un peu débordant, sa tranche et son ombre
    pays = np.asarray(Image.open(TMP / "masque.png").convert("L").resize((W, H), Image.BILINEAR)) > 127
    pays |= trou > 0.5
    ds = (distance_transform_edt(pays) - distance_transform_edt(~pays)).astype("f4") / S + 5
    feuille = np.clip(ds * S + 0.5, 0, 1)
    grain = 0.5 * bruit(rs, H, W, 0.8) + 0.5 * bruit(rs, H, W, 3) + 0.7 * bruit(rs, H, W, 40)
    fibre = bruit(rs, H, W, 0.7, 5)
    base = rgb(CARTON) * (1 + (0.012 if not SOMBRE else 0.05) * grain[..., None] + 0.008 * fibre[..., None])
    n = 1
    pente = lambda a: np.roll(a, (n, n), (0, 1)) - np.roll(a, (-n, -n), (0, 1))  # > 0 : bord éclairé, au sud-est du trou

    def eclairer(im):
        rebord = np.clip(1 - ds / 1.6, 0, 1) * feuille
        im = im * (1 - 0.05 * rebord[..., None]) if not SOMBRE else im + 0.05 * rebord[..., None]
        t = pente(trou + 0.7 * pique)
        return im + np.clip(t, 0, 1)[..., None] * teinte(0.10, 0.10) - np.clip(-t, 0, 1)[..., None] * teinte(0.16, 0.02)

    if SOMBRE:
        im = eclairer(base * (1 - 0.55 * (trou * (1 - allume))[..., None] - 0.45 * pique[..., None]))
        halo = sum(np.stack([flou(lum[..., k], s) for k in range(3)], -1) * f for s, f in ((3 * S / 1.75, 0.34), (11 * S / 1.75, 0.38), (42 * S / 1.75, 0.5)))
        im = 1 - (1 - np.clip(im, 0, 1)) * (1 - np.clip(lum * 0.98, 0, 1)) * np.exp(-halo)
    else:
        # de jour : la lampe reste derrière, le cache est un disque de carton collé en retrait
        fond = eclairer(base * (1 - 0.10 * (trou * (1 - allume))[..., None] - 0.30 * pique[..., None]))
        vif = lum / np.maximum(allume, 1e-3)[..., None]
        im = fond * (1 - allume[..., None]) + vif * allume[..., None]
        halo = np.stack([flou(lum[..., k], 5) for k in range(3)], -1)
        poids = flou(allume, 5)[..., None]
        im = im * (1 - 0.30 * poids * (1 - allume[..., None])) + 0.30 * halo * (1 - allume[..., None])
    ombre = flou(np.roll(feuille, (round(2.6 * S), round(2 * S)), (0, 1)), 2.4 * S) * teinte(0.30, 0.55)
    fond = rgb(FOND)
    if SOMBRE:
        e = bord()
        a = np.clip(feuille + ombre * (1 - feuille), 0, 1) * e
        c = im * feuille[..., None] / np.maximum(feuille + ombre * (1 - feuille), 1e-3)[..., None]
        out = np.concatenate([np.clip(c, 0, 1), a[..., None]], -1)
    else:
        out = im * feuille[..., None] + fond * (1 - ombre[..., None]) * (1 - feuille[..., None])
        e = bord()[..., None]
        out = np.clip(out, 0, 1) * e + fond * (1 - e)
    tuiler((out * 255 + 0.5).astype("u1"), "carton", qualite=84)


main()
