"""Radon : le sol des communes à potentiel significatif se soulève, le vrai relief dessus."""
import json

import numpy as np
from PIL import Image
from scipy.ndimage import distance_transform_edt, gaussian_filter

from base import TMP, X0, X1, Y0, Y1, lire, teinte, tuiler
from scene import HORS, finir, grille, lin, matiere, rendre, scene, soleil

R = 0.5
CLASSES = {1: (teinte("#F3ECDD", "#46536F"), 2.0), 2: (teinte("#EBB48A", "#C98A3E"), 6.5), 3: (teinte("#A3263F", "#B5284B"), 15.0)}


def main():
    from preparer import altitude

    cr = np.load(TMP / "communes.npy")[::2, ::2]
    codes = json.loads((TMP / "codes.json").read_text())
    v = lire("radon.json")["v"]
    k = np.array([0] + [v.get(c, 0) for c in codes[1:]])[cr]
    h, w = k.shape
    m = np.asarray(Image.open(TMP / "masque.png").resize((w, h), Image.BOX)).astype("f4") / 255
    # communes sans classe (contours fusionnés) et bord de mer : la classe de la case la plus proche
    ij = distance_transform_edt(k == 0, return_distances=False, return_indices=True)
    k = np.where(m > 0.5, k[tuple(ij)], 0)
    f = TMP / f"alt{R}.npy"
    if not f.exists():
        np.save(f, altitude(R))
    e = np.maximum(np.load(f), 0)
    rel = e / 1000 * 8 * (1 + 0.9 * np.exp(-gaussian_filter(e, 6) / 350))
    socle = np.choose(k, [0, *(CLASSES[i][1] for i in (1, 2, 3))]).astype("f4")
    Z = gaussian_filter(socle, 0.55) + rel * np.choose(k, [0.35, 1.0, 1.0, 1.12])
    C = np.stack([lin(HORS)] + [lin(CLASSES[i][0]) for i in (1, 2, 3)])[k]
    # tranche des socles : strates sombres là où la pente du socle est forte
    gy, gx = np.gradient(gaussian_filter(socle, 0.55), R)
    t = np.clip(np.hypot(gx, gy) / 9, 0, 1)[..., None] * 0.55
    # grain et modelé de la roche : les hauts plus clairs, les creux plus profonds
    grain = 1 + 0.22 * np.clip((rel - gaussian_filter(rel, 7)) / 2.2, -1, 1) + 0.05 * np.random.default_rng(2).normal(size=rel.shape)
    C = C * np.where(k > 1, grain, 1)[..., None]
    C = C * (1 - t) + lin("#4A0E1E") * t * (k[..., None] > 0)
    scene(24, ((0.86, 0.91, 1), 0.58))
    soleil(315, 34, 2.9, 3, (1, 0.95, 0.88))
    grille(Z, R, matiere(attribut="Col", rugosite=0.85, brillant=0.12), C.reshape(-1, 3))
    tuiler(finir(rendre(22)), "radon")


if __name__ == "__main__":
    main()
