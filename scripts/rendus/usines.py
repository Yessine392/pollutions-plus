"""Objets des cartes « Poids » et « Vannes » de la vue Industrie : une planche d'images, ombre comprise.

Six cases : le volant de vanne, puis un poids de balance par polluant de l'air (même ordre que POIDS dans
src/lib/usines.ts). Le site les pose en direct à tous les zooms ; rien d'autre n'est calculé d'avance.
Une case couvre 3,2 rayons. PIED : distance du pied de l'objet au centre de sa case, en rayons (usines.ts)."""
import math

import numpy as np
from PIL import Image

import bpy
from base import SOMBRE, SORTIE, TMP, teinte
from scene import lin, maillage, matiere, scene, soleil

CASE = 256
INCL = 36
PIED = {"vanne": 0.15, "poids": 0.5}
RAYON = {"vanne": 0.85, "poids": 0.66}
COULEURS = ["#F2B632", "#D8683C", "#C9D3DB", "#4FA08A", "#4A4A57"]  # soufre, azote, solvants, ammoniac, particules


def tour(profil, n=72):
    """Solide de révolution ; un angle vif se répète, sinon l'ombrage arrondit le poids en bille."""
    p = np.array([q[:2] for q in profil for _ in range(2 if q[2:] else 1)])
    plein = np.abs(np.diff(p, axis=0)).sum(1) > 0  # sans face entre un point et son double : Blender lui donne une normale fausse
    a = np.arange(n) * 2 * np.pi / n
    v = np.stack([p[:, 0, None] * np.cos(a), p[:, 0, None] * np.sin(a), np.repeat(p[:, 1, None], n, 1)], -1).reshape(-1, 3)
    i = np.arange(len(p) * n).reshape(-1, n)
    j = np.roll(i, -1, 1)
    return v, np.stack([i[1:], j[1:], j[:-1], i[:-1]], -1)[plein].reshape(-1, 4)


H = 1.5
POIDS = [(0.01, H + 0.74), (0.2, H + 0.73), (0.33, H + 0.66), (0.38, H + 0.54), (0.34, H + 0.42), (0.22, H + 0.33), (0.17, H + 0.24)]
POIDS += [(*q, 1) for q in [(0.17, H + 0.03), (0.24, H + 0.03), (0.24, H), (0.62, H), (0.62, H - 0.05), (0.7, H - 0.05), (0.7, H), (0.93, H), (1, H - 0.07), (1, 0.36), (0.955, 0.34), (0.955, 0.27), (1, 0.25), (1, 0.03)]] + [(0.96, 0)]


def volant():
    """Couronne, quatre bras et moyeu, puis la tige et la bride qui le portent. Rayon 1."""
    z = 0.62
    a, b = np.meshgrid(np.arange(72) * 2 * np.pi / 72, np.arange(20) * 2 * np.pi / 20, indexing="ij")
    g = 0.15
    v = np.stack([(0.85 + g * np.cos(b)) * np.cos(a), (0.85 + g * np.cos(b)) * np.sin(a), z + g * np.sin(b)], -1).reshape(-1, 3)
    i = np.arange(72 * 20).reshape(72, 20)
    j = np.roll(i, -1, 0)
    rouge = [(v, np.stack([i, j, np.roll(j, -1, 1), np.roll(i, -1, 1)], -1).reshape(-1, 4))]
    rouge.append(tour([(0.01, z + 0.2), (0.16, z + 0.19), (0.24, z + 0.12), (0.26, z - 0.1, 1), (0.1, z - 0.12)], 40))
    for k in range(4):
        t = k * np.pi / 2 + 0.5
        u, w = np.array([np.cos(t), np.sin(t)]), np.array([-np.sin(t), np.cos(t)]) * 0.075
        q = [[*(u * r + w * s), h] for r in (0.12, 0.8) for s, h in ((-1, z - 0.07), (1, z - 0.07), (1, z + 0.08), (-1, z + 0.08))]
        rouge.append((np.array(q), np.array([[0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]])))
    acier = [tour([(0.1, z, 1), (0.1, 0.16, 1), (0.34, 0.16, 1), (0.34, 0.0)], 40)]
    return rouge, acier


def metal(couleur, rugosite=0.24, metallique=0.8, vernis=0.0):
    m = matiere(lin(couleur), rugosite=rugosite, brillant=0.5)
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Metallic"].default_value = metallique
    b.inputs["Coat Weight"].default_value = vernis
    b.inputs["Coat Roughness"].default_value = 0.08
    return m


def ciel():
    """Dégradé vertical avec une bande claire : de quoi se refléter dans le métal."""
    nt = bpy.context.scene.world.node_tree
    c, s, m, r = (nt.nodes.new(f"ShaderNode{n}") for n in ("TexCoord", "SeparateXYZ", "Math", "ValToRGB"))
    m.operation = "MULTIPLY_ADD"
    m.inputs[1].default_value = m.inputs[2].default_value = 0.5
    nt.links.new(c.outputs["Generated"], s.inputs[0])
    nt.links.new(s.outputs["Y"], m.inputs[0])
    nt.links.new(m.outputs[0], r.inputs[0])
    nt.links.new(r.outputs[0], nt.nodes["Background"].inputs[0])
    bas, haut = teinte(((0.5, 0.53, 0.58), (0.95, 0.98, 1.05)), ((0.2, 0.25, 0.36), (0.6, 0.72, 0.95)))
    e = r.color_ramp.elements
    e[0].color, e[1].color = (*bas, 1), (*haut, 1)
    for p, v in ((0.42, bas), (0.55, (1.25, 1.22, 1.15)), (0.7, haut)):
        e.new(p).color = (*v, 1)


def main():
    s = scene(96, ((1, 1, 1), teinte(0.85, 0.75)))
    ciel()
    soleil(318, 46, teinte(2.7, 2.4), 3, teinte((1, 0.95, 0.88), (0.88, 0.94, 1)))
    pas = 3.2
    maillage([(-60, -60, 0), (60, -60, 0), (60, 60, 0), (-60, 60, 0)], [(0, 1, 2, 3)], matiere((0.5, 0.5, 0.5), rugosite=1, brillant=0))
    bpy.context.scene.objects[-1].is_shadow_catcher = True
    rouge, acier = volant()
    en = lambda v, x, r, pied: v * r + [x, -pied, 0]
    for pieces, m in ((rouge, metal("#C8262B", 0.3, 0.25, 0.6)), (acier, metal("#7C8288", 0.3, 0.9))):
        for v, f in pieces:
            maillage(en(v, 0, RAYON["vanne"], PIED["vanne"]), f, m, lisse=len(f) > 4)
    v, f = tour(POIDS)
    for k, c in enumerate(COULEURS):
        maillage(en(v, (k + 1) * pas, RAYON["poids"], PIED["poids"]), f, metal(c), lisse=True)
    t = math.radians(INCL)
    n = len(COULEURS) + 1
    s.render.film_transparent = True
    s.render.image_settings.color_mode = "RGBA"
    s.render.resolution_x, s.render.resolution_y = CASE * n * 2, round(CASE * 2 * math.cos(t))
    cam = bpy.data.cameras.new("cam")
    cam.type, cam.sensor_fit, cam.ortho_scale, cam.clip_end = "ORTHO", "HORIZONTAL", pas * n, 200
    o = bpy.data.objects.new("cam", cam)
    bpy.context.collection.objects.link(o)
    s.camera = o
    o.rotation_euler = (t, 0, 0)
    o.location = ((n - 1) / 2 * pas, -math.sin(t) * 100, math.cos(t) * 100)
    s.render.filepath = str(TMP / "usines.png")
    bpy.ops.render.render(write_still=True)
    im = Image.open(s.render.filepath).convert("RGBa").resize((CASE * n, CASE), Image.LANCZOS)
    # la pénombre s'étend jusqu'au bord de la case, où elle dessinerait un carré : on la ramène à zéro avant
    t = np.abs((np.arange(CASE) + 0.5) / CASE * 2 - 1)
    bord = np.clip((0.97 - t) / 0.2, 0, 1)
    px = np.asarray(im, dtype=np.float32) * np.tile(np.minimum.outer(bord, bord), (1, n))[..., None]
    a = px[..., 3:]
    px *= np.clip((a / 255 - 0.07) / 0.93, 0, 1) / np.maximum(a / 255, 1e-3)
    im = Image.frombytes("RGBa", im.size, px.round().astype(np.uint8).tobytes()).convert("RGBA")
    sortie = SORTIE / f"objets-usines{'-sombre' if SOMBRE else ''}.webp"
    im.save(sortie, quality=90, method=6, alpha_quality=92)
    print(sortie.name, f"{sortie.stat().st_size / 1e3:.0f} Ko")


if __name__ == "__main__":
    main()
