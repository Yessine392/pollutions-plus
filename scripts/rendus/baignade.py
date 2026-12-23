"""Eaux de baignade : une perle par site, écartée de ses voisines juste assez pour rester visible.

`baignade.json` garde, pour le survol, le site et le contour de chaque perle."""
import json
import math

import numpy as np
from scipy.spatial import cKDTree

from base import SORTIE, X0, X1, Y0, Y1, ecarts, l93, lire, teinte, tuiler
from scene import boule, copies, finir, lin, matiere, rendre, scene, sol, soleil

QUALITE = {4: (teinte("#1E66B4", "#3E9BF0"), 2.7), 3: (teinte("#4FB9C4", "#54DCCB"), 2.7), 2: ("#F0B030", 3.2), 1: (teinte("#C81E3C", "#FF3F62"), 3.9), 0: ("#F4F1EA", 2.3)}
INCL = 12


def main():
    d = lire("baignade.json")["rows"]
    x, y = (np.array(t) / 1e3 for t in l93()([r[5] for r in d], [r[6] for r in d]))
    q = np.array([r[4] for r in d])
    k = (x > X0) & (x < X1) & (y > Y0) & (y < Y1)
    x, y, q, site = x[k], y[k], q[k], np.nonzero(k)[0]
    r = np.array([QUALITE[i][1] for i in q])
    P, P0 = np.stack([x, y], 1), np.stack([x, y], 1)
    alea = np.random.default_rng(3)
    P = P + alea.normal(0, 0.6, P.shape)  # sites confondus : une direction au hasard, pas une file
    for _ in range(260):
        pr = cKDTree(P).query_pairs(7.4, output_type="ndarray")
        a, b = pr[:, 0], pr[:, 1]
        dv = P[a] - P[b]
        dd = np.hypot(*dv.T) + 1e-6
        manque = np.maximum((r[a] + r[b]) * 0.93 - dd, 0)
        u = dv / dd[:, None] * (manque * 0.38)[:, None]
        np.add.at(P, a, u)
        np.add.at(P, b, -u)
        P += (P0 - P) * 0.012
    e = np.hypot(*(P - P0).T)
    print("déplacement km, médiane / 95 % / max", np.percentile(e, (50, 95, 100)).round(1))
    scene(24, ((0.88, 0.93, 1), 0.52))
    soleil(315, 38, 2.2, 5, (1, 0.96, 0.9))
    z = sol()(P[:, 0], P[:, 1])
    a = np.arange(8) * math.pi / 4
    yv = P[:, 1] + (z + r * 0.75) * math.tan(math.radians(INCL))  # centre de la perle tel qu'on la voit
    out = [[*d[site[i]][:5], ecarts(P[i, 0] + np.cos(a) * r[i] * 1.05, yv[i] + np.sin(a) * r[i] * 1.05)] for i in np.argsort(-yv)]
    SORTIE.mkdir(parents=True, exist_ok=True)
    (SORTIE / "baignade.json").write_text(json.dumps({"n": len(d), "colonnes": ["nom", "commune", "insee", "eau", "qualite", "contour"], "rows": out}, ensure_ascii=False, separators=(",", ":")))
    v, f = boule(28, 16)
    copies(v, f, P[:, 0], P[:, 1], z + r * 0.75, r, np.stack([lin(QUALITE[i][0]) for i in q]), matiere(attribut="Col", rugosite=0.16, brillant=0.6), True)
    tuiler(finir(rendre(INCL)), "baignade")


if __name__ == "__main__":
    main()
