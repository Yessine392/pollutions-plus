"""Radioactivité mesurée : une gerbe de traces par balise Téléray, comme dans une chambre à brouillard.

Une trace vaut un nanosievert par heure (médiane de la semaine). Les traits bleus tombent du ciel : part estimée
des rayons cosmiques (colonne `ciel` de radio.json). Les traces chaudes jaillissent du sol : tout le reste. Leur
longueur et leur couleur suivent leur nombre ; leur direction n'est pas une donnée. Les balises qui ne se
comparent pas aux autres sont des perles grises. Les gerbes sont écartées de leurs voisines pour se lire.
`radio.json` garde, pour le survol, le code et le contour de chaque balise."""
import json
import math

import numpy as np
from scipy.spatial import cKDTree

from base import SORTIE, X0, X1, Y0, Y1, ecarts, l93, lire, teinte, tuiler
from scene import boule, copies, finir, lin, maillage, matiere, rendre, scene, sol, soleil

# part venue du sol, en nSv/h → couleur : comme RADIO_RAMPE (src/lib/territoire.ts)
SEUILS = [0, 20, 40, 60, 80, 110]
CLAIR = ["#E9B94A", "#E99A36", "#DE6A2C", "#C73A32", "#971D45", "#560F46"]
SOMBRE = ["#FFDF8A", "#FFC24F", "#FF8E3C", "#FF5A45", "#FF3B78", "#F23BC0"]
CIEL, GRIS = teinte("#2C79A8", "#6FC3FF"), teinte("#8D8778", "#7F8A9C")
INCL, ECART, PAS = 27, 15, 9  # degrés, km entre deux gerbes, points par trace


def rampe(v):
    c = np.array([lin(h) for h in teinte(CLAIR, SOMBRE)])
    return np.stack([np.interp(v, SEUILS, c[:, k]) for k in range(3)], -1)


def ecarter(P0, tours=400):
    P = P0 + np.random.default_rng(1).normal(0, 0.01, P0.shape)
    for _ in range(tours):
        a, b = cKDTree(P).query_pairs(ECART, output_type="ndarray").T
        if not len(a):
            break
        d = P[a] - P[b]
        n = np.hypot(*d.T) + 1e-6
        u = d / n[:, None] * ((ECART - n) * 0.3)[:, None]
        np.add.at(P, a, u)
        np.add.at(P, b, -u)
        P += (P0 - P) * 0.02
    return P


def tubes(P, rayons, couleurs, lueur):
    """P : traces × points × 3. Des tubes à quatre pans, un seul maillage."""
    n, s, _ = P.shape
    T = np.gradient(P, axis=1)
    U = np.cross(T, [0.13, 0.21, 0.97])
    V = np.cross(T, U)
    U, V = (v / (np.linalg.norm(v, axis=2, keepdims=True) + 1e-9) for v in (U, V))
    a = (np.arange(4) * np.pi / 2)[None, None, :, None]
    q = P[:, :, None] + rayons[None, :, None, None] * (np.cos(a) * U[:, :, None] + np.sin(a) * V[:, :, None])
    i = np.arange(n * s * 4).reshape(n, s, 4)
    j = np.roll(i, -1, 2)
    f = np.stack([i[:, :-1], j[:, :-1], j[:, 1:], i[:, 1:]], -1).reshape(-1, 4)
    c = np.c_[couleurs, np.ones(n)]
    maillage(q.reshape(-1, 3), f, matiere(attribut="Col", rugosite=0.6, brillant=0.2, lueur=lueur), np.repeat(c, s * 4, 0), lisse=True)


def main():
    d = lire("radio.json")
    R = [dict(zip(d["columns"], r)) for r in d["rows"]]
    x, y = (np.array(t) / 1e3 for t in l93()([r["lon"] for r in R], [r["lat"] for r in R]))
    k = np.nonzero((x > X0) & (x < X1) & (y > Y0) & (y < Y1))[0]
    R, P0 = [R[i] for i in k], np.stack([x, y], 1)[k]
    P = ecarter(P0)
    print(len(R), "balises, déplacement km, médiane / 95 % / max", np.percentile(np.hypot(*(P - P0).T), (50, 95, 100)).round(1))
    comp = np.array([r["ciel"] is not None for r in R])
    ciel = np.array([r["ciel"] or 0 for r in R])
    terre = np.array([r["med"] - r["ciel"] if c else 0 for r, c in zip(R, comp)])
    scene(24, ((0.88, 0.93, 1), 0.52))
    soleil(315, 40, 2.3, 3, (1, 0.96, 0.9))
    alt = sol(force=0.5)
    B = np.c_[P, alt(P[:, 0], P[:, 1])]
    rng = np.random.default_rng(3)
    u = np.linspace(0, 1, PAS)

    # du sol : elles jaillissent et se courbent
    i = np.repeat(np.arange(len(R)), np.round(terre).astype(int))
    n, s = len(i), terre[i]
    az = rng.uniform(0, 2 * np.pi, n)[:, None] + rng.normal(0, 0.55, n)[:, None] * u
    el = np.radians(rng.uniform(6, 72, n))[:, None]
    pas = ((8 + 0.2 * s) * rng.uniform(0.62, 1.08, n) / (PAS - 1))[:, None]
    D = np.stack([np.cos(az) * np.cos(el), np.sin(az) * np.cos(el), np.sin(el) - 0.35 * u], -1) * pas[..., None]
    D[:, 0] = 0
    ep = 0.3 * (0.55 + 0.45 * np.sin(np.pi * np.clip(u * 0.9 + 0.05, 0, 1))) * np.where(u > 0.93, 0.35, 1)
    tubes(np.cumsum(D, 1) + B[i][:, None], ep, rampe(s), teinte(0.35, 0.75))

    # du ciel : elles tombent droit
    i = np.repeat(np.arange(len(R)), np.round(ciel).astype(int))
    n = len(i)
    r, a = 4.2 * np.sqrt(rng.uniform(0, 1, n)), rng.uniform(0, 2 * np.pi, n)
    bas = 2 + rng.uniform(0, 14, n)
    z = bas[:, None] + ((11 + 0.16 * ciel[i]) * rng.uniform(0.7, 1.1, n))[:, None] * u
    pente = rng.normal(0, 0.07, (2, n, 1))
    Q = np.stack([(r * np.cos(a))[:, None] + pente[0] * z, (r * np.sin(a))[:, None] + pente[1] * z, z], -1)
    tubes(Q + B[i][:, None], 0.25 * (1 - 0.75 * u), np.tile(lin(CIEL), (n, 1)), teinte(0.3, 0.55))

    v, f = boule(18, 12)
    rayon = np.where(comp, 1.05, 2.1)
    copies(v, f, *B[:, :2].T, B[:, 2] + rayon * 0.4, rayon, np.where(comp[:, None], lin(teinte("#1B2A33", "#FFFFFF")), lin(GRIS)), matiere(attribut="Col", rugosite=0.4), True)

    # contour visible au survol : le cœur de la gerbe, tel qu'on le voit
    a = np.arange(8) * math.pi / 4
    rc = np.where(comp, 7.2, 3.6)
    yv = B[:, 1] + (B[:, 2] + np.where(comp, 5, 1)) * math.tan(math.radians(INCL))
    rows = [[R[i]["code"], ecarts(B[i, 0] + np.cos(a) * rc[i], yv[i] + np.sin(a) * rc[i])] for i in np.argsort(-yv)]
    SORTIE.mkdir(parents=True, exist_ok=True)
    (SORTIE / "radio.json").write_text(json.dumps({"colonnes": ["code", "contour"], "rows": rows}, separators=(",", ":")))
    tuiler(finir(rendre(INCL)), "radio")


if __name__ == "__main__":
    main()
