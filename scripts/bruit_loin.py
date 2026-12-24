#!/usr/bin/env python3
"""Cartes de bruit vues de loin (zooms 3 à 8), déduites des tuiles du zoom 9, où les bandes ont leur vraie largeur.

De loin, une route entière tient dans un pixel et toutes ses bandes avec : garder la plus forte peignait presque
tout le réseau en violet, car toute route classée dépasse 75 dB sur sa propre chaussée. Ici, chaque point prend le
niveau dépassé sur au moins un dixième du carré de 850 m environ qui l'entoure. Une autoroute, bruyante sur une
grande largeur, se distingue donc d'une rue, bruyante seulement à son bord.

Appelé par build_bruit.py à la fin de la collecte ; seul, il refait les zooms 3 à 8 sans rien télécharger.
Dépendances : pip install numpy pillow shapely mapbox-vector-tile"""
import collections
import concurrent.futures as cf
import glob
import gzip
import os
import sys

import mapbox_vector_tile
import numpy as np
import shapely
from PIL import Image, ImageDraw

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "public", "data", "bruit")
ZLOIN, ZVRAI = 3, 9  # du premier zoom dessiné de loin au premier zoom à la vraie largeur (exclu)
PART = 0.1  # part du carré à dépasser
SOL = 0.02  # part du carré touchée par la bande la plus faible pour dessiner quelque chose
GRILLE = 1024  # points par côté de tuile, à chaque zoom
N = 512  # points par côté de tuile du zoom 9 : la grille du zoom 8
FIN = 4  # sous-points par point
BORD = 32  # bord des carrés calculés séparément, en points du zoom 8 : un point au zoom 3
CARRE = 8  # côté du carré, en points du zoom 8 (1,2 km en Web Mercator, environ 850 m en métropole)


def bandes(fichier, niveaux):
    """Tuile du zoom 9 → surface de chaque bande par point, en sous-points (5 × N × N)."""
    with open(fichier, "rb") as f:
        d = mapbox_vector_tile.decode(gzip.decompress(f.read()), default_options={"y_coord_down": True}).get("bruit")
    out = np.zeros((len(niveaux), N, N), np.uint8)
    if not d:
        return out
    c = N * FIN
    k = c / d["extent"]
    for o in d["features"]:
        g = o["geometry"]
        im = Image.new("L", (c, c))
        trait = ImageDraw.Draw(im)
        for p in g["coordinates"] if g["type"] == "MultiPolygon" else [g["coordinates"]]:
            for i, anneau in enumerate(p):
                trait.polygon([(x * k, y * k) for x, y in anneau], fill=int(i == 0))
        out[niveaux.index(o["properties"]["n"])] += np.asarray(im).reshape(N, FIN, N, FIN).sum((1, 3), dtype=np.uint8)
    return out


def glisser(a, n):
    """Somme sur le carré de n points autour de chaque point."""
    s = np.pad(a.astype(np.int32), ((n // 2, n - n // 2), (n // 2, n - n // 2))).cumsum(0).cumsum(1)
    s = np.pad(s, ((1, 0), (1, 0)))
    h, w = a.shape
    return (s[n : n + h, n : n + w] - s[:h, n : n + w] - s[n : n + h, :w] + s[:h, :w]).astype(np.float32)


def classer(parts):
    """Surface de chaque bande par point (en sous-points) → 0 si rien, sinon 1 + rang du niveau à dessiner."""
    plein = CARRE * CARRE * FIN * FIN
    out = np.zeros(parts.shape[1:], np.uint8)
    cumul = np.zeros(parts.shape[1:], np.int32)
    for i in range(len(parts) - 1, -1, -1):
        cumul += parts[i]
        assez = glisser(cumul, CARRE) >= PART * plein
        out[(out == 0) & assez] = i + 1
    touche = cumul > 0
    out[(out == 0) & (glisser(cumul, CARRE) >= SOL * plein)] = 1
    out[~touche] = 0
    return out


def reduire(a):
    """Grille deux fois plus lâche : la valeur médiane (la basse, à égalité) des points touchés parmi les quatre.
    Garder la plus forte ramènerait, de zoom en zoom, tout le réseau au violet."""
    q = np.sort(np.stack([a[::2, ::2], a[1::2, ::2], a[::2, 1::2], a[1::2, 1::2]]), axis=0)
    vides = (q == 0).sum(0)  # rangés d'abord
    rang = np.minimum(3, vides + np.maximum(0, 3 - vides) // 2)
    return np.take_along_axis(q, rang[None], 0)[0]


def epaissir(a):
    """Un point de plus vers la droite et vers le bas, pour qu'un tracé ne descende pas sous un pixel."""
    b = np.pad(a, ((1, 0), (1, 0)))
    return np.where(a, a, np.maximum.reduce([b[:-1, 1:], b[1:, :-1], b[:-1, :-1]]))


def formes(a, niveaux):
    """Grille → un polygone par niveau, en unités de tuile (axe des y vers le haut)."""
    objets = []
    for i, n in enumerate(niveaux):
        m = np.pad((a == i + 1).astype(np.int8), ((0, 0), (1, 1)))
        d = np.diff(m, axis=1)
        y, x0 = np.nonzero(d == 1)
        _, x1 = np.nonzero(d == -1)
        if len(y):
            objets.append({"geometry": shapely.union_all(shapely.box(x0, GRILLE - y - 1, x1, GRILLE - y)), "properties": {"n": n}})
    return objets


def bloc(arg):
    """Un carré de 8 × 8 tuiles du zoom 9 (une tuile du zoom 6), avec un bord : classes au zoom 8."""
    couche, bx, by, niveaux = arg
    t = 2 ** (ZVRAI - 6)
    parts = np.zeros((len(niveaux), (t + 2) * N, (t + 2) * N), np.uint8)
    for i in range(-1, t + 1):
        for j in range(-1, t + 1):
            f = os.path.join(OUT, couche, str(ZVRAI), str(bx * t + i), f"{by * t + j}.pbf")
            if os.path.exists(f):
                parts[:, (j + 1) * N : (j + 2) * N, (i + 1) * N : (i + 2) * N] = bandes(f, niveaux)
    return bx, by, classer(parts)[N - BORD : -N + BORD, N - BORD : -N + BORD]


def ecrire(couche, z, x, y, objets):
    data = mapbox_vector_tile.encode([{"name": "bruit", "features": objets}], default_options={"extents": GRILLE})
    d = os.path.join(OUT, couche, str(z), str(x))
    os.makedirs(d, exist_ok=True)
    data = gzip.compress(data, compresslevel=9, mtime=0)
    with open(os.path.join(d, f"{y}.pbf"), "wb") as f:
        f.write(data)
    return len(data)


def tuile(arg):
    couche, z, x, y, a, niveaux = arg
    return couche, z, x, y, ecrire(couche, z, x, y, formes(a, niveaux))


def couche_loin(couche, pool):
    base = 55 if couche.endswith("jour") else 50
    niveaux = [base + 5 * i for i in range(5)]
    for z in range(ZLOIN, ZVRAI):
        for f in glob.glob(os.path.join(OUT, couche, str(z), "*", "*.pbf")):
            os.remove(f)
    vraies = [tuple(map(int, f[:-4].split(os.sep)[-2:])) for f in glob.glob(os.path.join(OUT, couche, str(ZVRAI), "*", "*.pbf"))]
    blocs = sorted({(x >> 3, y >> 3) for x, y in vraies})
    travaux = []
    grilles = collections.defaultdict(lambda: np.zeros((GRILLE, GRILLE), np.uint8))
    for bx, by, a in pool.map(bloc, [(couche, bx, by, niveaux) for bx, by in blocs]):
        bord = BORD
        for z in range(ZVRAI - 1, ZLOIN - 1, -1):
            e = epaissir(a)[bord:-bord, bord:-bord]
            if z >= 6:
                k = 2 ** (z - 6)
                for i in range(k):
                    for j in range(k):
                        q = e[j * GRILLE : (j + 1) * GRILLE, i * GRILLE : (i + 1) * GRILLE]
                        if q.any():
                            travaux.append((couche, z, bx * k + i, by * k + j, q, niveaux))
            else:
                k = 2 ** (6 - z)
                c = GRILLE // k
                if e.any():
                    grilles[z, bx // k, by // k][by % k * c : (by % k + 1) * c, bx % k * c : (bx % k + 1) * c] = e
            a = reduire(a)
            bord //= 2
    travaux += [(couche, z, x, y, a, niveaux) for (z, x, y), a in grilles.items()]
    octets, pleines = collections.Counter(), []
    for _, z, x, y, n in pool.map(tuile, travaux):
        octets[z] += n
        pleines.append((z, x, y))
    # Tuiles vides sous chaque tuile pleine, comme dans build_bruit.py : la carte garderait sinon celle du zoom précédent.
    vides = 0
    for z, x, y in pleines:
        for i in (0, 1):
            for j in (0, 1):
                if not os.path.exists(os.path.join(OUT, couche, str(z + 1), str(2 * x + i), f"{2 * y + j}.pbf")):
                    ecrire(couche, z + 1, 2 * x + i, 2 * y + j, [])
                    vides += 1
    print(f"{couche} de loin : {dict(sorted(octets.items()))} octets, {vides} tuiles vides", flush=True)


def main(couches=("route-jour", "route-nuit", "rail-jour", "rail-nuit")):
    with cf.ProcessPoolExecutor() as pool:
        for c in couches:
            couche_loin(c, pool)


if __name__ == "__main__":
    main(sys.argv[1:] or ("route-jour", "route-nuit", "rail-jour", "rail-nuit"))
