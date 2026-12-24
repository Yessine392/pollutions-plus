"""Médicaments dans les rivières : la France en plaquette. Une alvéole couvre 34 × 25 km ; dans chacune, une gélule.

Couleur : combien des huit médicaments on trouve dans un prélèvement (médiane des points de l'alvéole) ; volume :
leur quantité totale. Bulle vide : rien de trouvé. Bulle opaque : cherchés, mais par des analyses trop peu
sensibles pour comparer. Aluminium lisse : pas de mesure. `medicaments.json` garde le contour et les points de
chaque alvéole."""
import json
import math
from collections import defaultdict

import bpy
import numpy as np
from scipy.ndimage import binary_closing, gaussian_filter, map_coordinates

from base import SORTIE, TMP, X0, X1, Y0, Y1, ecarts, l93, lire, teinte, tuiler
from scene import copies, finir, lin, maillage, matiere, rendre, scene, sol, soleil

SEUILS = [0.5, 1, 2, 3, 4]  # mêmes paliers et teintes que MEDIC dans src/lib/medicaments.ts
COULEURS = teinte(["#A6DAD8", "#5FBFDB", "#2C8AD2", "#2A50BE", "#5E27A8", "#B0147F"], ["#A9E8DF", "#4FCBEF", "#3796F5", "#6A78FF", "#A65CF5", "#FF3FA8"])
LARGE, PAS = 34.0, 25.0  # km d'une alvéole à l'autre, d'un rang à l'autre
ANGLE, INCL = 24, 27
BULLE, GELULE, PLEIN = 8.2, 7.3, 0.6  # rayons en km ; µg/L pour la plus grosse gélule
ALU_EP = 9.0


def mailles():
    """{(colonne, rang): lignes du fichier}, points de la métropole seulement."""
    g = defaultdict(list)
    rows = lire("medicaments.json")["rows"]
    x, y = (np.array(t) / 1e3 for t in l93()([r[2] for r in rows], [r[3] for r in rows]))
    for r, a, b in zip(rows, x, y):
        if X0 < a < X1 and Y0 < b < Y1:
            j = round(b / PAS)
            g[round((a - (j % 2) * LARGE / 2) / LARGE), j].append(r)
    return g


def tourne(v):
    c, s = math.cos(math.radians(ANGLE)), math.sin(math.radians(ANGLE))
    return v @ np.array([[c, s, 0], [-s, c, 0], [0, 0, 1.0]])


def capsule(cote=0, demi=False, l=1.15, n=28, k=14):
    """Gélule d'axe x, rayon 1, partie droite de demi-longueur l ; `cote` ±1 : une moitié ; `demi` : au-dessus du sol."""
    a = np.linspace(0, math.pi, 2 * k)
    x, r = np.cos(a) + np.where(np.cos(a) < 0, -l, l), np.sin(a)
    if cote:
        i = x * cote > 0
        x, r = (np.r_[x[i], 0], np.r_[r[i], 1]) if cote > 0 else (np.r_[0, x[i]], np.r_[1, r[i]])
    b = np.linspace(0, math.pi, n) if demi else np.linspace(0, 2 * math.pi, n + 1)
    p, t = np.meshgrid(np.arange(len(x)), b, indexing="ij")
    v = np.stack([x[p], r[p] * np.cos(t), r[p] * np.sin(t)], -1).reshape(-1, 3)
    i = np.arange(p.size).reshape(p.shape)
    return v, np.stack([i[:-1, :-1], i[1:, :-1], i[1:, 1:], i[:-1, 1:]], -1).reshape(-1, 4)


def aluminium():
    m = bpy.data.materials.new("alu")
    m.use_nodes = True
    nt = m.node_tree
    b = nt.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*lin(teinte("#AEB7BF", "#4C5870")), 1)
    b.inputs["Metallic"].default_value = 0.55
    b.inputs["Roughness"].default_value = 0.42
    # gaufrage en losanges
    co, mx = nt.nodes.new("ShaderNodeTexCoord"), nt.nodes.new("ShaderNodeMath")
    mx.operation = "MAXIMUM"
    for i, r in enumerate((45, -45)):
        mp, w = nt.nodes.new("ShaderNodeMapping"), nt.nodes.new("ShaderNodeTexWave")
        mp.inputs["Rotation"].default_value = (0, 0, math.radians(r))
        w.inputs["Scale"].default_value = 0.55
        nt.links.new(co.outputs["Object"], mp.inputs[0])
        nt.links.new(mp.outputs[0], w.inputs["Vector"])
        nt.links.new(w.outputs["Fac"], mx.inputs[i])
    bp = nt.nodes.new("ShaderNodeBump")
    bp.inputs["Strength"].default_value, bp.inputs["Distance"].default_value = 0.22, 0.35
    nt.links.new(mx.outputs[0], bp.inputs["Height"])
    nt.links.new(bp.outputs[0], b.inputs["Normal"])
    return m


def film():
    """Plastique transparent : on voit à travers de face, il brille sur les bords."""
    m = bpy.data.materials.new("film")
    m.use_nodes = True
    nt = m.node_tree
    nt.nodes.clear()
    n = nt.nodes.new
    o, x, t, g, f, r = n("ShaderNodeOutputMaterial"), n("ShaderNodeMixShader"), n("ShaderNodeBsdfTransparent"), n("ShaderNodeBsdfGlossy"), n("ShaderNodeLayerWeight"), n("ShaderNodeMapRange")
    t.inputs[0].default_value = (0.965, 0.98, 0.985, 1)
    g.inputs["Roughness"].default_value = 0.07
    f.inputs["Blend"].default_value = 0.35
    r.inputs["To Min"].default_value, r.inputs["To Max"].default_value = 0.05, 0.62
    for a, b in ((f.outputs["Facing"], r.inputs["Value"]), (r.outputs["Result"], x.inputs[0]), (t.outputs[0], x.inputs[1]), (g.outputs[0], x.inputs[2]), (x.outputs[0], o.inputs[0])):
        nt.links.new(a, b)
    return m


def bulles(x, y, z, rayon, mat, alu, l=1.05):
    v, f = capsule(demi=True, l=l)
    n, un = len(x), np.ones((len(x), 3))
    copies(tourne(v * [1, 1, 1.25]), f, x, y, z, np.full(n, rayon), un, mat, True)
    # collerette pressée autour de la bulle
    a = np.linspace(0, 2 * math.pi, 49)[:-1]
    c = np.where(np.cos(a) < 0, -l, l)
    v = np.concatenate([np.c_[c + np.cos(a) * e, np.sin(a) * e, np.full(48, h)] for e, h in ((1, 0), (1.05, 0.07), (1.13, 0.07), (1.2, 0))])
    i = np.arange(192).reshape(4, 48)
    j = np.roll(i, -1, 1)
    copies(tourne(v), np.stack([i[:-1], j[:-1], j[1:], i[1:]], -1).reshape(-1, 4), x, y, z, np.full(n, rayon), un, alu, True)


def feuille(x, y, z, mat, r=1.0):
    """Le pays en aluminium épais, élargi là où une alvéole déborde de la côte."""
    from PIL import Image

    m = np.asarray(Image.open(TMP / "masque.png").convert("L")).astype("f4") / 255
    p = (X1 - X0) / m.shape[1]
    XX, YY = np.meshgrid(np.arange(X0 + r / 2, X1, r), np.arange(Y1 - r / 2, Y0, -r))
    terre = map_coordinates(gaussian_filter(m, 0.5 / p), [(Y1 - YY) / p - 0.5, (XX - X0) / p - 0.5], order=1, mode="nearest") > 0.45
    M = gaussian_filter(terre.astype("f4"), 2.2 / r) > 0.5
    c, s = math.cos(math.radians(ANGLE)), math.sin(math.radians(ANGLE))
    for a, b in zip(x, y):
        dx, dy = XX - a, YY - b
        M |= np.hypot(np.maximum(abs(dx * c + dy * s) - BULLE * 1.05, 0), dy * c - dx * s) < BULLE * 1.45
    M = binary_closing(M, iterations=round(4 / r))  # pas de fente entre deux alvéoles du bord
    i = np.arange(M.size, dtype="i4").reshape(M.shape)
    f = np.stack([i[:-1, :-1], i[1:, :-1], i[1:, 1:], i[:-1, 1:]], -1).reshape(-1, 4)
    f = f[M.ravel()[f].all(1)]
    P = np.stack([XX, YY - z * math.tan(math.radians(INCL)), np.full(XX.shape, z)], -1).reshape(-1, 3)
    a = np.concatenate([f[:, [k, (k + 1) % 4]] for k in range(4)])
    _, u, n = np.unique(np.sort(a, 1) @ np.array([M.size, 1], "i8"), return_index=True, return_counts=True)
    b = a[u[n == 1]]  # arêtes du bord : chaque sommet glisse vers ses deux voisins, l'escalier de la grille s'efface
    v, k = np.unique(b, return_inverse=True)
    k = k.reshape(-1, 2)
    for _ in range(12):
        s, c = np.zeros((len(v), 3)), np.zeros(len(v))
        for p, q in ((0, 1), (1, 0)):
            np.add.at(s, k[:, p], P[v[k[:, q]]])
            np.add.at(c, k[:, p], 1)
        P[v] = 0.5 * P[v] + 0.5 * s / c[:, None]
    g, f2 = np.unique(f, return_inverse=True)
    maillage(P[g], f2.reshape(-1, 4), mat, lisse=True)
    haut = P[b]
    bas = haut * [1, 1, 0]
    v = np.stack([haut[:, 0], bas[:, 0], bas[:, 1], haut[:, 1]], 1).reshape(-1, 3)
    maillage(v, np.arange(len(v)).reshape(-1, 4), matiere(tuple(lin(teinte("#CDBFA6", "#2A3346"))), rugosite=1, brillant=0))


def main():
    g = mailles()
    cel = []
    for (i, j), l in g.items():
        ok = sorted((r for r in l if r[4] is not None), key=lambda r: -r[4])
        n8, total = (float(np.median([r[k] for r in ok])) for k in (4, 5)) if ok else (None, None)
        cel.append(((i + (j % 2) / 2) * LARGE, j * PAS, n8, total, [r[0] for r in ok or l]))
    cel.sort(key=lambda c: -c[1])
    x, y = np.array([c[0] for c in cel]), np.array([c[1] for c in cel])
    lisible = np.array([c[2] is not None for c in cel])
    n8 = np.array([c[2] or 0 for c in cel])
    total = np.array([c[3] or 0 for c in cel])
    print(len(cel), "alvéoles :", (~lisible).sum(), "opaques,", (lisible & (n8 == 0)).sum(), "vides")

    # contour de chaque bulle telle qu'on la voit, pour le survol et le clic
    a = np.linspace(0, 2 * math.pi, 13)[:-1]
    c = tourne(np.c_[np.cos(a) + np.where(np.cos(a) < -1e-9, -1.05, 1.05), np.sin(a), np.zeros(12)] * BULLE * 1.1)
    rows = [[None if q[2] is None else round(q[2], 2), None if q[3] is None else round(q[3], 3), q[4], ecarts(q[0] + c[:, 0], q[1] + c[:, 1] + 1.5)] for q in cel]
    SORTIE.mkdir(parents=True, exist_ok=True)
    (SORTIE / "medicaments.json").write_text(json.dumps({"colonnes": ["n8", "total", "points", "contour"], "rows": rows}, separators=(",", ":")))

    sc = scene(24, ((0.90, 0.94, 1), 0.55))
    sc.cycles.max_bounces, sc.cycles.transparent_max_bounces = 8, 12
    soleil(318, 38, 2.35, 7, (1, 0.96, 0.90))
    soleil(110, 50, 0.5, 30, (0.85, 0.9, 1))
    z0 = float(sol(force=0)(np.array([660.0]), np.array([6600.0]))[0]) + ALU_EP
    alu, clair = aluminium(), film()
    feuille(x, y, z0, alu)
    ys = y - z0 * math.tan(math.radians(INCL))  # la surface de l'aluminium, vue de biais, tombe à sa place exacte
    z = np.full(len(x), z0)
    k = lisible & (n8 > 0)
    r = GELULE * (np.clip(total[k], 0.01, PLEIN) / PLEIN) ** (1 / 3)
    gel = matiere(attribut="Col", rugosite=0.22, brillant=0.6)
    col = np.array([lin(h) for h in COULEURS])[np.searchsorted(SEUILS, n8[k], "right")]
    v, f = capsule(-1)
    copies(tourne(v * 1.05), f, x[k], ys[k], z[k] + r * 0.98, r, col, gel, True)
    v, f = capsule(1)
    copies(tourne(v), f, x[k], ys[k], z[k] + r * 0.98, r, np.repeat(lin(teinte("#FBFAF5", "#E4E9F2"))[None], k.sum(), 0), gel, True)
    bulles(x[lisible], ys[lisible], z[lisible] + 0.02, BULLE, clair, alu)
    if (~lisible).any():
        bulles(x[~lisible], ys[~lisible], z[~lisible] + 0.02, BULLE * 0.93, matiere(tuple(lin(teinte("#C9C5BB", "#7E889C"))), rugosite=0.55, brillant=0.35), alu)
    tuiler(finir(rendre(INCL)), "medicaments")


if __name__ == "__main__":
    main()
