"""Accidents industriels liés aux sites Seveso : une bille par accident, empilées là où il a eu lieu.

Deux rendus des mêmes billes, `billes` (clair) et `billes-sombre` (foncé), et `billes.json` : la place de
chaque bille à l'écran, pour l'infobulle. Usage : billes.py [clair|fonce] (les deux par défaut)."""
import json
import math
import sys

import numpy as np

from base import DATA, NUIT, PAPIER, S, X0, X1, Y0, Y1, l93, lire, tuiler, wgs
from scene import boule, copies, finir, lin, matiere, rendre, scene, sol, soleil

INCLINAISON = 27
RAYON = np.array([2.35, 2.5, 2.9, 3.7, 5.4])  # km, selon la gravité (0 à 4 et plus)
PENTE = 1.55  # coût d'un km de hauteur en km de distance : plus il est grand, plus les tas s'étalent
TONS = {
    "clair": dict(
        nom="billes", fond=PAPIER, pays="#E8E4D9", hors="#E9E5DC", soleil=2.6, ciel=((0.86, 0.91, 1), 0.6),
        billes=["#F7CB2D", "#F0861F", "#D92B26", "#8C1234", "#17131A"], sites=("#17505E", "#7FB0B6"), lueur=0,
    ),
    "fonce": dict(
        nom="billes-sombre", fond=NUIT, pays="#26334F", hors="#0D1424", soleil=2.9, ciel=((0.55, 0.66, 1), 0.45),
        billes=["#E0A233", "#FB7A2C", "#F43F5E", "#E03AD0", "#FFF3DC"], sites=("#5FC7D6", "#2F6E7C"), lueur=0.06,
    ),
}


def metropole(lon, lat):
    return lon is not None and 41 < lat < 52 and -6 < lon < 10


def empiler(x, y, g, sol_z):
    """Pose chaque bille au plus bas près de son lieu ; les plus graves en dernier, donc sur le dessus."""
    alea = np.random.default_rng(4)
    ordre = np.lexsort((alea.random(len(g)), g))
    n = len(ordre)
    P, R = np.zeros((n, 3)), RAYON[g[ordre]]
    grave = g[ordre] >= 3
    for i, j in enumerate(ordre):
        r = R[i]
        d0 = np.hypot(P[:i, 0] - x[j], P[:i, 1] - y[j])
        for portee in (6, 14, 26, 42, 62, 90):
            a, s = alea.random(600) * 2 * np.pi, np.sqrt(alea.random(600)) * portee
            s[0] = 0
            cx, cy = x[j] + s * np.cos(a), y[j] + s * np.sin(a)
            z = sol_z(cx, cy) + r
            k = np.nonzero(d0 < portee + r + RAYON[-1] + 0.1)[0]
            if len(k):
                d2 = (cx[:, None] - P[k, 0]) ** 2 + (cy[:, None] - P[k, 1]) ** 2
                c2 = (r + R[k]) ** 2
                z = np.maximum(z, np.where(d2 < c2, P[k, 2] + np.sqrt(np.maximum(c2 - d2, 0)), -9).max(1))
            cout = s + PENTE * z
            if grave[i]:  # elles gardent leurs distances, sinon elles montent en tour
                h = np.nonzero(grave[:i] & (d0 < portee + 12))[0]
                if len(h):
                    cout += 1e4 * (np.hypot(cx[:, None] - P[h, 0], cy[:, None] - P[h, 1]) < (r + R[h]) * 1.15).any(1)
            b = cout.argmin()
            if s[b] < portee * 0.75 and cout[b] < 1e4:
                break
        P[i] = cx[b], cy[b], z[b]
    return ordre, P, R


def main(tons):
    T = l93()
    acc = [r for r in lire("accidents.json")["rows"] if metropole(r[2], r[3])]
    g = np.array([min(4, r[8] or 0) for r in acc])
    x, y = (np.array(t) / 1e3 for t in T([r[2] for r in acc], [r[3] for r in acc]))
    sites = [r for r in lire("seveso.json")["rows"] if metropole(r[4], r[5])]
    sx, sy = (np.array(t) / 1e3 for t in T([r[4] for r in sites], [r[5] for r in sites]))
    haut = np.array([r[3] == "haut" for r in sites])
    pile = None
    for nom in tons:
        t = TONS[nom]
        scene(40, t["ciel"])
        soleil(305, 36, t["soleil"], 4, (1, 0.955, 0.88))
        z = sol(pays=t["pays"], hors=t["hors"], force=0.6)
        if pile is None:
            pile = empiler(x, y, g, z)
            ordre, P, R = pile
            print(len(P), "billes, plus haute", P[:, 2].max().round(), "km, écart max", np.hypot(P[:, 0] - x[ordre], P[:, 1] - y[ordre]).max().round())
            # à l'écran, une bille se décale vers le nord de sa hauteur × tan(inclinaison)
            lo, la = wgs()(P[:, 0] * 1e3, (P[:, 1] + P[:, 2] * math.tan(math.radians(INCLINAISON))) * 1e3)
            devant = np.argsort(np.argsort(P[:, 2] * math.cos(math.radians(INCLINAISON)) - P[:, 1] * math.sin(math.radians(INCLINAISON))))
            rows = [[acc[j][0], round(float(a), 4), round(float(b), 4), round(float(r), 1), int(k)] for j, a, b, r, k in zip(ordre, lo, la, R, devant)]
            (DATA / "rendus/billes.json").write_text(json.dumps({"columns": ["aria", "lon", "lat", "rayon_km", "ordre"], "rows": rows}, separators=(",", ":")))
        ordre, P, R = pile
        v, f = boule(32, 18)
        for k, c in enumerate(t["billes"]):
            i = g[ordre] == k
            m = matiere(attribut="Col", rugosite=0.36 if k < 4 else 0.18, brillant=0.5)
            if t["lueur"]:
                b = m.node_tree.nodes["Principled BSDF"]
                b.inputs["Emission Color"].default_value = (*lin(c), 1)
                b.inputs["Emission Strength"].default_value = t["lueur"] * (1 + k * 0.5)
            copies(v, f, P[i, 0], P[i, 1], P[i, 2], R[i] * 0.99, np.repeat(lin(c)[None], i.sum(), 0), m, True)
        jeton = np.repeat(np.array([[2.7, 2.7, 0.7]]), len(sites), 0)
        copies(v, f, sx, sy, z(sx, sy) + 0.2, jeton, np.where(haut[:, None], lin(t["sites"][0]), lin(t["sites"][1])), matiere(attribut="Col", rugosite=0.5), True)
        tuiler(finir(rendre(INCLINAISON, 3 if S > 4 else 1), t["fond"]), t["nom"])


if __name__ == "__main__":
    main([a for a in sys.argv[1:] if a in TONS] or list(TONS))
