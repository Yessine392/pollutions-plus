"""Petites aides pour Blender (module bpy), sans interface."""
import math

import bpy
import numpy as np

from base import H, S, TMP, W, X0, X1, Y0, Y1, teinte


def lin(h):
    c = np.array([int(h[i : i + 2], 16) for i in (1, 3, 5)]) / 255
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def scene(echantillons=64, ciel=((0.86, 0.91, 1), 0.6)):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    s = bpy.context.scene
    s.render.engine = "CYCLES"
    s.cycles.device = "CPU"
    s.cycles.samples = echantillons
    s.cycles.use_denoising = True
    s.cycles.denoiser = "OPENIMAGEDENOISE"
    s.cycles.max_bounces, s.cycles.diffuse_bounces = 5, 3
    s.cycles.use_adaptive_sampling, s.cycles.adaptive_threshold = True, 0.03
    s.render.resolution_percentage = 100
    s.render.use_persistent_data = True
    s.view_settings.view_transform = "Standard"
    s.render.image_settings.file_format = "PNG"
    w = bpy.data.worlds.new("ciel")
    s.world = w
    w.use_nodes = True
    b = w.node_tree.nodes["Background"]
    b.inputs[0].default_value = (*ciel[0], 1)
    b.inputs[1].default_value = ciel[1]
    return s


def soleil(azimut, hauteur, force, angle=3, couleur=(1, 1, 1)):
    l = bpy.data.lights.new("soleil", "SUN")
    l.energy, l.angle, l.color = force, math.radians(angle), couleur
    o = bpy.data.objects.new("soleil", l)
    bpy.context.collection.objects.link(o)
    o.rotation_euler = (math.radians(90 - hauteur), 0, math.radians(180 - azimut))


def matiere(couleur=None, attribut=None, rugosite=0.8, brillant=0.2, lueur=0.0):
    """`lueur` : la matière éclaire de sa propre couleur, dosée sommet par sommet par le canal alpha."""
    m = bpy.data.materials.new("m")
    m.use_nodes = True
    nt = m.node_tree
    b = nt.nodes["Principled BSDF"]
    b.inputs["Roughness"].default_value = rugosite
    b.inputs["Specular IOR Level"].default_value = brillant
    if couleur is not None:
        b.inputs["Base Color"].default_value = (*couleur, 1)
    if attribut:
        a = nt.nodes.new("ShaderNodeAttribute")
        a.attribute_name = attribut
        nt.links.new(a.outputs["Color"], b.inputs["Base Color"])
        if lueur:
            f = nt.nodes.new("ShaderNodeMath")
            f.operation = "MULTIPLY"
            f.inputs[1].default_value = lueur
            nt.links.new(a.outputs["Alpha"], f.inputs[0])
            nt.links.new(f.outputs[0], b.inputs["Emission Strength"])
            nt.links.new(a.outputs["Color"], b.inputs["Emission Color"])
    return m


def maillage(v, f, m, couleur=None, lisse=False):
    me = bpy.data.meshes.new("o")
    v, f = np.asarray(v, "f4"), np.asarray(f, "i4")
    k = f.shape[1]
    me.vertices.add(len(v))
    me.vertices.foreach_set("co", v.ravel())
    me.loops.add(f.size)
    me.loops.foreach_set("vertex_index", f.ravel())
    me.polygons.add(len(f))
    me.polygons.foreach_set("loop_start", np.arange(0, f.size, k, dtype="i4"))
    if lisse:
        me.polygons.foreach_set("use_smooth", np.ones(len(f), bool))
    me.update(calc_edges=True)
    if couleur is not None:
        a = me.color_attributes.new("Col", "FLOAT_COLOR", "POINT")
        c = np.ones((len(couleur), 4), "f4")
        c[:, : couleur.shape[1]] = couleur
        a.data.foreach_set("color", c.ravel())
    me.materials.append(m)
    o = bpy.data.objects.new("o", me)
    bpy.context.collection.objects.link(o)
    return o


def grille(Z, r, m, couleur=None):
    h, w = Z.shape
    xx, yy = np.meshgrid(X0 + r * (np.arange(w) + 0.5), Y1 - r * (np.arange(h) + 0.5))
    i = np.arange(h * w, dtype="i4").reshape(h, w)
    f = np.stack([i[:-1, :-1], i[1:, :-1], i[1:, 1:], i[:-1, 1:]], -1).reshape(-1, 4)
    maillage(np.stack([xx, yy, Z], -1).reshape(-1, 3), f, m, couleur, lisse=True)


def rendre(inclinaison=0.0, morceaux=2, recouvre=24, transparent=False):
    """Vue orthographique du cadre entier, en `morceaux`² rendus raccordés.

    Caméra inclinée puis image étirée d'autant : le sol reste à sa place exacte sur la carte, seuls les
    volumes se couchent vers le nord (décalage = hauteur × tan(inclinaison)).
    transparent : image RGBA, vide là où il n'y a pas de volume."""
    from PIL import Image

    sc = bpy.context.scene
    t = math.radians(inclinaison)
    Hc = round(H * math.cos(t))  # lignes rendues avant étirement
    out = np.zeros((Hc, W, 4 if transparent else 3), "u1")
    sc.render.film_transparent = transparent
    sc.render.image_settings.color_mode = "RGBA" if transparent else "RGB"
    cam = bpy.data.cameras.new("cam")
    cam.type = "ORTHO"
    cam.sensor_fit = "HORIZONTAL"
    cam.clip_end = 6000
    o = bpy.data.objects.new("cam", cam)
    bpy.context.collection.objects.link(o)
    sc.camera = o
    o.rotation_euler = (t, 0, 0)
    haut = np.array([0, math.cos(t), math.sin(t)])
    arriere = np.array([0, -math.sin(t), math.cos(t)])
    centre = np.array([(X0 + X1) / 2, (Y0 + Y1) / 2, 0])
    for a in range(morceaux):
        for b in range(morceaux):
            x0, x1 = W * a // morceaux, W * (a + 1) // morceaux
            y0, y1 = Hc * b // morceaux, Hc * (b + 1) // morceaux
            gx0, gx1 = max(0, x0 - recouvre), min(W, x1 + recouvre)
            gy0, gy1 = max(0, y0 - recouvre), min(Hc, y1 + recouvre)
            sc.render.resolution_x, sc.render.resolution_y = gx1 - gx0, gy1 - gy0
            cam.ortho_scale = (gx1 - gx0) / S
            dx, dy = ((gx0 + gx1) / 2 - W / 2) / S, (Hc / 2 - (gy0 + gy1) / 2) / S
            o.location = tuple(centre + np.array([dx, 0, 0]) + haut * dy + arriere * 2500)
            f = str(TMP / f"morceau_{a}{b}.png")
            sc.render.filepath = f
            bpy.ops.render.render(write_still=True)
            im = np.asarray(Image.open(f).convert("RGBA" if transparent else "RGB"))
            out[y0:y1, x0:x1] = im[y0 - gy0 : y1 - gy0, x0 - gx0 : x1 - gx0]
    return np.asarray(Image.fromarray(out).resize((W, H), Image.LANCZOS)) if Hc != H else out


def peindre(m, fichier):
    """Étale une image RGBA du cadre par-dessus la couleur d'une matière."""
    nt = m.node_tree
    base = nt.nodes["Principled BSDF"].inputs["Base Color"]
    place, cadre, image, mix = (nt.nodes.new(n) for n in ("ShaderNodeTexCoord", "ShaderNodeMapping", "ShaderNodeTexImage", "ShaderNodeMix"))
    cadre.inputs["Location"].default_value = (-X0 / (X1 - X0), -Y0 / (Y1 - Y0), 0)
    cadre.inputs["Scale"].default_value = (1 / (X1 - X0), 1 / (Y1 - Y0), 1)
    image.image, image.extension = bpy.data.images.load(str(fichier)), "EXTEND"
    mix.data_type = "RGBA"
    avant = base.links[0].from_socket
    entree = {e.identifier: e for e in mix.inputs}
    nt.links.new(place.outputs["Object"], cadre.inputs[0])
    nt.links.new(cadre.outputs[0], image.inputs[0])
    nt.links.new(image.outputs["Alpha"], entree["Factor_Float"])
    nt.links.new(avant, entree["A_Color"])
    nt.links.new(image.outputs["Color"], entree["B_Color"])
    nt.links.new({s.identifier: s for s in mix.outputs}["Result_Color"], base)


PAYS, HORS = teinte("#F0ECE2", "#46536F"), teinte("#E9E5DC", "#1B2336")


def sol(r=0.5, pays=PAYS, hors=HORS, force=1.0, peint=None):
    """Le pays en relief d'argile claire, voisins aplatis, mer unie : le plancher des objets posés dessus.

    `peint` : image RGBA du cadre entier, étalée sur le relief (rivières...).
    Renvoie une fonction (x, y) → altitude de la scène, pour y poser les objets."""
    from PIL import Image
    from scipy.ndimage import gaussian_filter, map_coordinates

    from preparer import altitude

    f = TMP / f"alt{r}.npy"
    if not f.exists():
        np.save(f, altitude(r))
    e = np.maximum(np.load(f), 0)
    h, w = e.shape
    m = np.asarray(Image.open(TMP / "masque.png").resize((w, h), Image.BOX)).astype("f4") / 255
    z = e / 1000 * 9 * (1 + 0.9 * np.exp(-gaussian_filter(e, 6) / 350)) * (0.35 + 0.65 * m) * force + 1.2 * m
    c = lin(hors) + (lin(pays) - lin(hors)) * m[..., None]
    mat = matiere(attribut="Col", rugosite=1, brillant=0)
    if peint is not None:
        peindre(mat, peint)
    grille(z, r, mat, c.reshape(-1, 3))
    return lambda x, y: map_coordinates(z, [(Y1 - np.asarray(y)) / r - 0.5, (np.asarray(x) - X0) / r - 0.5], order=1, mode="nearest")


def copies(v, f, x, y, z, ech, couleur, m, lisse=False):
    """Une même forme (sommets v, faces f) répétée : position, échelle (n×3 ou n) et couleur par exemplaire."""
    v, f, ech = np.asarray(v, "f4"), np.asarray(f, "i4"), np.asarray(ech, "f4")
    if ech.ndim == 1:
        ech = np.repeat(ech[:, None], 3, 1)
    n = len(x)
    V = v[None] * ech[:, None] + np.stack([x, y, z], -1)[:, None]
    F = f[None] + (np.arange(n) * len(v))[:, None, None]
    maillage(V.reshape(-1, 3), F.reshape(-1, f.shape[1]), m, np.repeat(couleur, len(v), 0), lisse)


def plaque(XX, YY, Z, C, m, garde, fond, couleur_tranche):
    """Le pays en plaque épaisse, posée sur une mer invisible qui ne reçoit que son ombre (rendu transparent).

    Z, C : altitude et couleur de chaque sommet de la grille ; garde : sommets à conserver."""
    i = np.arange(Z.size, dtype="i4").reshape(Z.shape)
    f = np.stack([i[:-1, :-1], i[1:, :-1], i[1:, 1:], i[:-1, 1:]], -1).reshape(-1, 4)
    f = f[garde.ravel()[f].all(1)]
    g, f2 = np.unique(f, return_inverse=True)
    P = np.stack([XX, YY, Z], -1).reshape(-1, 3)
    maillage(P[g], f2.reshape(-1, 4), m, C.reshape(-1, C.shape[-1])[g], lisse=True)
    # la tranche : ses arêtes sont celles qui n'appartiennent qu'à une maille
    a = np.concatenate([f[:, [k, (k + 1) % 4]] for k in range(4)])
    _, un, nb = np.unique(np.sort(a, 1) @ np.array([Z.size, 1], "i8"), return_index=True, return_counts=True)
    haut = P[a[un[nb == 1]]]
    bas = haut.copy()
    bas[..., 2] = fond
    V = np.stack([haut[:, 0], bas[:, 0], bas[:, 1], haut[:, 1]], 1).reshape(-1, 3)
    maillage(V, np.arange(len(V)).reshape(-1, 4), matiere(couleur_tranche, rugosite=1, brillant=0))
    b = 2500
    mer = maillage([(X0 - b, Y0 - b, fond), (X1 + b, Y0 - b, fond), (X1 + b, Y1 + b, fond), (X0 - b, Y1 + b, fond)], [(0, 1, 2, 3)], matiere((0.8, 0.8, 0.8), rugosite=1, brillant=0))
    mer.is_shadow_catcher = True


def detourer(im, seuil=9):
    """Efface l'ombre imperceptible qui, sinon, dessinerait en mer le cadre de l'image."""
    a = im[..., 3].astype("f4")
    return np.dstack([im[..., :3], (np.clip((a - seuil) / (255 - seuil), 0, 1) * 255 + 0.5).astype("u1")])


def boule(n=16, k=10):
    """Sphère unité en quadrilatères."""
    a, b = np.meshgrid(np.arange(n) * 2 * np.pi / n, np.linspace(0.02, np.pi - 0.02, k), indexing="ij")
    v = np.stack([np.cos(a) * np.sin(b), np.sin(a) * np.sin(b), np.cos(b)], -1).reshape(-1, 3)
    i = np.arange(n * k).reshape(n, k)
    j = np.roll(i, -1, 0)
    return v, np.stack([i[:, :-1], i[:, 1:], j[:, 1:], j[:, :-1]], -1).reshape(-1, 4)


def finir(im, fond=None, marge=70.0):
    """Rendu brut → image prête à découper : la mer prend la couleur exacte de la carte.

    Fond clair : les bords se fondent dans le papier. Fond foncé : l'image s'efface à distance du pays.
    `fond` : couleur unie imposée, pour un rendu opaque sur les deux thèmes (billes.py)."""
    from PIL import Image
    from scipy.ndimage import distance_transform_edt, zoom

    from base import FOND, SOMBRE, bord, rgb

    im = im.astype("f4") / 255
    ref = np.median(im[: int(40 * S), : int(200 * S)].reshape(-1, 3), 0)
    e = bord(marge)[..., None]
    if SOMBRE and not fond:  # on décale le bas de l'échelle : une division éteindrait aussi les couleurs
        h, w = (round((b - a) / 4) for a, b in ((Y0, Y1), (X0, X1)))  # cases de 4 km
        pays = np.asarray(Image.open(TMP / "masque.png").resize((w, h), Image.BOX)) > 100
        t = np.clip((distance_transform_edt(~pays) * 4 - 85) / 90, 0, 1)
        a = np.clip(zoom(1 - t * t * (3 - 2 * t), (H / h, W / w), order=1), 0, 1)[..., None] * e
        im = np.concatenate([np.clip((im - ref) / (1 - ref) * (1 - rgb(FOND)) + rgb(FOND), 0, 1), a], -1)
    else:
        im = np.clip(im * rgb(fond or FOND) / ref, 0, 1) * e + rgb(fond or FOND) * (1 - e)
    return (im * 255 + 0.5).astype("u1")
