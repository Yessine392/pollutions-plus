"""Les nappes par leur nom : une étendue d'eau par masse d'eau souterraine, dans ses contours officiels.

    python masses.py [no3 ades pfas] [papier sombre]

Couleur : médiane des points de mesure de la nappe (trois au moins, sinon le sol reste nu). On voit la première
nappe sous le sol ; celles qu'elle recouvre sont dans la fiche du site. De près, les mêmes contours sont dessinés
en direct (src/lib/nappesNommees.ts)."""
import json
import sys

import numpy as np
from PIL import Image, ImageDraw
from scipy.ndimage import distance_transform_edt, gaussian_filter
import shapely
from shapely.geometry import shape

import bpy
from base import DATA, X0, Y1, l93, lire, tuiler
from nappes import POLLUANTS, R, terrain
from puits import EAU, THEMES
from scene import detourer, lin, plaque, rendre, scene, soleil

INCLINAISON = 18
BERGE = 0.85  # km : largeur d'une crête entre deux nappes
CREUX = 2.4
MINI = 3  # points de mesure pour donner une couleur
SOL = {"papier": "#F4F0E6", "sombre": "#3B4966"}


def medianes(cle):
    d = lire("nappes.json")
    c, m = d["columns"].index(f"{cle}_moy"), d["columns"].index("masses")
    v = {}
    for r in d["rows"]:
        if r[c] is not None:
            for code in r[m].split():
                v.setdefault(code, []).append(r[c])
    return {k: float(np.median(x)) for k, x in v.items() if len(x) >= MINI}


def etiquettes(forme):
    """Numéro de nappe par maille, bords lissés ; -1 hors des nappes."""
    k = 2  # tracé deux fois plus fin que la grille
    im = Image.new("I", (forme[1] * k, forme[0] * k), 0)
    d = ImageDraw.Draw(im)
    f = json.loads((DATA / "geo/nappes.json").read_text())["features"]
    T = lambda g: shapely.transform(g, lambda c: np.c_[l93()(c[:, 0], c[:, 1])]).geoms
    px = lambda a: [((x / 1e3 - X0) / R * k, (Y1 - y / 1e3) / R * k) for x, y in a]
    g = {a["properties"]["code"]: shape(a["geometry"]) for a in f}
    g = {c: p for c, p in g.items() if -6 < p.centroid.x < 10 and p.centroid.y > 41}
    codes = list(g)
    # du plus grand morceau au plus petit : ce qui occupe un trou se peint après lui
    for n, p in sorted(((n, p) for n, c in enumerate(codes, 1) for p in T(g[c])), key=lambda q: -shapely.Polygon(q[1].exterior).area):
        d.polygon(px(p.exterior.coords), fill=n)
        for t in p.interiors:
            d.polygon(px(t.coords), fill=0)
    return np.asarray(im)[::k, ::k].astype("i4") - 1, codes


def dessiner(sol, fond, polluant, theme):
    XX, YY, M, relief = sol
    A, codes = fond
    cle, _, seuils = POLLUANTS[polluant]
    t = THEMES[theme]
    med = medianes(cle)
    val = np.array([med.get(c, -1) for c in codes] + [-1])
    eau = (val[A] >= 0) & (M > 0.42)
    bord = np.zeros(A.shape, bool)
    bord[:-1] |= A[:-1] != A[1:]
    bord[:, :-1] |= A[:, :-1] != A[:, 1:]
    D = gaussian_filter(distance_transform_edt(~(bord | ~eau)) * R, 0.7)
    u = np.clip((D - BERGE * 0.5) / (BERGE * 0.8), 0, 1)
    u = np.where(eau, u * u * (3 - 2 * u), 0)
    rl = relief * 0.75
    Z = 1.6 + rl * (1 - u) + (gaussian_filter(rl, 7 / R) * 0.55 - CREUX) * u + (1 - u) * 0.7
    rampe = np.array([lin(c) for c in EAU[theme]])
    teinte = rampe[np.searchsorted(seuils, np.maximum(val, 0), side="right")][A]
    rive = (np.clip(1 - (D - BERGE) / 5, 0, 1) ** 1.6)[..., None]
    teinte = teinte * (1 + 0.28 * rive) * 0.93 + 0.04 * rive
    mouille = u > 0.5
    C = np.concatenate([np.where(mouille[..., None], teinte, lin(SOL[theme])), mouille[..., None]], -1).astype("f4")

    scene(24, t["ciel"])
    soleil(315, 40, t["soleil"][0] * 0.96, 3, t["soleil"][1])
    plaque(XX, YY, Z, C, matiere_eau(0.12 if theme == "papier" else 0.5), M > 0.42, -9, tuple(lin(t["tranche"])))
    print(f"{polluant} {theme} : {int((val >= 0).sum())} nappes colorées", flush=True)


def matiere_eau(lueur):
    """Terre mate et eau brillante à peine ridée, mêlées par le canal alpha de la couleur."""
    m = bpy.data.materials.new("eau")
    m.use_nodes = True
    nt = m.node_tree
    b, N, L = nt.nodes["Principled BSDF"], nt.nodes.new, nt.links.new
    a = N("ShaderNodeAttribute")
    a.attribute_name = "Col"
    L(a.outputs["Color"], b.inputs["Base Color"])
    L(a.outputs["Color"], b.inputs["Emission Color"])
    r = N("ShaderNodeMapRange")
    r.inputs[3].default_value, r.inputs[4].default_value = 1, 0.09
    L(a.outputs["Alpha"], r.inputs[0])
    L(r.outputs[0], b.inputs["Roughness"])

    def fois(k, cible):
        q = N("ShaderNodeMath")
        q.operation = "MULTIPLY"
        q.inputs[1].default_value = k
        L(a.outputs["Alpha"], q.inputs[0])
        L(q.outputs[0], cible)

    fois(lueur, b.inputs["Emission Strength"])
    bruit, ou, rides = N("ShaderNodeTexNoise"), N("ShaderNodeNewGeometry"), N("ShaderNodeBump")
    bruit.inputs["Scale"].default_value, bruit.inputs["Detail"].default_value = 0.32, 3
    rides.inputs["Distance"].default_value = 1.1
    L(ou.outputs["Position"], bruit.inputs["Vector"])
    L(bruit.outputs[0], rides.inputs["Height"])
    fois(0.8, rides.inputs["Strength"])
    L(rides.outputs[0], b.inputs["Normal"])
    return m


def main():
    args = sys.argv[1:]
    sol = terrain()
    fond = etiquettes(sol[0].shape)
    for p in [a for a in args if a in POLLUANTS] or POLLUANTS:
        for th in [a for a in args if a in THEMES] or THEMES:
            dessiner(sol, fond, p, th)
            tuiler(detourer(rendre(INCLINAISON, transparent=True)), f"masses-{p}{THEMES[th]['suffixe']}")


if __name__ == "__main__":
    main()
