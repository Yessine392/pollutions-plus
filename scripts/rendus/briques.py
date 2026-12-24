"""Sites du plastique : une brique par installation, empilée dans sa case de 8 km sur une plaque à tenons.

Couleur : l'activité. Une brique de plus, noire (ivoire en foncé), au sommet : un accident rattaché au site.
Volumes vus de biais (26°), le pied à sa place. Mêmes couleurs et même grille que src/lib/briques.ts."""
import json
import math

import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter, map_coordinates
from scipy.spatial import cKDTree

from base import SOMBRE, SORTIE, TMP, X0, X1, Y0, Y1, ecarts, l93, lire, teinte, tuiler
from scene import copies, finir, lin, maillage, matiere, rendre, scene, soleil

P = 8.0  # km, une case
H = 0.42  # hauteur d'une brique, en cases
ANGLE = 26
ORDRE = ["dechets", "stockage", "transformation", "production"]  # du bas de la pile vers le haut
COULEURS = teinte(["#22A04B", "#1769C8", "#FFC400", "#E2231A"], ["#2FB45C", "#2F86EE", "#FFC933", "#F5402F"])
ACCIDENT = teinte("#23211F", "#FFF3DC")
PLAQUE, MER = teinte("#EFE9DA", "#3A4763"), teinte("#E9E5DC", "#1B2336")


def terre(x, y):
    m = gaussian_filter(np.asarray(Image.open(TMP / "masque.png").convert("L")).astype("f4") / 255, 2)
    p = (X1 - X0) / m.shape[1]
    return map_coordinates(m, [(Y1 - y) / p - 0.5, (x - X0) / p - 0.5], order=1, mode="nearest") > 0.5


def tour(profil, n=20):
    t = np.arange(n) * 2 * np.pi / n
    v = np.concatenate([np.c_[np.cos(t) * r, np.sin(t) * r, np.full(n, z)] for r, z in profil])
    k = np.arange(n)
    return v, np.concatenate([np.stack([k + j * n, np.roll(k, -1) + j * n, np.roll(k, -1) + (j + 1) * n, k + (j + 1) * n], -1) for j in range(len(profil) - 1)])


def bloc(h, b=0.035, l=0.488):
    """Une brique aux arêtes adoucies, de côté 1."""
    v = [(sx * r, sy * r, z) for r, z in [(l, 0), (l, h - b), (l - b * 0.3, h - b * 0.3), (l - b, h)] for sx, sy in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    f = [(4 * j + k, 4 * j + (k + 1) % 4, 4 * j + 4 + (k + 1) % 4, 4 * j + 4 + k) for j in range(3) for k in range(4)]
    return np.array(v, "f4"), np.array([*f, (12, 13, 14, 15)])


TENON = tour([(0.31, 0), (0.31, 0.17), (0.295, 0.195), (0.27, 0.2), (1e-3, 0.2)])


def main():
    d = lire("plastique.json")
    i = {c: k for k, c in enumerate(d["columns"])}
    rows = [r for r in d["rows"] if r[i["lat"]] > 41 and -6 < r[i["lon"]] < 10]
    x, y = (np.array(v) / 1e3 for v in l93()([r[i["lon"]] for r in rows], [r[i["lat"]] for r in rows]))
    # les cases tombent juste sur la grille de src/lib/briques.ts : multiples de P en Lambert 93
    gi, gj = np.meshgrid(np.arange(math.floor(X0 / P), math.ceil(X1 / P)), np.arange(math.floor(Y0 / P), math.ceil(Y1 / P)))
    ici = np.floor(np.c_[x, y] / P).astype(int)
    gx, gy = (gi + 0.5) * P, (gj + 0.5) * P
    pays = terre(gx.ravel(), gy.ravel()).reshape(gx.shape)
    pays[ici[:, 1] - gj[0, 0], ici[:, 0] - gi[0, 0]] = True  # une case de côte qui porte un site a son morceau de plaque
    G = np.c_[gx[pays], gy[pays]]
    b = cKDTree(G).query((ici + 0.5) * P)[1]

    scene(40, (((0.93, 0.96, 1), 0.6) if not SOMBRE else ((0.55, 0.68, 1), 0.34)))
    mat = matiere(attribut="Col", rugosite=0.24, brillant=0.5)
    n = len(G)
    libre = np.ones(n, bool)
    libre[b] = False
    plein = np.ones(n) * P
    copies(*bloc(0.5, 0.01, 0.5), G[:, 0], G[:, 1], np.zeros(n) - 0.5 * P, plein, np.tile(lin(PLAQUE), (n, 1)), mat)
    copies(*TENON, *G[libre].T, np.zeros(libre.sum()), plein[libre], np.tile(lin(PLAQUE), (libre.sum(), 1)), mat)

    teintes = [lin(c) for c in COULEURS] + [lin(ACCIDENT)]
    X, Y, Z, C, S, lignes = [], [], [], [], [], []
    for g in np.unique(b):
        m = [rows[k] for k in np.flatnonzero(b == g)]
        cats = sorted(ORDRE.index(r[i["cat"]]) for r in m)
        accidents = sum(r[i["accidents"]] for r in m)
        pile = cats + [4] * accidents
        for k, c in enumerate(pile):
            X.append(G[g, 0]), Y.append(G[g, 1]), Z.append(k * H * P), C.append(teintes[c]), S.append(k == len(pile) - 1)
        # contour à l'écran : la case, prolongée vers le nord de la hauteur de la pile
        haut = len(pile) * H * P * math.tan(math.radians(ANGLE))
        a, o = G[g]
        px, py = np.array([-1, 1, 1, -1, -1]) * P / 2 + a, np.array([-P / 2, -P / 2, P / 2 + haut, P / 2 + haut, -P / 2]) + o
        communes = {}
        for r in m:
            communes[r[i["insee"]], r[i["commune"]]] = communes.get((r[i["insee"]], r[i["commune"]]), 0) + 1
        code, nom = max(communes, key=lambda c: (communes[c], c[0]))
        lignes.append([[cats.count(k) for k in range(4)], accidents, nom, code, ecarts(px, py)])
    X, Y, Z, C, S = map(np.array, (X, Y, Z, C, S))
    u = np.ones(len(X)) * P
    copies(*bloc(H), X, Y, Z, u, C, mat)
    copies(*TENON, X[S], Y[S], Z[S] + H * P, u[S], C[S], mat)
    e = 3000
    maillage([(-e, 3000, -0.5 * P), (e, 3000, -0.5 * P), (e, 10000, -0.5 * P), (-e, 10000, -0.5 * P)], [(0, 1, 2, 3)], matiere(tuple(lin(MER)), rugosite=1, brillant=0))
    soleil(315, 44, teinte(2.5, 1.7), 3, teinte((1, 0.96, 0.9), (0.85, 0.9, 1)))
    im = rendre(ANGLE)
    tuiler(finir(im), "briques", qualite=84)
    if not SOMBRE:
        (SORTIE / "briques.json").write_text(json.dumps({"case_km": P, "ordre": ORDRE, "rows": lignes}, ensure_ascii=False, separators=(",", ":")))
    print(len(rows), "sites,", len(lignes), "piles, la plus haute", max(sum(l[0]) + l[1] for l in lignes))


main()
