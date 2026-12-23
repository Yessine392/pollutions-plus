"""Petites aides pour Blender (module bpy), sans interface."""
import math

import bpy
import numpy as np

from base import H, S, TMP, W, X0, X1, Y0, Y1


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


def grille(Z, r, m):
    h, w = Z.shape
    xx, yy = np.meshgrid(X0 + r * (np.arange(w) + 0.5), Y1 - r * (np.arange(h) + 0.5))
    i = np.arange(h * w, dtype="i4").reshape(h, w)
    f = np.stack([i[:-1, :-1], i[1:, :-1], i[1:, 1:], i[:-1, 1:]], -1).reshape(-1, 4)
    maillage(np.stack([xx, yy, Z], -1).reshape(-1, 3), f, m, lisse=True)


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
