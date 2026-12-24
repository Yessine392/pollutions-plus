"""Dix objets de la laisse de mer, un par famille de déchets, modélisés par points et faces.

Chaque objet tient dans un disque de diamètre 1, posé sur z = 0. `poses(k)` en donne `POSES` tirages (variante,
angle, léger roulis) : les mêmes servent à la carte (plages.py) et aux images que le site affiche de près."""
import math

import numpy as np

from scene import boule, lin

TOUR = 2 * math.pi
# ordre des colonnes de la planche : le même que OBJETS dans src/lib/plages.ts
FAMILLES = ["peche", "fragment", "mousse", "emballage", "bouchon", "bouteille", "megot", "coton", "verre", "autre"]
POSES = 6


def rot(v, axe, a):
    c, s = math.cos(a), math.sin(a)
    m = {"x": [[1, 0, 0], [0, c, -s], [0, s, c]], "y": [[c, 0, s], [0, 1, 0], [-s, 0, c]], "z": [[c, -s, 0], [s, c, 0], [0, 0, 1]]}[axe]
    return v @ np.array(m).T


def couche(v):
    return rot(v, "y", math.pi / 2)


def anneaux(n, paires):
    """Faces entre deux couronnes de n sommets."""
    k = np.arange(n)
    j = np.roll(k, -1)
    return np.concatenate([np.stack([k + a * n, j + a * n, j + b * n, k + b * n], -1) for a, b in paires])


def tour(profil, n=28):
    """Surface de révolution : liste de (rayon, hauteur)."""
    a = np.arange(n) * TOUR / n
    v = np.concatenate([np.c_[np.cos(a) * r, np.sin(a) * r, np.full(n, h)] for r, h in profil])
    return v, anneaux(n, zip(range(len(profil)), range(1, len(profil))))


def tube(p, r, n=8):
    """Cordage de rayon r le long des points p."""
    p = np.asarray(p, float)
    t = np.gradient(p, axis=0)
    t /= np.linalg.norm(t, axis=1)[:, None] + 1e-9
    u = np.cross(t, [0, 0, 1.0])
    u[np.linalg.norm(u, axis=1) < 1e-3] = [1, 0, 0]
    u /= np.linalg.norm(u, axis=1)[:, None]
    w = np.cross(t, u)
    a = np.arange(n) * TOUR / n
    v = p[:, None] + r * (np.cos(a)[None, :, None] * u[:, None] + np.sin(a)[None, :, None] * w[:, None])
    return v.reshape(-1, 3), anneaux(n, zip(range(len(p)), range(1, len(p))))


def eclat(rayons, angles, ecrase, epaisseur, courbe):
    """Morceau plat aux bords irréguliers, légèrement cintré."""
    xy = np.c_[np.cos(angles) * rayons, np.sin(angles) * rayons * ecrase]
    n, c = len(xy), xy.mean(0)
    couronnes = [(1, 0), (1, epaisseur * 0.8), (0.93, epaisseur), (0.001, epaisseur), (0.001, 0)]
    v = np.concatenate([np.c_[c + (xy - c) * q, np.full(n, h)] for q, h in couronnes])
    v[:, 2] += courbe * v[:, 0] ** 2
    ordre = [4, 0, 1, 2, 3]
    return v, anneaux(n, zip(ordre, ordre[1:]))


def boite(a, b, c):
    v = np.array([(x, y, z) for x in (-a, a) for y in (-b, b) for z in (0, c)], float)
    return v, np.array([(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (1, 5, 7, 3), (0, 2, 6, 4)])


def peche(v, g, teinte):
    """Un bout de cordage lové sur un morceau de filet."""
    c = teinte("#FF9A2A", "#FF8A18", "#FFA63D")
    t = np.linspace(0, TOUR * 2.7, 72)
    r = 0.33 + 0.07 * np.sin(t * 1.37 + v)
    out = [(*tube(np.c_[np.cos(t) * r, np.sin(t) * r * 0.9, 0.08 + 0.05 * np.sin(t * 2.3) + t * 0.007], 0.052, 7), c, 0)]
    s = np.linspace(-1, 1, 12)
    for k in range(-2, 3):
        long = math.sqrt(0.34**2 - (k * 0.12) ** 2)
        p = np.c_[s * long, np.full(12, k * 0.12), 0.13 + 0.03 * np.sin(s * 5 + k)]
        out += [(*tube(q, 0.018, 5), c * 0.95, 0) for q in (p, p[:, [1, 0, 2]])]
    return out


def fragment(v, g, teinte):
    a = np.linspace(0, TOUR, 7, endpoint=False) + g.uniform(-0.28, 0.28, 7)
    return [(*eclat(g.uniform(0.3, 0.5, 7), a, 0.86, 0.1, 0.35), teinte("#1F5FE0", "#2F78F2", "#1B4FC4", "#3D8BFF"), 1)]


def mousse(v, g, teinte):
    """Billes de polystyrène agglomérées."""
    s, f = boule(10, 7)
    out = []
    for i in range(13):
        t, r = i * 2.4, 0.35 * math.sqrt(i / 13)
        place = [math.cos(t) * r, math.sin(t) * r * 0.85, 0.12 + 0.13 * (1 - r * 2.4) + g.uniform(0, 0.05)]
        out.append((s * g.uniform(0.13, 0.19) + place, f, lin("#FFFFFF") * 0.95, 0))
    return out


def emballage(v, g, teinte):
    """Sachet gonflé aux bouts dentelés, une bande de couleur au milieu."""
    nx, ny = 22, 12
    x, y = np.meshgrid(np.linspace(-0.5, 0.5, nx), np.linspace(-0.27, 0.27, ny), indexing="ij")
    dent = 0.018 * (np.arange(ny) % 2)
    x[0] -= dent
    x[-1] += dent
    bombe = np.clip((0.41 - np.abs(x)) / 0.12, 0, 1) ** 0.6 * np.sqrt(np.clip(1 - (y / 0.275) ** 2, 0, 1)) * 0.15
    z = 0.03 + bombe + 0.014 * np.sin(x * 31 + v) * np.cos(y * 27 + v * 2)
    i = np.arange(nx * ny).reshape(nx, ny)
    s = np.stack([x, y, z], -1).reshape(-1, 3)
    c = np.tile(teinte("#FFC908", "#FFD52E", "#F7B900"), (len(s), 1))
    c[np.abs(s[:, 0]) < 0.14] = lin("#E8402A") if v % 2 else lin("#FFF3C4")
    return [(s, np.stack([i[:-1, :-1], i[1:, :-1], i[1:, 1:], i[:-1, 1:]], -1).reshape(-1, 4), c, 1)]


def bouchon(v, g, teinte):
    n = 48
    s, f = tour([(0.40, 0), (0.42, 0.02), (0.42, 0.2), (0.42, 0.21), (0.39, 0.27), (0.36, 0.285), (0.30, 0.285), (0.285, 0.27), (0.001, 0.27)], n)
    s[n : 4 * n, :2] *= np.tile(1 + 0.035 * np.sign(np.sin(np.arange(n) * TOUR / n * 24 + 0.1)), 3)[:, None]  # cannelures
    return [(s, f, teinte("#E3172F", "#D90F28", "#F0283C"), 1)]


def bouteille(v, g, teinte):
    corps = [(0.001, 0), (0.12, 0), (0.145, 0.03), (0.145, 0.2), (0.132, 0.23), (0.145, 0.26), (0.145, 0.33), (0.132, 0.36), (0.145, 0.39), (0.145, 0.55), (0.12, 0.66), (0.06, 0.76), (0.055, 0.8)]
    vis = [(0.075, 0.8), (0.078, 0.81), (0.078, 0.9), (0.07, 0.915), (0.001, 0.915)]
    out = []
    for profil, n, c in ((corps, 26, teinte("#7FD43A", "#8EDC50", "#6FC92E")), (vis, 22, lin("#F7F7F2"))):
        s, f = tour(profil, n)
        out.append((couche(s) + [-0.46, 0, 0.14], f, c, 1))
    return out


def megot(v, g, teinte):
    out = []
    for a, b, c in ((-0.46, -0.10, "#D98324"), (-0.10, 0.36, "#F6F1E6"), (0.36, 0.44, "#3A3330")):
        s, f = tour([(0.001, a), (0.125, a), (0.125, b), (0.001, b)], 20)
        out.append((couche(s) + [0, 0, 0.12], f, lin(c), 0))
    return out


def coton(v, g, teinte):
    s, f = tour([(0.036, -0.42), (0.036, 0.42)], 12)
    out = [(couche(s) + [0, 0, 0.1], f, lin("#FF4FA3"), 1)]
    for sens in (-1, 1):
        s, f = tour([(0.001, 0.2), (0.05, 0.215), (0.088, 0.27), (0.092, 0.35), (0.075, 0.43), (0.04, 0.48), (0.001, 0.5)], 16)
        s[:, 2] *= sens
        out.append((couche(s) + [0, 0, 0.1], f if sens > 0 else f[:, ::-1], lin("#FFFDF8"), 0))
    return out


def verre(v, g, teinte):
    a = np.linspace(0, TOUR, 5, endpoint=False) + g.uniform(-0.3, 0.3, 5)
    return [(*eclat(g.uniform(0.3, 0.5, 5), a, 0.8, 0.13, 0.5), teinte("#0A7A52", "#0F8F62", "#066544"), 1)]


def autre(v, g, teinte):
    """Une planche et ses deux clous : bois, métal, tissu, divers."""
    s, f = boite(0.44, 0.15, 0.1)
    out = [(s, f, teinte("#8A6F63", "#7B6157", "#97796A"), 0)]
    for x in (-0.3, 0.3):
        s, f = tour([(0.035, 0.1), (0.035, 0.118), (0.001, 0.118)], 10)
        out.append((s + [x, 0, 0], f, lin("#3B3332"), 1))
    return out


def pose(famille, k):
    """Le k-ième tirage d'un objet : liste de (sommets, faces, couleur, brillant 0/1)."""
    v = k % 4
    g = np.random.default_rng(100 * FAMILLES.index(famille) + v)
    morceaux = globals()[famille](v, g, lambda *c: lin(c[v % len(c)]))
    h = np.random.default_rng(7000 + 100 * FAMILLES.index(famille) + k)
    rx, ry = h.normal(0, 0.08, 2)
    angle = 0.35 + k * TOUR / POSES + h.uniform(-0.3, 0.3)
    morceaux = [(rot(rot(rot(np.asarray(s, float), "x", rx), "y", ry), "z", angle), f, c, b) for s, f, c, b in morceaux]
    bas = min(s[:, 2].min() for s, *_ in morceaux)  # le roulis ne doit rien enfoncer sous l'eau
    return [(s - [0, 0, bas], f, c, b) for s, f, c, b in morceaux]
