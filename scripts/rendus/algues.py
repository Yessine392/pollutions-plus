"""Algues vertes : une feuille d'ulve par secteur breton d'échouage, posée au large de son embouchure.

L'aire de la feuille est exactement cent fois la surface échouée moyenne ; sa teinte dit le milieu (plage ou
vasière, deux mesures qui ne se comparent pas directement). Les rivières bretonnes portent leurs nitrates, comme
dans rivieres.py. Le contour vient de `contour`, que `ulve` (src/lib/ulve.ts) refait à l'identique pour la vue
de près. Les plis ne sont pas une donnée. `algues.json` garde, pour le survol, le secteur et son contour."""
import json
import math

import numpy as np
from PIL import Image, ImageDraw
from scipy.ndimage import gaussian_filter, map_coordinates

from base import H, S, SOMBRE, SORTIE, TMP, W, X0, Y1, ecarts, l93, lire, rgb, teinte, tuiler
from scene import HORS, finir, lin, maillage, matiere, rendre, scene, sol, soleil

FACTEUR = 100  # aire dessinée / aire réelle
# creux et crêtes des feuilles : comme ALGUES_MILIEUX (territoire.ts)
TEINTES = {"plage": teinte(("#4F9A1C", "#B4DE45"), ("#4DAE22", "#C4F550")), "vasiere": teinte(("#2B6B4C", "#7DBE86"), ("#1E7A55", "#66D29A"))}
VOILES = [(1, 0), (0.66, 0.20), (0.50, 0.26), (0.34, 0.22)]  # taille et écart au centre des voiles superposés
G = (0.6180340, 0.7548777, 0.5698403, 0.8191725, 0.4503, 0.3247180, 0.9057)
NT, NR = 480, 120


def contour(graine, th):
    """Rayon d'une ulve dans la direction `th`, pour une aire de π : la graine fixe la forme."""
    p = [2 * math.pi * ((graine * g) % 1) for g in G]

    def l(t):
        return (
            1
            + 0.13 * np.sin(2 * t + p[0])
            + 0.13 * np.sin(3 * t + p[1])
            + 0.08 * np.sin(5 * t + p[2])
            + 0.055 * np.sin(8 * t + p[3] + np.sin(3 * t))
            + 0.035 * np.sin(14 * t + p[4] + 1.5 * np.sin(4 * t + p[5]))
            + 0.018 * np.sin(31 * t + 2 * np.sin(5 * t + p[6]))
        )

    return l(th) / math.sqrt(np.mean(l(np.arange(720) * math.pi / 360) ** 2))


def secteurs():
    """Secteurs du fichier, avec la feuille posée en mer : `large` donne l'écart à l'embouchure, en km."""
    d = lire("algues.json")
    T = l93()
    for i, r in enumerate(d["rows"]):
        s = dict(zip(d["columns"], r))
        x, y = (v / 1e3 for v in T(s["lon"], s["lat"]))
        dx, dy = s["large"]
        yield {**s, "graine": i + 1, "mx": x, "my": y, "cx": x + dx, "cy": y + dy, "R": math.sqrt(s["ha"] / 100 * FACTEUR / math.pi)}


def peinture():
    """Rivières bretonnes aux couleurs de leurs nitrates ; le reste du pays s'efface."""
    from shapely.geometry import shape

    import rivieres

    T, k = l93(), 2
    bzh = Image.new("L", (W // k, H // k))
    d = ImageDraw.Draw(bzh)
    for f in lire("geo/departements.geojson")["features"]:
        if f["properties"]["code"] in ("22", "29", "35", "56"):
            g = shape(f["geometry"])
            for p in getattr(g, "geoms", [g]):
                x, y = T(*np.array(p.exterior.coords)[:, :2].T)
                d.polygon(list(zip((x / 1e3 - X0) * S / k, (Y1 - y / 1e3) * S / k)), fill=255)
    m = np.asarray(bzh.resize((W, H), Image.BICUBIC)).astype("f4") / 255
    riv = rivieres.dessiner(rivieres.Reseau(), "no3", SOMBRE).astype("f4") / 255
    a = np.clip(riv[..., 3] * 1.35, 0, 1) * m
    voile = 0.6 * (1 - m)  # hors de Bretagne, rien n'est mesuré ici
    c = (riv[..., :3] * a[..., None] + rgb(HORS) * voile[..., None]) / np.maximum(a + voile, 1e-4)[..., None]
    f = TMP / f"algues-peinture{'-sombre' if SOMBRE else ''}.png"
    Image.fromarray((np.concatenate([c, (a + voile)[..., None]], -1).clip(0, 1) * 255 + 0.5).astype("u1")).save(f, compress_level=1)
    return f


def voile_vert():
    """Une matière mince : la lumière du soleil passe un peu au travers."""
    m = matiere(attribut="Col", rugosite=0.42, brillant=0.35)
    nt = m.node_tree
    couleur, mince, mix = (nt.nodes.new(n) for n in ("ShaderNodeAttribute", "ShaderNodeBsdfTranslucent", "ShaderNodeMixShader"))
    couleur.attribute_name, mix.inputs[0].default_value = "Col", 0.5
    nt.links.new(couleur.outputs["Color"], mince.inputs[0])
    nt.links.new(nt.nodes["Principled BSDF"].outputs[0], mix.inputs[1])
    nt.links.new(mince.outputs[0], mix.inputs[2])
    nt.links.new(mix.outputs[0], nt.nodes["Material Output"].inputs[0])
    return m


def feuille(s, bruits, mat):
    """Des voiles froissés : le plus grand a l'aire voulue, les autres tiennent dedans."""
    rng = np.random.default_rng(s["graine"])
    R, th = s["R"], np.arange(NT) * 2 * np.pi / NT
    c0, c1 = (lin(q) for q in TEINTES[s["milieu"]])
    grand = contour(s["graine"], th)
    for v, (taille, dec) in enumerate(VOILES):
        l = grand if v == 0 else contour(s["graine"] + 31 * v, th) * taille
        g = 2 * math.pi * ((s["graine"] * G[4]) % 1) + v * 2.1
        TH, RR = np.meshgrid(th, np.linspace(0.002, 1, NR) ** 0.8, indexing="ij")
        x, y = RR * l[:, None] * np.cos(TH) + dec * math.cos(g), RR * l[:, None] * np.sin(TH) + dec * math.sin(g)
        if v:
            lim = np.interp(np.arctan2(y, x) % (2 * np.pi), np.r_[th, 2 * np.pi], np.r_[grand, grand[0]]) * 0.97
            k = np.minimum(1, lim / np.maximum(np.hypot(x, y), 1e-6))
            x, y = x * k, y * k
        bruit = lambda f: map_coordinates(bruits[rng.integers(3)], [y * f * 16 + rng.uniform(0, 512), x * f * 16 + rng.uniform(0, 512)], order=3, mode="grid-wrap")
        arc = np.cumsum(np.hypot(np.diff(l * np.cos(th), append=l[0]), np.diff(l * np.sin(th), append=0)))
        onde = max(9, round(26 * taille)) * arc * 2 * np.pi / arc[-1] + 2.4 * np.sin(3 * th + g) + 1.5 * np.sin(7 * th + 2 * g)
        bord = np.clip((RR - 0.74) / 0.26, 0, 1) ** 1.6
        plis = 0.62 * (1 - np.abs(bruit(1.5)) * 1.5) + 0.34 * (1 - np.abs(bruit(3.4)) * 1.5) + 0.06 * bruit(8) + 0.85 * bord * (0.7 * np.sin(onde)[:, None] + 0.45 * bruit(4))
        z = np.maximum(1.5 + v * 0.085 * R + 0.15 * R * (0.8 + 0.2 * taille) * (plis + 0.35), 0.5 + v * 0.05 * R)
        n = np.arange(NT * NR).reshape(NT, NR)
        j = np.roll(n, -1, 0)
        t = np.clip(0.12 + 0.15 * v + 0.34 * plis + 0.22 * RR**3, 0, 1)[..., None]
        maillage(
            np.stack([s["cx"] + x * R, s["cy"] + y * R, z], -1).reshape(-1, 3),
            np.stack([n[:, :-1], n[:, 1:], j[:, 1:], j[:, :-1]], -1).reshape(-1, 4),
            mat,
            (c0 + (c1 - c0) * t).reshape(-1, 3),
            lisse=True,
        )
    # l'attache, de l'embouchure à la feuille
    q, u = np.linspace(0, 1, 40), np.arange(8) * np.pi / 4
    dx, dy = (0.55 * R / math.hypot(*s["large"]) * v for v in s["large"])
    ex, ey = s["cx"] - dx - s["mx"], s["cy"] - dy - s["my"]
    courbe = 0.12 * np.sin(np.pi * q)
    x, y, z = s["mx"] + ex * q + ey * courbe, s["my"] + ey * q - ex * courbe, 1.6 + 0.15 * R * q
    nx, ny = -np.gradient(y), np.gradient(x)
    nl = np.hypot(nx, ny)
    e = 0.3  # demi-épaisseur, km
    tube = np.stack([np.stack([x + e * np.cos(a) * nx / nl, y + e * np.cos(a) * ny / nl, z + e * np.sin(a)], -1) for a in u], 1)
    n = np.arange(320).reshape(40, 8)
    j = np.roll(n, -1, 1)
    maillage(tube.reshape(-1, 3), np.stack([n[:-1], n[1:], j[1:], j[:-1]], -1).reshape(-1, 4), mat, np.repeat(c1[None], 320, 0), True)


def main():
    L = list(secteurs())
    scene(24, ((0.86, 0.91, 1), 0.6))
    soleil(315, 34, 2.6, 4, (1, 0.96, 0.9))
    sol(peint=peinture())
    rng = np.random.default_rng(3)
    bruits = [q / q.std() * 0.5 for q in (gaussian_filter(rng.normal(size=(512, 512)), 7, mode="wrap") for _ in range(3))]
    mat = voile_vert()
    for s in L:
        feuille(s, bruits, mat)
    th = np.arange(48) * 2 * np.pi / 48
    rows = [[s["code"], s["nom"], s["milieu"], s["ha"], s["depuis"], ecarts(s["cx"] + np.cos(th) * contour(s["graine"], th) * s["R"], s["cy"] + np.sin(th) * contour(s["graine"], th) * s["R"])] for s in L]
    SORTIE.mkdir(parents=True, exist_ok=True)
    (SORTIE / "algues.json").write_text(json.dumps({"facteur": FACTEUR, "colonnes": ["code", "nom", "milieu", "ha", "depuis", "contour"], "rows": rows}, ensure_ascii=False, separators=(",", ":")))
    tuiler(finir(rendre()), "algues")


if __name__ == "__main__":
    main()
