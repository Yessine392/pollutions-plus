"""Anciens sites industriels : la France en tôle d'acier, attaquée par la rouille.

La part rouillée de la surface suit le nombre de sites au km² (COUVERTURE). Où tombe chaque tache est un dessin.
`python rouille.py` écrit la carte d'ensemble ; `python rouille.py motifs` les textures de près (`tole*.webp`), une par
classe de densité : src/lib/matieres.ts en couvre chaque commune, comme une plaque soudée à ses voisines."""
import json
import sys

import numpy as np
from PIL import Image
from scipy.ndimage import distance_transform_edt, gaussian_filter, map_coordinates

from base import FOND, H, S, SOMBRE, SORTIE, TMP, W, X0, Y1, bord, lire, rgb, teinte, tuiler

# sites au km² → part de la surface rouillée
SITES, COUVERTURE = [0.02, 0.1, 0.3, 1, 3, 10, 30], [0, 0.04, 0.13, 0.34, 0.64, 0.92, 1]
# couverture montrée par chaque motif de près ; les seuils de src/lib/matieres.ts sont ceux d'après
MOTIFS = [0, 0.04, 0.09, 0.16, 0.26, 0.38, 0.52, 0.68, 0.84, 1]
COTE = 384
ACIER = teinte("#B9C4CC", "#465369")
ROUILLES = [rgb(c) for c in teinte(["#DE9148", "#C4672D", "#9B4722", "#6B341F", "#43241B"], ["#F2A24E", "#DE7430", "#B84F22", "#83351C", "#4E2117"])]
rs = np.random.default_rng(5)
couverture = lambda v: np.interp(np.log10(np.maximum(v, 1e-3)), np.log10(SITES), COUVERTURE).astype("f4")


def bruit(h, w, s, sx=None, boucle=False):
    sx = sx or s
    if boucle:
        a = gaussian_filter(rs.normal(size=(h, w)).astype("f4"), (s, sx), mode="wrap")
        return a / a.std()
    k = max(1, int(min(s, sx) / 2))
    a = gaussian_filter(rs.normal(size=(h // k + 4, w // k + 4)).astype("f4"), (s / k, sx / k))
    a /= a.std()
    return np.asarray(Image.fromarray(a).resize((w + 3 * k, h + 3 * k), Image.BICUBIC))[:h, :w]


def matieres(h, w, u, boucle=False):
    """Bruits communs à toute la tôle : rang de chaque point (0 à 1 : ordre où il rouille), grain, brossage."""
    b = lambda s, sx=None: bruit(h, w, s * u, sx and sx * u, boucle)
    n = 0.55 * b(26) + 0.6 * b(10) + 0.5 * b(4) + 0.36 * b(1.6)
    tri = np.sort(n.ravel()[::7])
    rang = (np.searchsorted(tri, n) / len(tri)).astype("f4")
    return rang, 0.7 * b(1) + 0.7 * b(3), b(0.5, 34)


def tole(part, rang, grain, brosse, boucle=False):
    """Part rouillée voulue en chaque point → couleur éclairée."""
    e = part - rang  # > 0 : rouillé
    m = np.clip(e / 0.025 + 0.5, 0, 1)
    fond = np.clip(e / 0.75, 0, 1)
    acier = rgb(ACIER) * (1 + 0.045 * brosse[..., None] + 0.02 * grain[..., None])
    t = np.clip(fond * 1.15 + 0.09 * grain, 0, 1) * 4
    i = np.minimum(t.astype(int), 3)
    pal = np.array(ROUILLES)
    r = (pal[i] + (pal[i + 1] - pal[i]) * (t - i)[..., None]) * (1 + 0.13 * grain[..., None])
    aureole = np.clip(1 - np.abs(e + 0.012) / 0.05, 0, 1) * 0.45 * (e < 0.02) * (part > 0.005)
    acier = acier * (1 - aureole[..., None]) + pal[0] * aureole[..., None]
    c = acier * (1 - m[..., None]) + r * m[..., None]
    # la rouille boursoufle : lumière du nord-ouest
    z = m * (0.35 + 0.5 * fond + 0.22 * grain)
    if boucle:
        pente = np.roll(z, (-1, -1), (0, 1)) - np.roll(z, (1, 1), (0, 1))
    else:
        pente = np.zeros_like(z)
        pente[1:-1, 1:-1] = z[2:, 2:] - z[:-2, :-2]
    return np.clip(c * (1 + np.clip(pente * 0.55, -0.35, 0.45))[..., None], 0, 1)


def motifs():
    m = matieres(COTE, COTE, 1.5, boucle=True)
    planche = np.concatenate([tole(np.full((COTE, COTE), p, "f4"), *m, boucle=True) for p in MOTIFS], 1)
    f = SORTIE / f"tole{'-sombre' if SOMBRE else ''}.webp"
    Image.fromarray((planche * 255 + 0.5).astype("u1")).save(f, quality=80, method=6)
    print(f.name, f.stat().st_size // 1000, "ko")


def main():
    codes = json.loads((TMP / "codes.json").read_text())
    com = np.load(TMP / "communes.npy")
    v = lire("casias.json")["v"]
    dens = np.array([v[c][0] / max(v[c][2], 0.1) if c in v else 0 for c in codes], "f4")
    # densité à 2 km à la ronde : la rouille ne s'arrête pas aux limites communales
    s = 2.2 / 0.25
    d = gaussian_filter(dens[com], s) / np.maximum(gaussian_filter((com > 0).astype("f4"), s), 0.02)
    Y, X = np.meshgrid(((np.arange(H) + 0.5) / S) / 0.25 - 0.5, ((np.arange(W) + 0.5) / S) / 0.25 - 0.5, indexing="ij")
    part = couverture(map_coordinates(d, [Y, X], order=1, mode="nearest"))
    del X, Y, d
    im = tole(part, *matieres(H, W, S / 1.75))
    pays = np.asarray(Image.open(TMP / "masque.png").convert("L").resize((W, H), Image.BILINEAR)) > 127
    print("part rouillée du pays :", round(float(part[pays].mean()) * 100), "%")
    ds = (distance_transform_edt(pays) - distance_transform_edt(~pays)).astype("f4") / S + 1.2
    feuille = np.clip(ds * S + 0.5, 0, 1)
    # chant de la tôle : clair au nord-ouest, sombre au sud-est
    b = gaussian_filter(feuille, 0.5 * S)
    n = max(1, round(0.35 * S))
    chant = (np.roll(b, (-n, -n), (0, 1)) - np.roll(b, (n, n), (0, 1))) * feuille
    im = np.clip(im * (1 + np.clip(chant * 0.9, -0.55, 0.5))[..., None], 0, 1)
    r = lambda km, flou: gaussian_filter(np.roll(feuille, (round(km * S), round(km * 0.85 * S)), (0, 1)), flou * S)
    ombre = r(5, 3.2) * teinte(0.30, 0.5) + r(1.8, 0.9) * teinte(0.22, 0.35)
    fond, e = rgb(FOND), bord()
    if SOMBRE:
        a = np.clip(feuille + ombre * (1 - feuille), 0, 1)
        out = np.concatenate([im * (feuille / np.maximum(a, 1e-3))[..., None], (a * e)[..., None]], -1)
    else:
        out = im * feuille[..., None] + fond * ((1 - ombre) * (1 - feuille))[..., None]
        out = np.clip(out, 0, 1) * e[..., None] + fond * (1 - e[..., None])
    tuiler((out * 255 + 0.5).astype("u1"), "rouille", qualite=82)


motifs() if "motifs" in sys.argv else main()
