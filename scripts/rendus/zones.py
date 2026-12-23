"""Zones vulnérables aux nitrates : le sol classé se soulève comme une motte labourée.

Les sillons sont un motif, pas une donnée ; leur sens change d'une commune à l'autre."""
import json
import math

import numpy as np
from PIL import Image, ImageDraw
from scipy.ndimage import distance_transform_edt, gaussian_filter

from base import DATA, TMP, X0, X1, Y0, Y1, l93, teinte, tuiler
from scene import HORS, PAYS, finir, grille, lin, matiere, rendre, scene, soleil

R = 0.4


def zones(h, w):
    T, k = l93(), 2
    im = Image.new("L", (w * k, h * k), 0)
    d = ImageDraw.Draw(im)
    for f in json.loads((DATA / "nitrates_zv.json").read_text())["features"]:
        g = f["geometry"]
        for p in g["coordinates"] if g["type"] == "MultiPolygon" else [g["coordinates"]]:
            for n, c in enumerate(p):
                x, y = T(*np.array(c)[:, :2].T)
                d.polygon(list(zip((x / 1e3 - X0) / R * k, (Y1 - y / 1e3) / R * k)), fill=0 if n else 255)
    return np.asarray(im.resize((w, h), Image.BOX)).astype("f4") / 255


def main():
    from preparer import altitude

    h, w = round((Y1 - Y0) / R), round((X1 - X0) / R)
    m = np.asarray(Image.open(TMP / "masque.png").resize((w, h), Image.BOX)).astype("f4") / 255
    zv = (gaussian_filter(zones(h, w), 1.6) > 0.5) & (m > 0.5)
    f = TMP / f"alt{R}.npy"
    if not f.exists():
        np.save(f, altitude(R))
    e = np.maximum(np.load(f), 0)
    rel = e / 1000 * 8 * (1 + 0.9 * np.exp(-gaussian_filter(e, 6) / 350))
    cr = np.asarray(Image.fromarray(np.load(TMP / "communes.npy")).resize((w, h), Image.NEAREST))
    ij = distance_transform_edt(cr == 0, return_distances=False, return_indices=True)
    cr = cr[tuple(ij)]
    # parcelles : une orientation et une teinte par commune
    al = np.random.default_rng(7)
    ang, ton = al.uniform(0, math.pi, cr.max() + 1)[cr], al.uniform(0, 1, cr.max() + 1)[cr]
    yy, xx = np.mgrid[0:h, 0:w] * R
    sillon = 0.5 + 0.5 * np.cos((xx * np.cos(ang) + yy * np.sin(ang)) * 2 * math.pi / 2.0)
    socle = gaussian_filter(zv.astype("f4"), 0.8) * 11
    Z = socle + rel * (0.35 + 0.65 * (m > 0.5)) + 1.2 * m + sillon * 0.75 * zv
    C = lin(HORS) + (lin(PAYS) - lin(HORS)) * m[..., None]
    # une seule couleur : des teintes différentes se liraient comme des cultures, que la donnée ne dit pas
    champ = lin(teinte("#C9A24C", "#A67F3A")) * ((teinte(0.70, 0.55) + teinte(0.36, 0.62) * sillon) * (0.93 + 0.14 * ton))[..., None]
    C = np.where(zv[..., None], champ, C)
    gy, gx = np.gradient(socle, R)
    t = np.clip(np.hypot(gx, gy) / 7, 0, 1)[..., None] * 0.75
    C = C * (1 - t) + lin("#5A3418") * t
    scene(24, ((0.86, 0.91, 1), 0.52))
    soleil(315, 34, 2.7, 3, (1, 0.95, 0.88))
    grille(Z, R, matiere(attribut="Col", rugosite=0.9, brillant=0.08), C.reshape(-1, 3))
    tuiler(finir(rendre(22)), "zones")


if __name__ == "__main__":
    main()
