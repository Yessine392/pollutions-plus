"""Coquillages : une éprouvette par point de suivi ; le verre s'arrête au maximum autorisé, le liquide à la mesure.

Cadmium et plomb seulement, ramenés au poids humide par la matière sèche mesurée le même jour. Le mercure est
écarté : son unité publiée (« mg.kg-1 ») ne dit pas s'il est rapporté au poids sec ou au poids humide."""
import json
import math

import bpy
import numpy as np
from scipy.spatial import cKDTree

from base import SORTIE, X0, X1, Y0, Y1, ecarts, l93, lire, teinte, tuiler
from scene import copies, finir, lin, matiere, rendre, scene, soleil, sol

PALIERS = [(0, "#2FAFBF"), (0.25, "#1E72B8"), (0.4, "#F2A81D"), (0.6, "#E2703A"), (0.8, "#C22D3F")]
RAYON, HAUT, INCL = 7.6, 84.0, 38


def mesures():
    d = lire("rocch.json")
    out = []
    for _, nom, lon, lat, _, _, m in d["rows"]:
        r = {}
        for p in ("CD", "PB"):
            if p not in m or m[p][2]:
                continue
            u = m[p][1]
            if "MS" in u:
                if "MS%" not in m:
                    continue
                v = m[p][0] * m["MS%"][0] / 100
            elif "p.h" in u or "humide" in u:
                v = m[p][0]
            else:
                continue
            r[p] = v / d["seuils"][p]["max"]
        if r:
            k = max(r, key=r.get)
            out.append((nom, lon, lat, r[k], k))
    return out


def verre():
    m = bpy.data.materials.new("verre")
    m.use_nodes = True
    nt = m.node_tree
    nt.nodes.clear()
    o, x = nt.nodes.new("ShaderNodeOutputMaterial"), nt.nodes.new("ShaderNodeMixShader")
    t, g = nt.nodes.new("ShaderNodeBsdfTransparent"), nt.nodes.new("ShaderNodeBsdfDiffuse")
    g.inputs[0].default_value = (0.55, 0.7, 0.8, 1)
    x.inputs[0].default_value = 0.13
    nt.links.new(t.outputs[0], x.inputs[1])
    nt.links.new(g.outputs[0], x.inputs[2])
    nt.links.new(x.outputs[0], o.inputs[0])
    return m


def tube(profil, n=24):
    a = np.arange(n) * 2 * np.pi / n
    v = [(np.cos(t) * r, np.sin(t) * r, z) for r, z in profil for t in a]
    f = [(n * k + i, n * k + (i + 1) % n, n * k + n + (i + 1) % n, n * k + n + i) for k in range(len(profil) - 1) for i in range(n)]
    return v, f


def main():
    d = [q for q in mesures()]
    x, y = (np.array(t) / 1e3 for t in l93()([q[1] for q in d], [q[2] for q in d]))
    v = np.array([q[3] for q in d])
    ok = (x > X0) & (x < X1) & (y > Y0) & (y < Y1)
    d, v, P0 = [q for q, k in zip(d, ok) if k], v[ok], np.stack([x, y], 1)[ok]
    P = P0 + np.random.default_rng(1).normal(0, 0.3, P0.shape)
    for _ in range(400):
        pr = cKDTree(P).query_pairs(2.25 * RAYON, output_type="ndarray")
        if len(pr):
            dv = P[pr[:, 0]] - P[pr[:, 1]]
            dd = np.hypot(*dv.T) + 1e-6
            u = dv / dd[:, None] * ((2.25 * RAYON - dd) * 0.4)[:, None]
            np.add.at(P, pr[:, 0], u)
            np.add.at(P, pr[:, 1], -u)
        P += (P0 - P) * 0.01
    print(len(d), "points, déplacement max km", np.hypot(*(P - P0).T).max().round(1), "| maximum", sorted(zip(v.round(2), [(q[0], q[4]) for q in d]))[-4:])
    scene(32, ((0.88, 0.93, 1), 0.55))
    bpy.context.scene.cycles.transparent_max_bounces = 24
    soleil(315, 36, 2.2, 4, (1, 0.96, 0.9))
    z = np.maximum(sol()(P[:, 0], P[:, 1]), 0.5)
    print("sommet du tube le plus au nord :", (P[:, 1] + (z + HAUT) * 0.7813).max().round(), "sur", Y1)
    un = np.ones(len(P))
    # silhouette de chaque tube tel qu'on le voit : demi-ellipse au pied, demi-ellipse à l'anneau
    b, t = np.linspace(math.pi, 2 * math.pi, 5), math.radians(INCL)
    a, e = np.r_[b, b + math.pi], RAYON * 1.14
    pied = P[:, 1] + z * math.tan(t)
    cy = np.r_[np.zeros(5), np.full(5, HAUT * math.tan(t))] + np.sin(a) * e
    out = [[d[i][0], round(d[i][3], 3), d[i][4], round(d[i][1], 4), round(d[i][2], 4), ecarts(P[i, 0] + np.cos(a) * e, pied[i] + cy)] for i in np.argsort(-P[:, 1])]
    SORTIE.mkdir(parents=True, exist_ok=True)
    (SORTIE / "littoral.json").write_text(json.dumps({"colonnes": ["nom", "part_du_maximum", "metal", "lon", "lat", "contour"], "rows": out}, ensure_ascii=False, separators=(",", ":")))
    st, cs = np.array([a for a, _ in PALIERS]), np.array([lin(c) for _, c in PALIERS])
    col = cs[np.searchsorted(st, v, "right") - 1]  # une couleur par palier : un fondu bleu → orange donnerait des gris
    # liquide : même rayon partout, hauteur = part du maximum ; verre : hauteur = maximum
    vl, fl = tube([(0.02, 0), (0.88, 0), (0.88, 1), (0.02, 1)])
    copies(vl, fl, P[:, 0], P[:, 1], z + 0.6, np.stack([un * RAYON, un * RAYON, np.maximum(v, 0.015) * HAUT], 1), col, matiere(attribut="Col", rugosite=0.25, brillant=0.5))
    vv, fv = tube([(0.02, 0), (1, 0.0), (1, 1)])
    copies(vv, fv, P[:, 0], P[:, 1], z + 0.2, np.stack([un * RAYON, un * RAYON, un * HAUT], 1), np.ones((len(P), 3)), verre())
    va, fa = tube([(0.94, 0), (1.14, 0), (1.14, 1), (0.94, 1), (0.94, 0)])
    copies(va, fa, P[:, 0], P[:, 1], z + 0.2 + HAUT, np.stack([un * RAYON, un * RAYON, un * 1.1], 1), np.repeat(lin(teinte("#3E4C58", "#C9D6EA"))[None], len(P), 0), matiere(attribut="Col", rugosite=0.4))
    tuiler(finir(rendre(INCL), marge=22), "littoral")


if __name__ == "__main__":
    main()
