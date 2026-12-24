"""Les puits : la France percée d'un puits par maille de 17,5 km, rempli à la hauteur de ce qu'on mesure dans la nappe.

    python puits.py [no3 ades pfas] [papier sombre]

Plein à ras bord : la médiane des points atteint le repère (50 mg/L, 0,1 µg/L). Au-delà, il déborde. Écrit aussi
puits-<polluant>.json (place et valeur de chaque puits, pour l'infobulle). De près, le site dessine chaque puits en
direct (vuePuits, src/lib/volumesPres.ts), à la même inclinaison."""
import json
import sys
from collections import Counter

import numpy as np
from scipy.spatial import cKDTree

from base import SORTIE, l93, lire, tuiler, wgs
from nappes import POLLUANTS, R, terrain
from scene import copies, detourer, lin, matiere, plaque, rendre, scene, soleil

INCLINAISON = 24
MAILLE = 17.5  # km
RAYON = 5.7  # km, bord intérieur
MARGELLE = RAYON * 1.22
FOND = 14.6  # km de la scène : profondeur d'un puits vide
E = RAYON / 3.7
THEMES = {
    "papier": dict(sol="#E3DBCB", tranche="#CDBFA6", pierre="#FBF9F3", ciel=((0.88, 0.93, 1), 0.5), soleil=(2.45, (1, 0.95, 0.88)), lueur=0.38, suffixe=""),
    "sombre": dict(sol="#33405A", tranche="#1B2336", pierre="#8FA0BD", ciel=((0.5, 0.62, 1), 0.42), soleil=(2.4, (0.85, 0.9, 1)), lueur=0.75, suffixe="-sombre"),
}
# mêmes couleurs que NAPPES_EAU dans src/lib/papier.ts : une eau pâle, puis du soufre au rouge et au prune
EAU = {
    "papier": ["#CFEAE6", "#DDEFC4", "#E9EA84", "#E6D43E", "#E5AE2C", "#DE8128", "#C75127", "#A62B33", "#7A1740", "#45103A"],
    "sombre": ["#5E6F6C", "#87946F", "#B9BE62", "#DDC93C", "#EDAF34", "#F28A2E", "#F2632E", "#EE3F44", "#D92E6E", "#FF6FB5"],
}


def points(cle):
    d = lire("nappes.json")
    c = [d["columns"].index(k) for k in ("lon", "lat", f"{cle}_moy", f"{cle}_max", "nom", "code")]
    p = [[r[k] for k in c] for r in d["rows"] if r[c[2]] is not None and r[c[0]] is not None and -6 < r[c[0]] < 10 and r[c[1]] > 41]
    x, y = l93()([r[0] for r in p], [r[1] for r in p])
    return np.array(x) / 1e3, np.array(y) / 1e3, np.array([r[2] for r in p]), np.array([r[3] for r in p]), [r[4].split(" · ")[0] for r in p], [r[5] for r in p]


def ecarter(x, y, dmin, tours=400):
    """Écarte les puits trop proches, au plus près de leur place."""
    p = np.c_[x, y].astype(float)
    o = p.copy()
    p += np.random.default_rng(1).normal(0, 0.01, p.shape)
    for _ in range(tours):
        q = cKDTree(p).query_pairs(dmin, output_type="ndarray")
        if not len(q):
            break
        d = p[q[:, 0]] - p[q[:, 1]]
        l = np.hypot(*d.T) + 1e-6
        m = d / l[:, None] * ((dmin - l) * 0.3)[:, None]
        for c in (0, 1):
            p[:, c] += np.bincount(q[:, 0], m[:, c], len(p)) - np.bincount(q[:, 1], m[:, c], len(p))
        p += (o - p) * 0.03
    return p[:, 0], p[:, 1]


def regrouper(cle):
    x, y, moy, mx, noms, codes = points(cle)
    h = MAILLE * 0.866
    j = np.round(y / h)
    q = np.c_[np.round((x - np.where(j % 2, MAILLE / 2, 0)) / MAILLE), j].astype(int)
    _, inv = np.unique(q, axis=0, return_inverse=True)
    inv = inv.ravel()
    n = np.bincount(inv)
    px, py = ecarter(np.bincount(inv, x) / n, np.bincount(inv, y) / n, RAYON * 2.56)
    ordre = np.argsort(inv, kind="stable")
    membres = np.split(ordre, np.cumsum(n)[:-1])
    # la fiche d'un puits est celle de son point médian
    milieu = [codes[m[np.argsort(moy[m], kind="stable")[(len(m) - 1) // 2]]] for m in membres]
    return px, py, np.array([np.median(moy[m]) for m in membres]), n, membres, mx, noms, milieu


def tour(prof, n=48):
    """Surface de révolution d'un profil (rayon, hauteur)."""
    a = np.arange(n) * 2 * np.pi / n
    c = np.c_[np.cos(a), np.sin(a)]
    k = np.arange(n)
    v = np.concatenate([np.c_[c * r, np.full(n, z)] for r, z in prof])
    return v, np.concatenate([np.stack([k + i * n, np.roll(k, -1) + i * n, np.roll(k, -1) + (i + 1) * n, k + (i + 1) * n], -1) for i in range(len(prof) - 1)])


def dessiner(sol, polluant, theme):
    XX, YY, M, relief = sol
    cle, repere, seuils = POLLUANTS[polluant]
    t = THEMES[theme]
    px, py, val, n, membres, mx, noms, milieu = regrouper(cle)
    ZR = 1.5 * E + relief * 0.8
    iy, ix = ((YY[0, 0] - py) / R).round().astype(int), ((px - XX[0, 0]) / R).round().astype(int)
    bz = ZR[iy.clip(0, len(ZR) - 1), ix.clip(0, ZR.shape[1] - 1)]
    # le sol s'aplanit autour de chaque puits et s'enfonce dessous ; la margelle cache le bord
    d, i = cKDTree(np.c_[px, py]).query(np.c_[XX.ravel(), YY.ravel()], distance_upper_bound=MARGELLE * 2)
    d, i = d.reshape(ZR.shape), i.reshape(ZR.shape).clip(0, len(px) - 1)
    pres = np.clip((MARGELLE * 1.5 - d) / (MARGELLE * 0.4), 0, 1)
    Z = ZR * (1 - pres) + bz[i] * pres
    Z = np.where(d < RAYON + 0.45 * (MARGELLE - RAYON), bz[i] - FOND - E, Z)

    scene(24, t["ciel"])
    soleil(315, 42, t["soleil"][0], 3, t["soleil"][1])
    C = np.broadcast_to(lin(t["sol"]), (*Z.shape, 3))
    plaque(XX, YY, Z, C, matiere(attribut="Col", rugosite=1, brillant=0), (M > 0.42) | (d < MARGELLE * 1.02), -9 * E, tuple(lin(t["tranche"])))
    ep = MARGELLE - RAYON
    un = np.ones(len(px))
    v, f = tour([(MARGELLE, -1.5 * E), (MARGELLE, 0.75 * E), (MARGELLE - 0.18 * ep, E), (RAYON + 0.18 * ep, E), (RAYON, 0.75 * E), (RAYON, -FOND)])
    copies(v, f, px, py, bz, un, np.ones((len(px), 3)), matiere(tuple(lin(t["pierre"])), rugosite=0.75, brillant=0.15))
    eau = matiere(attribut="Col", rugosite=0.12, brillant=0.5, lueur=t["lueur"])
    col = np.c_[np.array([lin(c) for c in EAU[theme]])[np.searchsorted(seuils, val, side="right")], un]
    part = val / repere
    plein = part >= 1
    v, f = tour([(RAYON * 0.999, 0), (RAYON * 0.5, 0), (1e-3, 0)])
    z = bz - FOND + 0.6 * E + np.minimum(part, 1) * (FOND + 0.1 * E)
    for o, (v, f), h in ((~plein, (v, f), z), (plein, tour([(MARGELLE, -1.2 * E), (MARGELLE * 1.05, -0.1 * E), (MARGELLE, 0.9 * E), (MARGELLE * 0.8, 1.55 * E), (MARGELLE * 0.5, 2.1 * E), (MARGELLE * 0.2, 2.35 * E), (1e-3, 2.4 * E)]), bz)):
        if o.any():
            copies(v, f, px[o], py[o], h[o], un[o], col[o], eau, lisse=True)

    lon, lat = wgs()(px * 1e3, py * 1e3)
    rows = [[Counter(noms[k] for k in m).most_common(1)[0][0], round(float(a), 4), round(float(b), 4), round(float(w), 4), len(m), int((mx[m] > repere).sum()), c] for a, b, w, m, c in zip(lon, lat, val, membres, milieu)]
    SORTIE.mkdir(exist_ok=True)
    (SORTIE / f"puits-{polluant}.json").write_text(json.dumps({"rayon_km": round(MARGELLE, 2), "maille_km": MAILLE, "columns": ["nom", "lon", "lat", "mediane", "n", "au_dessus", "code"], "rows": rows}, ensure_ascii=False, separators=(",", ":")))
    print(f"{polluant} {theme} : {len(px)} puits, {int(plein.sum())} pleins", flush=True)


def main():
    args = sys.argv[1:]
    sol = terrain()
    for p in [a for a in args if a in POLLUANTS] or POLLUANTS:
        for th in [a for a in args if a in THEMES] or THEMES:
            dessiner(sol, p, th)
            tuiler(detourer(rendre(INCLINAISON, transparent=True)), f"puits-{p}{THEMES[th]['suffixe']}")


if __name__ == "__main__":
    main()
