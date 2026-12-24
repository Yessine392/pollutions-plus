"""France déformée du récit « Qui vit à côté des usines ? » : public/data/rendus/niveau-vie.json.

Chaque département prend une place proportionnelle à ses habitants (cartogramme par flot, Gastner, Seguy et
More, 2018). Une maison réunit MAISON habitants de communes voisines du même groupe : même cinquième de niveau
de vie, même air, même distance aux sites Seveso, même type de territoire. Les parts nationales se retrouvent
donc en comptant les maisons. Chacune a deux places, sur la vraie carte et sur la carte déformée, où elle peut
glisser de quelques rangs pour que rien ne se recouvre.

Entrées : public/data/niveau_vie.json, geo/departements.geojson, et la grille des communes (preparer.py communes).
"""
import json

import numpy as np
from pyproj import Transformer
from scipy.fft import dctn, idctn
from scipy.ndimage import gaussian_filter, map_coordinates
from scipy.optimize import linear_sum_assignment
from shapely import contains_xy
from shapely.geometry import Polygon
from shapely.ops import unary_union

from base import DATA, TMP, X0, X1, Y0, Y1

MAISON = 50_000
G = 4  # km, maille du calcul
MARGE = 110  # mailles vides autour du pays, pour que le bord ne le déforme pas
CORSE = np.array([-95.0, 60.0])  # rapprochée du continent, comme sur les cartes imprimées
SEUIL_NO2, SEUIL_KM = 10, 5
LAMBERT = Transformer.from_crs(4326, 2154, always_xy=True)
VILLES = {"Paris": (2.35, 48.857), "Lyon": (4.835, 45.76), "Marseille": (5.37, 43.3), "Lille": (3.06, 50.63), "Bordeaux": (-0.58, 44.84), "Toulouse": (1.44, 43.6), "Rennes": (-1.68, 48.11), "Nantes": (-1.55, 47.22), "Strasbourg": (7.75, 48.58), "Brest": (-4.49, 48.39), "Nice": (7.27, 43.7), "Ajaccio": (8.74, 41.92)}


def lambert(lon, lat):
    return np.c_[LAMBERT.transform(np.asarray(lon, float), np.asarray(lat, float))] / 1e3


def flot(rho, pts, pas=260):
    """Déplace des points (en mailles) jusqu'à ce que la densité soit la même partout."""
    h, w = rho.shape
    moyenne = rho.mean()
    k2 = (2 - 2 * np.cos(np.pi * np.arange(h) / h))[:, None] + (2 - 2 * np.cos(np.pi * np.arange(w) / w))[None]
    k2[0, 0] = 1
    jy, jx = np.gradient(idctn(-dctn(rho - moyenne, type=2, norm="ortho") / k2, type=2, norm="ortho"))

    def vitesse(p, t):
        q = [p[:, 1] - 0.5, p[:, 0] - 0.5]
        lu = lambda a: map_coordinates(a, q, order=1, mode="nearest")
        return np.c_[lu(jx), lu(jy)] / ((1 - t) * lu(rho) + t * moyenne)[:, None]

    ts = np.linspace(0, 1, pas + 1) ** 2
    for a, b in zip(ts[:-1], ts[1:]):
        pts = pts + (b - a) * vitesse(pts + (b - a) / 2 * vitesse(pts, a), (a + b) / 2)
    return pts


def densite(rows, col):
    """Habitants par maille : chaque commune étale les siens sur sa surface."""
    com = np.load(TMP / "communes.npy")
    ix = {c: i for i, c in enumerate(json.loads((TMP / "codes.json").read_text()))}
    entiere = lambda c: "75056" if c.startswith("751") else "69123" if c.startswith("6938") else "13055" if c.startswith("132") and c <= "13216" else c
    pop = np.zeros(len(ix))
    for r in rows:
        if (i := ix.get(entiere(r[col["insee"]]))) is not None:
            pop[i] += r[col["pop"]]
    cases = np.bincount(com.ravel(), minlength=len(ix))
    par_case = np.where(cases > 0, pop / np.maximum(cases, 1), 0)[com]
    par_case[com == 0] = 0
    b = round(G / ((X1 - X0) / com.shape[1]))
    h, w = com.shape[0] // b, com.shape[1] // b
    p = par_case.reshape(h, b, w, b).sum((1, 3))
    terre = (com > 0).reshape(h, b, w, b).mean((1, 3))
    moyenne = p.sum() / terre.sum()
    rho = gaussian_filter(p, 1.0) + moyenne * (1 - gaussian_filter(terre, 1.0))
    return np.pad(np.maximum(rho, 0.06 * moyenne), MARGE, constant_values=moyenne)


def departements():
    """Contours en km, avec un sommet tous les 2 km : la déformation les courbe."""
    out = []
    for f in json.loads((DATA / "geo" / "departements.geojson").read_text())["features"]:
        g = f["geometry"]
        for poly in g["coordinates"] if g["type"] == "MultiPolygon" else [g["coordinates"]]:
            a = np.array(poly[0])[:, :2]
            if a[:, 1].mean() < 41 or not -6 < a[:, 0].mean() < 10:
                continue
            q = lambert(a[:, 0], a[:, 1])
            fin = [q[:1]]
            for u, v in zip(q[:-1], q[1:]):
                n = max(1, int(np.hypot(*(v - u)) / 2))
                fin.append(u + (v - u) * np.arange(1, n + 1)[:, None] / n)
            out.append(np.concatenate(fin))
    return out


def alleger(p, tol):
    """Douglas-Peucker sur les deux contours à la fois (quatre coordonnées par sommet)."""
    garde = np.zeros(len(p), bool)
    garde[[0, -1]] = True
    pile = [(0, len(p) - 1)]
    while pile:
        a, b = pile.pop()
        if b - a < 2:
            continue
        d, m = p[b] - p[a], p[a + 1 : b] - p[a]
        t = np.clip(m @ d / max(d @ d, 1e-9), 0, 1)
        e = np.linalg.norm(m - t[:, None] * d, axis=1)
        i = int(e.argmax())
        if e[i] > tol:
            garde[a + 1 + i] = True
            pile += [(a, a + 1 + i), (a + 1 + i, b)]
    return p[garde]


def hilbert(p, n=10):
    """Rang le long d'une courbe qui remplit le plan : deux voisins sur la courbe le sont sur la carte."""
    x, y = (np.clip(p / 1300, 0, 0.999) * 2**n).astype(int).T
    d, s = np.zeros(len(p), int), 2 ** (n - 1)
    while s > 0:
        rx, ry = (x & s > 0).astype(int), (y & s > 0).astype(int)
        d += s * s * ((3 * rx) ^ ry)
        tourne, miroir = ry == 0, (ry == 0) & (rx == 1)
        x, y = np.where(miroir, 2**n - 1 - x, x), np.where(miroir, 2**n - 1 - y, y)
        x, y = np.where(tourne, y, x), np.where(tourne, x, y)
        s //= 2
    return d


def mediane(v, poids):
    k = np.argsort(v)
    c = np.cumsum(poids[k])
    return v[k][np.searchsorted(c, c[-1] / 2)]


def maisons(rows, col, bornes, vrai, plat):
    """[cinquième, air, usine, ville, nom, vraie place, place déformée] pour chaque groupe de MAISON habitants."""
    pop = np.array([r[col["pop"]] for r in rows], float)
    cle = np.array([[np.searchsorted(bornes, r[col["niveau"]]), (r[col["no2"]] or 0) > SEUIL_NO2, r[col["seveso"]] < SEUIL_KM, r[col["ville"]]] for r in rows], int)
    rang = hilbert(plat)
    out = []
    for groupe in np.unique(cle, axis=0):
        s = np.flatnonzero((cle == groupe).all(1))
        s = s[np.argsort(rang[s])]
        cumul = np.r_[0, np.cumsum(pop[s])]
        n = round(cumul[-1] / MAISON)
        for a, b in zip(np.linspace(0, cumul[-1], n + 1)[:-1], np.linspace(0, cumul[-1], n + 1)[1:]):
            i, j = np.searchsorted(cumul, a, "right") - 1, np.searchsorted(cumul, b, "left")
            part = np.minimum(cumul[i + 1 : j + 1], b) - np.maximum(cumul[i:j], a)
            m = s[i:j]
            # la commune la plus proche du milieu du groupe : une médiane seule peut tomber en mer
            lieu = [p[m[((p[m] - [mediane(p[m, k], part) for k in (0, 1)]) ** 2).sum(1).argmin()]] for p in (vrai, plat)]
            out.append((*map(int, groupe), rows[m[part.argmax()]][col["nom"]], *lieu))
    return out


def ranger(places, pays):
    """Une place par maison sur une trame serrée à l'intérieur du pays, au plus près de la sienne."""

    def trame(pas):
        x, y = np.meshgrid(np.arange(0, 1300, pas), np.arange(0, 1300, pas * 0.92))
        x = x + (np.arange(len(x)) % 2)[:, None] * pas / 2
        dedans = contains_xy(zone, x.ravel(), y.ravel())
        return np.c_[x.ravel()[dedans], y.ravel()[dedans]]

    zone = pays.buffer(-5)
    a, b = 5.0, 80.0
    for _ in range(40):
        m = (a + b) / 2
        a, b = (m, b) if len(trame(m)) >= len(places) else (a, m)
    t = trame(a)
    d = ((places[:, None] - t[None]) ** 2).sum(-1)
    i, j = linear_sum_assignment(d)
    print("pas", round(a, 1), "km ; glissement médian et maximal", np.sqrt(np.quantile(d[i, j], [0.5, 1])).round(1), "km")
    return t[j], a


def main():
    d = json.loads((DATA / "niveau_vie.json").read_text())
    col = {c: i for i, c in enumerate(d["columns"])}
    rows = d["rows"]
    contours = departements()
    coupes = np.cumsum([len(c) for c in contours])[:-1]
    vrai_c = np.concatenate(contours)
    vrai_m = lambert([r[col["lon"]] for r in rows], [r[col["lat"]] for r in rows])
    vrai_v = lambert(*zip(*VILLES.values()))
    tout = np.r_[vrai_c, vrai_m, vrai_v]
    ox, oy = X0 - MARGE * G, Y1 + MARGE * G
    en_mailles = np.c_[tout[:, 0] - ox, oy - tout[:, 1]] / G
    plat = flot(densite(rows, col), en_mailles) * G
    vrai = np.c_[tout[:, 0] - ox, oy - tout[:, 1]]  # y vers le bas dans les deux
    corse = (tout[:, 0] > 1150) & (tout[:, 1] < 6250)
    plat[corse] += np.array([CORSE[0], -CORSE[1]])
    # les deux cartes gardent la même surface : on les cale sur le milieu du continent
    n1, n2 = len(vrai_c), len(vrai_c) + len(vrai_m)
    centre = lambda p: (p[:n1][~corse[:n1]].min(0) + p[:n1][~corse[:n1]].max(0)) / 2
    vrai += centre(plat) - centre(vrai)
    origine = np.minimum(vrai[:n1].min(0), plat[:n1].min(0))
    vrai, plat = vrai - origine, plat - origine

    anneaux = [(a, b) for a, b in zip(np.split(vrai[:n1], coupes), np.split(plat[:n1], coupes)) if len(a) > 3]
    pays = unary_union([p for p in (Polygon(b).buffer(0) for _, b in anneaux) if p.area > 8]).buffer(1.6).buffer(-1.6)
    m = maisons(rows, col, d["bornes"], vrai[n1:n2], plat[n1:n2])
    places, pas = ranger(np.array([x[6] for x in m]), pays)
    ent = lambda p: [round(float(v), 1) for v in p]
    contour = []
    for a, b in anneaux:
        if Polygon(b).area < 25 and Polygon(a).area < 25:
            continue
        contour.append([ent(p) for p in alleger(np.c_[a, b], 1.0)])
    sortie = {
        "source": d["source"],
        "maison": MAISON,
        "pas": round(pas, 2),
        "taille": [float(np.ceil(v)) for v in np.maximum(vrai[:n1].max(0), plat[:n1].max(0))],
        "maisons": [[q, air, us, ville, nom, *ent(a), *ent(p)] for (q, air, us, ville, nom, a, _), p in zip(m, places)],
        "contours": contour,
        "villes": [[n, *ent(a), *ent(b)] for n, a, b in zip(VILLES, vrai[n2:], plat[n2:])],
    }
    f = DATA / "rendus" / "niveau-vie.json"
    f.write_text(json.dumps(sortie, ensure_ascii=False, separators=(",", ":")))
    print(len(m), "maisons,", sum(map(len, contour)), "sommets,", f.stat().st_size, "octets")


if __name__ == "__main__":
    main()
