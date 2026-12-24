"""Décharges et incinérateurs : une butte en couches par décharge, une cheminée par incinérateur.

Butte : une terrasse par période de cinq ans, la plus ancienne en bas ; le volume de chaque couche est
proportionnel au méthane déclaré pendant la période. Cheminée : sa hauteur suit le CO2 déclaré la dernière
année. Les objets qui se touchent sont écartés juste assez pour rester visibles. `dechets.json` garde, pour
le survol, le site et la silhouette de chaque objet. Mêmes formes et couleurs que src/lib/dechets.ts."""
import json
import math

import numpy as np
from scipy.spatial import cKDTree

from base import SORTIE, X0, X1, Y0, Y1, ecarts, l93, lire, teinte, tuiler
from scene import finir, lin, maillage, matiere, rendre, scene, sol, soleil

COUCHES = [teinte("#35283A", "#7D5BA6"), teinte("#86394E", "#C64A78"), teinte("#DE6A45", "#F07C4C"), teinte("#F9C45C", "#FFD67E")]  # de la plus ancienne à la plus récente
CORPS, BANDE, FEU = teinte("#4A6A7C", "#9DB9CB"), teinte("#F4F1EA", "#3A4A63"), "#FF6A2B"
RAYON, RAYON_MIN = 5.7, 2.2  # km pour 1 000 tonnes de méthane, puis en racine cubique
HAUTEUR, FUT, HAUTEUR_MIN = 0.2, 3.1, 6.2  # km par millier de tonnes de CO2 ; rayon et hauteur minimale, km
PLAT = 0.48  # hauteur d'une butte d'une seule couche, en part de son rayon
INCL = 27


def ecarter(P0, r, tours=500):
    """Pousse les objets qui se touchent ; les gros bougent moins que les petits."""
    P, m = P0 + np.random.default_rng(1).normal(0, 0.05, P0.shape), r**2
    for _ in range(tours):
        a, b = cKDTree(P).query_pairs(2.2 * r.max(), output_type="ndarray").T
        dv = P[a] - P[b]
        dd = np.hypot(*dv.T) + 1e-6
        manque = (r[a] + r[b]) * 1.04 - dd
        k = manque > 0
        a, b, u = a[k], b[k], dv[k] / dd[k, None] * (manque[k] * 0.7)[:, None]
        w = (m[b] / (m[a] + m[b]))[:, None]
        np.add.at(P, a, u * w)
        np.add.at(P, b, -u * (1 - w))
        P += (P0 - P) * 0.004
    return P


def terrasses(c):
    """Couches d'une butte de rayon 1 : (rayon, bas, haut, période) ; rayon² × épaisseur suit la quantité."""
    total, z, out = sum(c), 0.0, []
    for i, q in enumerate(c):
        if q <= 0:
            continue
        r = (sum(c[i:]) / total) ** (1 / 3)
        h = PLAT * q / total / r**2
        out.append((r, z, z + h, i))
        z += h
    return out


def revolution(profil, contour):
    """Surface de révolution : liste de (rayon, hauteur), au contour donné (angles, facteur)."""
    a, f = contour
    n, k = len(a), np.arange(len(a))
    v = np.concatenate([np.c_[np.cos(a) * r * f, np.sin(a) * r * f, np.full(n, z)] for r, z in profil])
    j = np.roll(k, -1)
    return v, np.concatenate([np.stack([k + i * n, j + i * n, j + (i + 1) * n, k + (i + 1) * n], -1) for i in range(len(profil) - 1)])


def butte(c, graine, n=72):
    """Contour un peu irrégulier, comme un tas de terre : il ne porte aucune donnée."""
    a, g = np.arange(n) * 2 * np.pi / n, np.random.default_rng(graine)
    f = 1 + sum(q * np.cos(k * a + p) for k, q, p in zip((2, 3, 5), (0.035, 0.028, 0.014), g.uniform(0, 2 * np.pi, 3)))
    t, profil, couleurs = terrasses(c), [], []
    for i, (r, bas, haut, p) in enumerate(t):
        dedans = t[i + 1][0] if i + 1 < len(t) else 0.001
        e = min(0.03, (haut - bas) * 0.4, (r - dedans) * 0.4)
        profil += [(r, bas - (0.6 if i == 0 else 0)), (r - e * 0.6, haut - e), (r - e * 1.6, haut), (dedans, haut)]
        couleurs += [np.r_[lin(COUCHES[p]), 1]] * 4
    v, faces = revolution(profil, (a, f))
    return v, faces, np.repeat(np.array(couleurs), n, 0)


def cheminees(P, z, h, mat, feu):
    a = np.arange(40) * 2 * np.pi / 40
    rond, r = (a, np.ones(40)), FUT
    g = lambda t: (1 - 0.36 * t) * r  # le fût s'affine
    parties = {}
    for i, hi in enumerate(h):
        fut = lambda t: 0.6 + (hi - 0.6) * t
        for cle, profil, couleur, m in (
            ("pied", [(1.25 * r, -1.6), (1.25 * r, 0.5), (g(0), 0.6), (g(0.8), fut(0.8))], CORPS, mat),
            ("bande", [(g(0.8), fut(0.8)), (g(0.92), fut(0.92))], BANDE, mat),
            ("haut", [(g(0.92), fut(0.92)), (g(1), hi), (g(1) * 0.72, hi), (g(1) * 0.72, hi - 1.2 * r)], CORPS, mat),
            ("feu", [(g(1) * 0.73, hi - 0.35 * r), (0.001, hi - 0.35 * r)], FEU, feu),
        ):
            v, f = revolution(profil, rond)
            lot = parties.setdefault(cle, ([], [], couleur, m))
            lot[1].append(f + sum(len(x) for x in lot[0]))
            lot[0].append(v + [*P[i], z[i]])
    for v, f, couleur, m in parties.values():
        v = np.concatenate(v)
        maillage(v, np.concatenate(f), m, np.tile(np.r_[lin(couleur), 1], (len(v), 1)))


def main():
    d = lire("dechets.json")
    R = [dict(zip(d["columns"], r)) for r in d["rows"]]
    x, y = (np.array(t) / 1e3 for t in l93()([r["lon"] for r in R], [r["lat"] for r in R]))
    k = np.nonzero((x > X0) & (x < X1) & (y > Y0) & (y < Y1))[0]
    R, P0 = [R[i] for i in k], np.stack([x, y], 1)[k]
    four = np.array([r["sorte"] == "i" for r in R])
    couches = [[sum(r["ch4"][d["annees"].index(a)] or 0 for a in range(p[0], p[1] + 1)) for p in d["periodes"]] if r["ch4"] else [] for r in R]
    r = np.array([FUT * 1.25 if f else max(RAYON * (sum(c) / 1e3) ** (1 / 3), RAYON_MIN) for f, c in zip(four, couches)])
    P = ecarter(P0, r)
    print(sum(~four), "buttes,", sum(four), "cheminées, déplacement km, médiane / 95 % / max", np.percentile(np.hypot(*(P - P0).T), (50, 95, 100)).round(1))
    scene(24, ((0.88, 0.93, 1), 0.5))
    soleil(315, 38, 2.6, 3, (1, 0.95, 0.88))
    alt = sol()
    a = np.arange(12) * math.pi / 6
    # posé sur le point le plus haut de son pourtour : le terrain ne perce jamais une butte
    z = np.max([alt(P[:, 0] + np.cos(t) * r * q, P[:, 1] + np.sin(t) * r * q) for t in a for q in (0.5, 0.95)] + [alt(P[:, 0], P[:, 1])], 0)
    terre = matiere(attribut="Col", rugosite=0.95, brillant=0.05, lueur=teinte(0.0, 0.22))
    V, F, C, s = [], [], [], 0
    for i in np.nonzero(~four)[0]:
        v, f, c = butte(couches[i], int(i))
        V.append(v * r[i] + [*P[i], z[i]])
        F.append(f + s)
        C.append(c)
        s += len(v)
    maillage(np.concatenate(V), np.concatenate(F), terre, np.concatenate(C))
    h = np.array([max(HAUTEUR * r["co2"][-1] / 1e3, HAUTEUR_MIN) if f else 0 for r, f in zip(R, four)])
    cheminees(P[four], z[four], h[four], matiere(attribut="Col", rugosite=0.6, brillant=0.25, lueur=teinte(0.0, 0.15)), matiere(attribut="Col", rugosite=1, brillant=0, lueur=1.6))

    T, rows = math.tan(math.radians(INCL)), []
    for i in np.argsort(-P[:, 1]):  # du nord au sud : ceux du sud passent devant
        px, py = P[i, 0], P[i, 1] + z[i] * T
        sommet = (h[i] if four[i] else r[i] * terrasses(couches[i])[-1][2]) * T
        # le pied et le sommet, réunis : la silhouette telle qu'on la voit
        bas, haut = np.arange(5) * math.pi / 4 + math.pi, np.arange(5) * math.pi / 4
        large = r[i] * (0.7 if four[i] else terrasses(couches[i])[-1][0])
        cx, cy = np.r_[px + np.cos(bas) * r[i], px + np.cos(haut) * large], np.r_[py + np.sin(bas) * r[i], py + sommet + np.sin(haut) * large]
        rows.append([R[i]["id"], ecarts(cx, cy)])
    SORTIE.mkdir(parents=True, exist_ok=True)
    (SORTIE / "dechets.json").write_text(json.dumps({"annee": d["annee"], "colonnes": ["id", "contour"], "rows": rows}, ensure_ascii=False, separators=(",", ":")))
    tuiler(finir(rendre(INCL)), "dechets")


if __name__ == "__main__":
    main()
