"""Anciennes mines : la France en géode. La roche s'ouvre là où un titre minier a expiré, un cristal par minerai.

Les druses remplissent le contour exact des titres (les plus petits, élargis à 1 km pour rester visibles). Une
gerbe de grands cristaux marque chaque secteur de déchets miniers classé par l'État, d'autant plus longue que le
risque possible est élevé ; des cristaux vert acide, chaque site d'uranium de MIMAUSA, avec une rosette plate là
où des résidus sont stockés. Rien n'est déplacé : survol et clic se font sur les contours et points du site."""
import math

import bpy
import numpy as np
from PIL import Image, ImageDraw
from scipy.ndimage import distance_transform_edt, gaussian_filter, map_coordinates

from base import SOMBRE, TMP, X0, X1, Y0, Y1, l93, lire, teinte, tuiler
from scene import HORS, finir, grille, lin, maillage, matiere, rendre, scene, soleil

FAMILLES = ["charbon", "fer", "plomb", "cuivre", "metaux", "fluorine", "sel", "bauxite", "uranium"]
# deux bouts du dégradé d'un minerai ; la carte à plat et de près prend MINERAIS (src/lib/territoire.ts)
CRISTAL = {
    "charbon": teinte(("#0C0C0F", "#2A2A32"), ("#59617A", "#AAB4CC")),
    "fer": teinte(("#6E1D14", "#B33F26"), ("#8A2A1C", "#E2583A")),
    "plomb": teinte(("#6B8098", "#B9C9D9"), ("#6F86A0", "#C6D8EA")),
    "cuivre": teinte(("#0E6E78", "#25B0A8"), ("#128A94", "#3FE0D2")),
    "metaux": teinte(("#A87412", "#F0C04A"), ("#B98318", "#FFD257")),
    "fluorine": teinte(("#5A2A9C", "#9A62DB"), ("#6E3ABB", "#B983FF")),
    "sel": teinte(("#E8A9A6", "#FBE3DC"), ("#D79A9C", "#FFE4DE")),
    "bauxite": teinte(("#C4602B", "#EE9A5A"), ("#C4602B", "#FFA867")),
    "uranium": teinte(("#86B800", "#CFF23A"), ("#8CC400", "#DBFF3C")),
}
CUBES = ("plomb", "fluorine", "sel")  # galène, fluorite et halite cristallisent en cubes
GERBE = {"E": 21, "D": 14, "C+": 7, "C-": 7}  # km
PIERRE = teinte("#E3DBCC", "#46536F")
PAS, T, R, INCL = 2.7, 2.3, 0.4, 12  # écart et taille des cristaux (km), maille du sol (km), degrés
H, W = round((Y1 - Y0) / R), round((X1 - X0) / R)


def contours(d):
    """Titres → [(famille, km², [[anneau en km, …], …])], du plus grand au plus petit."""
    f = l93()
    c = {n: i for i, n in enumerate(d["titres"]["columns"])}
    out = []
    for t in d["titres"]["rows"]:
        polys = []
        for poly in t[c["contour"]]:
            polys.append([np.stack(f(*(np.cumsum(np.array(a).reshape(-1, 2), 0) / 1e4).T), 1) / 1e3 for a in poly])
        out.append((t[c["famille"]], t[c["km2"]], polys))
    return out


def elargir(km2, polys):
    from shapely.geometry import MultiPolygon, Polygon

    g = MultiPolygon([Polygon(p[0], p[1:]) for p in polys]).buffer(0)
    return g.buffer(max(0.9, 1.44 - 0.18 * math.sqrt(km2)))


def raster(geos):
    im = Image.new("L", (W * 2, H * 2), 0)
    d = ImageDraw.Draw(im)
    px = lambda r: [((x - X0) / R * 2, (Y1 - y) / R * 2) for x, y in r.coords]
    for g in geos:
        for p in getattr(g, "geoms", [g]):
            d.polygon(px(p.exterior), fill=255)
            for q in p.interiors:
                d.polygon(px(q), fill=0)
    return np.asarray(im.resize((W, H), Image.BOX)) > 127


def bruit(echelle, graine, octaves=3):
    z, force = np.zeros((H, W), "f4"), 1.0
    for o in range(octaves):
        e = echelle / 2**o / R
        g = np.random.default_rng(graine + o).normal(size=(int(H / e) + 4, int(W / e) + 4)).astype("f4")
        z += force * np.asarray(Image.fromarray(g).resize((int(g.shape[1] * e) + 1, int(g.shape[0] * e) + 1), Image.BICUBIC))[:H, :W]
        force *= 0.5
    return z


def roche(cre):
    """Le relief d'argile du site, percé de cavités ; renvoie (x, y) → altitude."""
    from preparer import altitude

    f = TMP / f"alt{R}.npy"
    if not f.exists():
        np.save(f, altitude(R))
    e = np.maximum(np.load(f), 0)
    m = np.asarray(Image.open(TMP / "masque.png").resize((W, H), Image.BOX)).astype("f4") / 255
    cre = cre & (m > 0.5)
    z = e / 1000 * 9 * (1 + 0.9 * np.exp(-gaussian_filter(e, 6 * 0.5 / R) / 350)) * (0.35 + 0.65 * m) * 0.6 + 1.2 * m
    dedans, dehors = distance_transform_edt(cre) * R, distance_transform_edt(~cre) * R
    prof = np.where(cre, np.minimum(dedans * 1.5, 1.5 * T + 0.8) * (1 + 0.12 * bruit(6, 1, 4)), 0)
    z = z - prof + 0.8 * np.exp(-dehors / 1.15) * ~cre * m + 0.08 * bruit(5, 31) * m
    c = lin(HORS) + (lin(PIERRE) - lin(HORS)) * m[..., None]
    fond = lin(teinte("#4A403B", "#0C111C"))
    c = np.where(cre[..., None], fond * (1 - 0.25 * np.clip(dedans / 2, 0, 1))[..., None], c)
    grille(z.astype("f4"), R, matiere(attribut="Col", rugosite=1, brillant=0), c.reshape(-1, 3))
    return lambda x, y: map_coordinates(z, [(Y1 - np.asarray(y)) / R - 0.5, (np.asarray(x) - X0) / R - 0.5], order=1, mode="nearest")


_a = np.arange(6) * np.pi / 3
_c = np.c_[np.cos(_a), np.sin(_a)]
_cote = [t for k in range(6) for t in ((k, (k + 1) % 6, 6 + (k + 1) % 6), (k, 6 + (k + 1) % 6, 6 + k), (6 + k, 6 + (k + 1) % 6, 12))]
FORMES = {
    "pointe": (np.r_[np.c_[_c, np.zeros(6)], np.c_[_c, np.full(6, 0.74)], [[0.12, 0.05, 1]]], np.array(_cote)),
    "cube": (
        np.array([(x, y, z) for z in (0, 1) for x, y in ((-0.9, -0.9), (0.9, -0.9), (0.9, 0.9), (-0.9, 0.9))], float),
        np.array([(4, 5, 6), (4, 6, 7), (0, 1, 5), (0, 5, 4), (1, 2, 6), (1, 6, 5), (2, 3, 7), (2, 7, 6), (3, 0, 4), (3, 4, 7)]),
    ),
    "plaque": (np.r_[np.c_[_c, np.zeros(6)], np.c_[_c * 0.86, np.ones(6)], [[0, 0, 1]]], np.array(_cote)),
}


class Cristaux:
    def __init__(self):
        self.lots, self.rng = {}, np.random.default_rng(5)

    def poser(self, k, forme, P, r, L, incline, azimut):
        """P (n×3) : pieds ; r, L : rayon et longueur en km ; inclinaison et azimut en radians."""
        n, rng = len(P), self.rng
        if not n:
            return
        v0, f0 = FORMES[forme]
        v = v0[None] * np.stack([r, r, L], -1)[:, None]
        for angle, (i, j) in ((rng.uniform(0, 6.28, n), (0, 1)), (-np.asarray(incline), (0, 2)), (np.asarray(azimut), (0, 1))):
            c, s = np.cos(angle)[:, None], np.sin(angle)[:, None]
            v[..., i], v[..., j] = v[..., i] * c - v[..., j] * s, v[..., i] * s + v[..., j] * c
        v += P[:, None]
        # une teinte par face : les facettes se lisent même de loin
        t = (rng.random((n, 1)) * 0.75 + 0.25 * rng.random((n, len(f0))))[..., None]
        bas, haut = map(lin, CRISTAL[k])
        co = np.repeat((bas + (haut - bas) * t).reshape(-1, 3), 3, 0)
        self.lots.setdefault(k, []).append((v[:, f0].reshape(-1, 3), co))

    def dessiner(self):
        for k, l in self.lots.items():
            v, c = np.concatenate([a for a, _ in l]), np.concatenate([b for _, b in l])
            m = matiere(attribut="Col", rugosite={"plomb": 0.24, "metaux": 0.25, "charbon": 0.14, "fer": 0.32, "bauxite": 0.32}.get(k, 0.16), brillant=0.9 if k == "charbon" else 0.6, lueur={"uranium": teinte(0.13, 0.32)}.get(k, teinte(0, 0.16)))
            b = m.node_tree.nodes["Principled BSDF"].inputs
            if k in ("plomb", "metaux"):
                b["Metallic"].default_value = teinte(0.75, 0.45)
            if k in ("fluorine", "sel", "uranium", "cuivre") and not SOMBRE:
                b["Transmission Weight"].default_value = 0.35
                b["IOR"].default_value = 1.45
            # sommets propres à chaque face : une couleur nette par facette
            maillage(v, np.arange(len(v)).reshape(-1, 3), m, c)


def ciel():
    """Ciel en dégradé, clair au nord-ouest : les facettes y accrochent des reflets."""
    n = bpy.context.scene.world.node_tree
    tc, vm, cr = (n.nodes.new(x) for x in ("ShaderNodeTexCoord", "ShaderNodeVectorMath", "ShaderNodeValToRGB"))
    vm.operation = "DOT_PRODUCT"
    vm.inputs[1].default_value = (-0.55, 0.55, 0.63)
    n.links.new(tc.outputs["Generated"], vm.inputs[0])
    n.links.new(vm.outputs["Value"], cr.inputs[0])
    n.links.new(cr.outputs[0], n.nodes["Background"].inputs[0])
    e = cr.color_ramp.elements
    e[0].position, e[0].color = 0, (0.2, 0.2, 0.23, 1)
    e[1].position, e[1].color = 0.98, (1.9, 1.85, 1.75, 1)
    for p, c in ((0.35, 0.35), (0.62, 0.65), (0.72, 0.7), (0.80, 1.5)):
        e.new(p).color = (c, c * 0.99, c * 0.97, 1)


def druses(cr, tit, geos, alt):
    from shapely import STRtree
    from shapely.geometry import Point

    gx, gy = np.meshgrid(np.arange(X0, X1, PAS), np.arange(Y0, Y1, PAS))
    gx[::2] += PAS / 2
    P = np.c_[gx.ravel(), gy.ravel()] + np.random.default_rng(8).uniform(-0.33, 0.33, (gx.size, 2)) * PAS
    pi, ti = STRtree(geos).query([Point(p) for p in P], predicate="within")
    # là où des titres se recouvrent, le plus petit l'emporte (ils sont rangés du plus grand au plus petit)
    f = np.full(len(P), -1)
    np.maximum.at(f, pi, ti)
    P, f = P[f >= 0], f[f >= 0]
    seuls = np.setdiff1d(np.arange(len(geos)), f)
    P = np.r_[P, np.array([geos[j].representative_point().coords[0] for j in seuls]).reshape(-1, 2)]
    fam = np.array([tit[j][0] for j in np.r_[f, seuls].astype(int)])
    rng = np.random.default_rng(6)
    print(len(geos), "titres,", len(P), "druses")
    for i, k in enumerate(FAMILLES):
        q = P[fam == i]
        n, cube = len(q), k in CUBES
        for rep in (0, 1):
            p = q + rng.normal(0, 0.3 * PAS, (n, 2)) * rep
            r = T * rng.uniform(0.38, 0.68, n) * (0.6 if rep else 1)
            L = r * (rng.uniform(1.5, 2.2, n) if cube else rng.uniform(2.4, 4.2, n))
            cr.poser(k, "cube" if cube else "pointe", np.c_[p, alt(*p.T) - 0.3 * T], r, L, np.abs(rng.normal(0, 0.42, n)), rng.uniform(0, 6.28, n))


def uranium(cr, d, alt):
    f, rng = l93(), np.random.default_rng(7)
    for _, _, lon, lat, _, _, genre in d["uranium"]["rows"]:
        x, y = (v / 1e3 for v in f(lon, lat))
        z, n, t = float(alt([x], [y])[0]), 5, 1.25
        cr.poser("uranium", "pointe", np.tile([x, y, z - 0.3], (n, 1)), t * rng.uniform(0.6, 0.95, n), t * rng.uniform(2.6, 4.2, n), rng.uniform(0.15, 0.95, n), np.arange(n) * 1.257 + rng.uniform(0, 1))
        if genre >= 2:  # stockage de résidus
            n = 8
            a, e = np.arange(n) * 2.4, np.r_[0, np.full(n - 1, 4.0)]
            cr.poser("uranium", "plaque", np.c_[x + e * np.cos(a), y + e * np.sin(a), z + np.linspace(4.2, 1.2, n)], np.linspace(5.6, 3.8, n), np.full(n, 1.5), np.r_[0.12, np.full(n - 1, 0.45)], a)


def gerbes(cr, d, alt):
    f, c = l93(), {n: i for i, n in enumerate(d["secteurs"]["columns"])}
    for s in sorted(d["secteurs"]["rows"], key=lambda s: s[c["classe"]]):
        x, y = (v / 1e3 for v in f(s[c["lon"]], s[c["lat"]]))
        L = GERBE[s[c["classe"]]]
        n, r = 13 if L > 8 else 8, np.random.default_rng(int(x * 7 + y))
        inc = np.r_[0.12, 0.45 + 0.12 * r.random(5), 0.95 + 0.22 * r.random(n - 6)]
        az = np.arange(n) * 2.399 + r.uniform(0, 6)
        P = np.c_[x + 0.09 * L * np.sin(inc) * np.cos(az), y + 0.09 * L * np.sin(inc) * np.sin(az), np.full(n, float(alt([x], [y])[0]) - 0.6)]
        cr.poser(FAMILLES[s[c["famille"]]], "pointe", P, L * r.uniform(0.10, 0.15, n), L * np.r_[1.05, r.uniform(0.8, 1, n - 1)], inc, az)


def main():
    d = lire("mines.json")
    tit = contours(d)
    geos = [elargir(a, p) for _, a, p in tit]
    scene(28, ((1, 1, 1), teinte(0.62, 0.3)))
    ciel()
    soleil(318, 36, teinte(2.9, 2.2), 2.5, (1, 0.96, 0.9))
    alt, cr = roche(raster(geos)), Cristaux()
    druses(cr, tit, geos, alt)
    uranium(cr, d, alt)
    gerbes(cr, d, alt)
    cr.dessiner()
    tuiler(finir(rendre(INCL)), "mines")


if __name__ == "__main__":
    main()
