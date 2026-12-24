"""Stations d'épuration : un bassin rond par station de 2 000 équivalents-habitants et plus.

Le rayon suit la racine cubique de la pollution reçue (à défaut, de la taille) : le volume est donc
proportionnel. L'eau dit l'avis annuel de l'État sur les rejets. Les bassins sont écartés de leurs voisins
juste assez pour rester visibles. `steu.json` garde, pour le survol, la station et le contour de chaque bassin."""
import json
import math

import numpy as np
from scipy.spatial import cKDTree

from base import SORTIE, X0, X1, Y0, Y1, ecarts, l93, lire, teinte, tuiler
from scene import copies, finir, lin, maillage, matiere, rendre, scene, sol, soleil

# conforme, non conforme cette année, non conforme deux années de suite, sans avis : comme STEU_ETATS (territoire.ts)
EAU = [teinte("#2391A8", "#2E94B4"), teinte("#D9962B", "#F5B23F"), teinte("#5E2713", "#F0503A"), teinte("#CFC8B8", "#7F8A9C")]
RAYON, RAYON_MIN, INCL = 0.165, 1.8, 12  # km par EH^(1/3), km, degrés


def etat(perf, avant):
    return 3 if perf is None else 0 if perf else 2 if avant == 0 else 1


def ecarter(P0, r, tours=500):
    """Pousse les bassins qui se touchent ; les gros bougent moins que les petits."""
    P, m = P0 + np.random.default_rng(1).normal(0, 0.05, P0.shape), r**2
    for _ in range(tours):
        a, b = cKDTree(P).query_pairs(2.3 * r.max(), output_type="ndarray").T
        dv = P[a] - P[b]
        dd = np.hypot(*dv.T) + 1e-6
        manque = (r[a] + r[b]) * 1.13 - dd
        k = manque > 0
        a, b, u = a[k], b[k], dv[k] / dd[k, None] * (manque[k] * 0.7)[:, None]
        w = (m[b] / (m[a] + m[b]))[:, None]
        np.add.at(P, a, u * w)
        np.add.at(P, b, -u * (1 - w))
        P += (P0 - P) * 0.004
    return P


def tour(profil, n=56):
    """Surface de révolution : liste de (rayon, hauteur)."""
    a, k = np.arange(n) * 2 * np.pi / n, np.arange(n)
    v = np.concatenate([np.c_[np.cos(a) * r, np.sin(a) * r, np.full(n, z)] for r, z in profil])
    j = np.roll(k, -1)
    return v, np.concatenate([np.stack([k + i * n, j + i * n, j + (i + 1) * n, k + (i + 1) * n], -1) for i in range(len(profil) - 1)])


def main():
    d = lire("steu.json")
    R = [dict(zip(d["columns"], r)) for r in d["rows"]]
    x, y = (np.array(t) / 1e3 for t in l93()([r["lon"] for r in R], [r["lat"] for r in R]))
    k = np.nonzero((x > X0) & (x < X1) & (y > Y0) & (y < Y1))[0]
    R, P0 = [R[i] for i in k], np.stack([x, y], 1)[k]
    r = np.maximum(RAYON * np.cbrt([s["charge"] or s["capacite"] for s in R]), RAYON_MIN)
    e = np.array([etat(s["perf"], s["perf_avant"]) for s in R])
    P = ecarter(P0, r)
    print(len(R), "bassins, déplacement km, médiane / 95 % / max", np.percentile(np.hypot(*(P - P0).T), (50, 95, 100)).round(1))
    scene(24, ((0.88, 0.93, 1), 0.52))
    soleil(315, 38, 2.3, 4, (1, 0.96, 0.9))
    alt = sol()
    a = np.arange(8) * math.pi / 4
    # posé sur le point le plus haut de son pourtour : le terrain ne perce jamais l'eau
    z = np.max([alt(P[:, 0] + np.cos(t) * r * 0.9, P[:, 1] + np.sin(t) * r * 0.9) for t in a] + [alt(P[:, 0], P[:, 1])], 0)
    n, un = len(R), np.ones((len(R), 3))
    blanc = matiere(lin(teinte("#FBF8F1", "#C9D1DE")), rugosite=0.75, brillant=0.15)
    v, f = tour([(1, -1.6), (1, 0.24), (0.88, 0.24), (0.88, 0)])
    copies(v, f, P[:, 0], P[:, 1], z, r, un, blanc)
    v, f = tour([(0.885, 0.07), (0.45, 0.07), (0.001, 0.07)])
    eau = np.c_[np.stack([lin(EAU[i]) for i in e]), np.ones(n)]
    copies(v, f, P[:, 0], P[:, 1], z, r, eau, matiere(attribut="Col", rugosite=0.13, brillant=0.5, lueur=teinte(0.2, 0.32)))
    # la passerelle tournante d'un bassin de décantation : son angle n'est pas une donnée
    q = np.array([(i, j, h) for h in (0.2, 0.29) for i, j in ((0, -0.045), (0.95, -0.045), (0.95, 0.045), (0, 0.045))])
    t = np.random.default_rng(5).uniform(0, 2 * np.pi, n)[:, None]
    q = np.stack([q[:, 0] * np.cos(t) - q[:, 1] * np.sin(t), q[:, 0] * np.sin(t) + q[:, 1] * np.cos(t), np.tile(q[:, 2], (n, 1))], -1)
    q = q * r[:, None, None] + np.c_[P, z][:, None]
    faces = np.array([(0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7), (4, 5, 6, 7)])
    maillage(q.reshape(-1, 3), (faces[None] + np.arange(n)[:, None, None] * 8).reshape(-1, 4), blanc)
    v, f = tour([(0.11, 0), (0.11, 0.32), (0.001, 0.32)], 20)
    copies(v, f, P[:, 0], P[:, 1], z, r, un, blanc)

    yv = P[:, 1] + (z + r * 0.24) * math.tan(math.radians(INCL))  # centre du bassin tel qu'on le voit
    rows = [[R[i]["code"], R[i]["nom"], R[i]["commune"], int(e[i]), R[i]["charge"], R[i]["capacite"], ecarts(P[i, 0] + np.cos(a) * r[i] * 1.05, yv[i] + np.sin(a) * r[i] * 1.05)] for i in np.argsort(-yv)]
    SORTIE.mkdir(parents=True, exist_ok=True)
    (SORTIE / "steu.json").write_text(json.dumps({"annee": d["annee"], "colonnes": ["code", "nom", "commune", "etat", "charge", "capacite", "contour"], "rows": rows}, ensure_ascii=False, separators=(",", ":")))
    tuiler(finir(rendre(INCL)), "steu")


if __name__ == "__main__":
    main()
