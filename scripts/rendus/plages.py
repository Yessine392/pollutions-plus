"""Déchets des plages : ce que l'on compte sur 100 m de plage flotte au large, objet par objet.

Un objet vaut 20 déchets pour 100 m (médiane des relevés), soit la valeur seuil européenne : une plage en bon
état n'en aurait qu'un. Le genre des objets suit la composition des relevés. Chaque radeau est écarté vers le
large, jusqu'à la première place libre ; un cordage le relie à sa plage. `plages.json` garde la place de chaque
objet pour le survol, et `python plages.py objets` dessine la planche d'objets que le site affiche de près."""
import json
import math
import sys

import numpy as np
from PIL import Image
from scipy.ndimage import binary_opening, distance_transform_edt, gaussian_filter, label, map_coordinates, zoom
from scipy.optimize import linear_sum_assignment
from scipy.spatial import cKDTree

import bpy
from base import FOND, H, S, SOMBRE, SORTIE, TMP, W, X0, X1, Y0, Y1, bord, l93, lire, rgb, teinte, tuiler, wgs
from laisse import FAMILLES, POSES, pose, tube
from scene import lin, maillage, matiere, rendre, scene, sol, soleil

PART = 20  # déchets pour 100 m et par objet
TAILLE, ECART, INCL = 9.0, 9.4, 28  # km (diamètre d'un objet, distance entre deux objets), degrés
R = 0.5  # km par case des grilles de terre et de mer
CASE = 192  # pixels d'un objet dans la planche, qui couvre 1,6 fois son diamètre (ombre comprise)


def en(a, p):
    """Valeur d'une grille aux points p (km)."""
    return map_coordinates(a, [(Y1 - p[:, 1]) / R - 0.5, (p[:, 0] - X0) / R - 0.5], order=1, mode="nearest")


def terres():
    """Masques de la France et de toutes les terres, sans rivières ni lacs."""
    h, w = round((Y1 - Y0) / R), round((X1 - X0) / R)
    france = np.asarray(Image.open(TMP / "masque.png").convert("L").resize((w, h), Image.BOX)) > 127
    alt = np.load(TMP / f"alt{R}.npy")
    # la mer est l'étendue basse d'un seul tenant : les polders et les lacs n'en font pas partie
    zones, _ = label(binary_opening((alt <= 0.5) & ~france, iterations=4))
    mer = zones == np.bincount(zones[zones > 0]).argmax()
    mediterranee = zones == zones[round((Y1 - 6150) / R), round((950 - X0) / R)]
    mer = distance_transform_edt(~(mer | mediterranee)) <= 4.5  # l'ouverture avait rogné les bords
    mer |= distance_transform_edt(~france) * R < 6  # rades et golfes : Brest, Morbihan, Arcachon
    return france, france | ~(mer & (alt <= 0.5))


def placer(plages, a, n, terre):
    """Place des objets : (position en km, numéro de plage) ; chaque radeau reste au plus près de sa plage."""
    # estuaires et golfes étroits : pas de place pour un radeau
    clos = terre | (distance_transform_edt(distance_transform_edt(~terre) <= 14) > 14)
    dist = np.where(clos, -distance_transform_edt(clos), distance_transform_edt(~clos)) * R
    gy, gx = np.gradient(dist, R)
    vers = lambda p: np.c_[en(gx, p), -en(gy, p)]  # noqa: E731
    depart = a.copy()
    for _ in range(60):
        m = en(dist, depart) < 9
        depart[m] += vers(depart)[m] * 0.8
    # 1. les radeaux, disques qui se repoussent, puis s'échangent leurs places pour raccourcir les cordages
    rayon = np.sqrt(n) * ECART * 0.54 + ECART * 0.22
    c = depart.copy()
    for tour in range(1500):
        c += (depart - c) * 0.03
        v = c[:, None] - c[None]
        d = np.hypot(v[..., 0], v[..., 1]) + np.eye(len(c)) * 1e6
        manque = np.maximum(rayon[:, None] + rayon[None] - d, 0)
        poids = (n[None] / (n[:, None] + n[None]))[..., None]
        c += (v / d[..., None] * manque[..., None] * poids * 0.5).sum(1)
        if tour % 40 == 39 and tour < 1420:
            k = linear_sum_assignment(np.hypot(*(c[:, None] - depart[None]).transpose(2, 0, 1)) ** 1.3)
            c[k[1]] = c[k[0]]
        d, marge = en(dist, c), np.minimum(rayon * 0.8, 26)
        m = d < marge
        c[m] += (vers(c) * (marge - d)[:, None] * 0.5)[m]
    # 2. les objets d'un radeau
    g = np.repeat(np.arange(len(plages)), n)
    p = c[g] + np.random.default_rng(4).normal(0, 1, (len(g), 2)) * np.sqrt(n[g])[:, None] * 2.2
    for tour in range(900):
        p += (c[g] - p) * (0.02 if tour < 630 else 0.004)
        for _ in range(2):
            i, j = cKDTree(p).query_pairs(ECART * 1.75, output_type="ndarray").T
            v = p[i] - p[j]
            d = np.hypot(*v.T) + 1e-6
            voulu = np.where(g[i] == g[j], ECART, ECART * 1.5)
            k = d < voulu
            u = (v / d[:, None] * ((voulu - d) * 0.3)[:, None])[k]
            for x in (0, 1):
                p[:, x] += np.bincount(i[k], u[:, x], len(p)) - np.bincount(j[k], u[:, x], len(p))
        d = en(dist, p)
        m = d < 6.2
        p[m] += (vers(p) * np.clip(6.2 - d, 0, 6)[:, None])[m]
    return p, g


def garnir(plages, p, g, n):
    """Famille de chaque objet : la composition arrondie au plus fort reste, rangée d'un bout à l'autre du radeau."""
    famille = np.zeros(len(p), int)
    for i, parts in enumerate(plages):
        voulu = np.array([parts[f] for f in FAMILLES]) * n[i]
        q = np.floor(voulu).astype(int)
        q[np.argsort(-(voulu - q), kind="stable")[: n[i] - q.sum()]] += 1
        k = np.nonzero(g == i)[0]
        t = p[k] - p[k].mean(0)
        axe = np.linalg.svd(t, full_matrices=False)[2][0] if len(k) > 2 else np.array([1, 0])
        ordre = np.argsort(-q, kind="stable")
        famille[k[np.argsort(t @ axe)]] = np.repeat(ordre, q[ordre])
    return famille


def poser(p, famille, tirage, taille, z=0.0):
    """Objets au sol, réunis en deux maillages : mat et brillant."""
    modeles = {(f, k): pose(FAMILLES[f], k) for f in set(famille) for k in range(POSES)}
    for brillant, rugosite in ((0, 0.85), (1, 0.28)):
        s, f, c, n = [], [], [], 0
        for (x, y), i, k in zip(p, famille, tirage):
            for v, faces, couleur, b in modeles[i, k]:
                if b != brillant:
                    continue
                s.append(v * taille + [x, y, z])
                f.append(faces + n)
                c.append(np.broadcast_to(couleur, (len(v), 3)))
                n += len(v)
        maillage(np.concatenate(s), np.concatenate(f), matiere(attribut="Col", rugosite=rugosite, brillant=0.5 if brillant else 0.2), np.concatenate(c))


def lumiere():
    soleil(318, 40, teinte(2.9, 2.3), 4, teinte((1, 0.955, 0.89), (0.86, 0.92, 1)))


CIEL = teinte(((0.88, 0.94, 1), 0.62), ((0.55, 0.68, 1), 0.42))


def eau():
    """Matière de l'eau : couleur par sommet et petites vagues, en relief d'ombrage seulement."""
    m = matiere(attribut="Col", rugosite=0.32, brillant=teinte(0.35, 0.1))
    nt = m.node_tree
    place, etire, bruit, relief = (nt.nodes.new(f"ShaderNode{x}") for x in ("TexCoord", "Mapping", "TexNoise", "Bump"))
    etire.inputs["Scale"].default_value = (1, 2.1, 1)
    bruit.inputs["Scale"].default_value, bruit.inputs["Detail"].default_value, bruit.inputs["Distortion"].default_value = 0.16, 3, 0.6
    relief.inputs["Strength"].default_value, relief.inputs["Distance"].default_value = 0.55, 0.9
    nt.links.new(place.outputs["Object"], etire.inputs["Vector"])
    nt.links.new(etire.outputs[0], bruit.inputs["Vector"])
    nt.links.new(bruit.outputs[0], relief.inputs["Height"])
    nt.links.new(relief.outputs[0], nt.nodes["Principled BSDF"].inputs["Normal"])
    return m


def mer(terre):
    """Turquoise au bord, plus profonde au large, avec une frange d'écume."""
    d = gaussian_filter(np.where(terre, -distance_transform_edt(terre), distance_transform_edt(~terre)) * R, 1.1)
    bord_, moyen, fond = (lin(teinte(*c)) for c in (("#8FD0CC", "#1F6A7C"), ("#4FA6B4", "#114052"), ("#3A8CA2", "#0B2538")))
    c = bord_ + (moyen - bord_) * np.clip(d / 22, 0, 1)[..., None] ** 0.7
    c += (fond - c) * np.clip((d - 20) / 110, 0, 1)[..., None]
    bruit = gaussian_filter(np.random.default_rng(1).normal(0, 1, d.shape), 2.4)
    bruit /= bruit.std()
    ecume = np.exp(-(((d - 1 - 0.5 * bruit) / 0.75) ** 2)) + 0.45 * np.exp(-(((d - 4.2 - 0.9 * bruit) / 0.5) ** 2)) * (bruit > -0.3)
    c += (lin(teinte("#FFFFFF", "#8FB9C4")) - c) * (np.clip(ecume, 0, 1) * 0.85)[..., None]
    h, w = d.shape
    x, y = np.meshgrid(X0 + R * (np.arange(w) + 0.5), Y1 - R * (np.arange(h) + 0.5))
    i = np.arange(h * w, dtype="i4").reshape(h, w)
    f = np.stack([i[:-1, :-1], i[1:, :-1], i[1:, 1:], i[:-1, 1:]], -1).reshape(-1, 4)
    f = f[(d.ravel()[f] > -0.6).any(1)]
    maillage(np.stack([x, y, np.full_like(d, 0.12)], -1).reshape(-1, 3), f, eau(), c.reshape(-1, 3), lisse=True)


def fondu(im, france, terre):
    """La mer colorée s'efface loin des côtes françaises : papier en clair, transparence en foncé."""
    im = im.astype("f4") / 255
    pas = 8  # cases de 4 km
    loin = distance_transform_edt(~france[::pas, ::pas]) * pas * R
    t = np.clip((loin - 112) / 78, 0, 1)
    a = np.clip(zoom(1 - t * t * (3 - 2 * t), (H / t.shape[0], W / t.shape[1]), order=1), 0, 1)
    a = (a * bord())[..., None]
    # les plaines voisines prennent la couleur exacte du fond de la carte
    alt = np.load(TMP / f"alt{R}.npy")
    plat = distance_transform_edt(terre & ~france & (alt < 60) & (alt > 1)) > 4
    v, u = np.nonzero(plat)
    ref = np.median(im[(v * R * S).astype(int), (u * R * S).astype(int)], 0)
    fond = rgb(FOND)
    if SOMBRE:
        im = np.concatenate([np.clip((im - ref) / (1 - ref) * (1 - fond) + fond, 0, 1), a], -1)
    else:
        im = np.clip(im * fond / ref, 0, 1) * a + fond * (1 - a)
    return (im * 255 + 0.5).astype("u1")


def planche():
    """Les dix objets et leurs tirages, ombre comprise, sur fond transparent : une colonne par famille."""
    s = scene(40, CIEL)
    lumiere()
    pas = 1.6
    x, y = np.meshgrid(np.arange(len(FAMILLES)) * pas, -np.arange(POSES) * pas)
    maillage([(-40, -40, 0), (40, -40, 0), (40, 40, 0), (-40, 40, 0)], [(0, 1, 2, 3)], matiere((0.5, 0.5, 0.5), rugosite=1, brillant=0))
    bpy.context.scene.objects[-1].is_shadow_catcher = True
    poser(np.c_[x.ravel(), y.ravel()], np.tile(np.arange(len(FAMILLES)), POSES), np.repeat(np.arange(POSES), len(FAMILLES)), 1.0)
    t = math.radians(INCL)
    w, h = CASE * len(FAMILLES), CASE * POSES
    s.render.film_transparent = True
    s.render.image_settings.color_mode = "RGBA"
    s.render.resolution_x, s.render.resolution_y = w * 2, round(h * 2 * math.cos(t))
    cam = bpy.data.cameras.new("cam")
    cam.type, cam.sensor_fit, cam.ortho_scale, cam.clip_end = "ORTHO", "HORIZONTAL", pas * len(FAMILLES), 200
    o = bpy.data.objects.new("cam", cam)
    bpy.context.collection.objects.link(o)
    s.camera = o
    o.rotation_euler = (t, 0, 0)
    o.location = ((len(FAMILLES) - 1) / 2 * pas, -(POSES - 1) / 2 * pas - math.sin(t) * 100, math.cos(t) * 100)
    f = str(TMP / "planche.png")
    s.render.filepath = f
    bpy.ops.render.render(write_still=True)
    im = Image.open(f).convert("RGBa").resize((w, h), Image.LANCZOS).convert("RGBA")
    sortie = SORTIE / f"objets-plages{'-sombre' if SOMBRE else ''}.webp"
    im.save(sortie, quality=86, method=6, alpha_quality=90)
    print(sortie.name, f"{sortie.stat().st_size / 1e3:.0f} Ko")


def main():
    d = lire("plages.json")
    plages = [dict(zip(d["columns"], r)) for r in d["rows"]]
    a = np.stack(l93()([p["lon"] for p in plages], [p["lat"] for p in plages]), 1) / 1e3
    n = np.array([max(1, round(p["mediane"] / PART)) for p in plages])
    france, terre = terres()
    p, g = placer(plages, a, n, terre)
    famille = garnir([dict(zip(d["categories"], x["parts"])) for x in plages], p, g, n)
    tirage = np.random.default_rng(2).integers(0, POSES, len(p))
    proche = np.array([np.nonzero(g == i)[0][np.hypot(*(p[g == i] - a[i]).T).argmin()] for i in range(len(plages))])
    print(len(p), "objets ; cordage, médiane / max km", np.percentile(np.hypot(*(p[proche] - a).T), (50, 100)).round(1))

    # vers où est le large, vu de chaque plage : de près, les objets s'y déploient en éventail
    dist = gaussian_filter(np.where(terre, -distance_transform_edt(terre), distance_transform_edt(~terre)) * R, 5)
    gy, gx = np.gradient(dist)
    large = np.degrees(np.arctan2(-en(gy, a), en(gx, a))).round().astype(int)
    lon, lat = wgs()(p[:, 0] * 1e3, p[:, 1] * 1e3)
    ordre = np.argsort(-p[:, 1])
    if not SOMBRE:
        (SORTIE / "plages.json").write_text(json.dumps({
            "part": PART,
            "objet_km": TAILLE,
            "familles": FAMILLES,
            "annees": d["annees"],
            "plages": [[x["code"], x["nom"], x["commune"], x["mediane"], int(t)] for x, t in zip(plages, large)],
            "colonnes": ["plage", "famille", "pose", "lon", "lat"],
            "rows": [[int(g[i]), int(famille[i]), int(tirage[i]), round(lon[i], 4), round(lat[i], 4)] for i in ordre],
        }, ensure_ascii=False, separators=(",", ":")))
    if "places" in sys.argv:  # les places seules, sans calculer l'image
        return apercu(terre, a, p, g, famille)
    scene(24, CIEL)
    lumiere()
    alt = sol(R, teinte("#F1E8D6", "#46536F"))
    mer(terre)
    for i, k in enumerate(proche):
        t = np.linspace(0, 1, 24)[:, None]
        q = a[i] + (p[k] - a[i]) * t
        v = p[k] - a[i]
        q += np.c_[-v[1], v[0]] * 0.05 * np.sin(t * math.pi)  # un peu de mou
        s, f = tube(np.c_[q, np.maximum(alt(q[:, 0], q[:, 1]), 0.12) + 0.5], 0.42, 6)
        maillage(s, f, matiere(lin(teinte("#FFFDF6", "#C9D6E4")), rugosite=0.9, brillant=0))
    poser(p, famille, tirage, TAILLE, 0.1)
    tuiler(fondu(rendre(INCL), france, terre), "plages")


def apercu(terre, a, p, g, famille):
    from PIL import ImageDraw

    im = Image.fromarray(np.where(terre[..., None], (232, 220, 190), (120, 180, 195)).astype("u1"))
    dr = ImageDraw.Draw(im)
    couleurs = ["#FF8A18", "#2F78F2", "#FFFFFF", "#FFC908", "#E3172F", "#7FD43A", "#D98324", "#FF4FA3", "#0A7A52", "#7B6157"]
    e = lambda q: ((q[0] - X0) / R, (Y1 - q[1]) / R)  # noqa: E731
    for i in range(len(a)):
        dr.line([e(a[i]), e(p[g == i][np.hypot(*(p[g == i] - a[i]).T).argmin()])], fill="black", width=2)
    for q, f in zip(p, famille):
        x, y = e(q)
        dr.ellipse([x - 9, y - 9, x + 9, y + 9], fill=couleurs[f], outline="black")
    im.save(TMP / "apercu.png")


if __name__ == "__main__":
    planche() if "objets" in sys.argv else main()
