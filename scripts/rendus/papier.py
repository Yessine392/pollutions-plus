"""Le fond papier de toutes les vues : relief d'argile, terre crème, mer grège, voisins en retrait."""
import sys

import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter as flou
from scipy.ndimage import zoom

from base import H, NUIT, PAPIER, S, TMP, W, fondre, rgb, tuiler

TERRE = "#FAF7EF"


def relief_et_masque():
    from preparer import altitude

    r = np.asarray(Image.open(TMP / "relief.png").convert("L").resize((W, H), Image.LANCZOS)).astype("f4") / 255
    m = np.asarray(Image.open(TMP / "masque.png").resize((W, H), Image.LANCZOS)).astype("f4") / 255
    # détail fin : ombrage direct d'une altitude deux fois plus serrée, dont on ne garde que les hautes fréquences
    f = TMP / "fin.npy"
    if not f.exists():
        e = np.maximum(altitude(0.25, 10), 0)
        gy, gx = np.gradient(e / 1000 * 11, 0.25)
        n = (gx * 0.55 - gy * 0.55 + 0.62) / np.sqrt(1 + gx * gx + gy * gy)
        np.save(f, (n - flou(n, 6)).astype("f4"))
    fin = zoom(np.load(f), (H / np.load(f).shape[0], W / np.load(f).shape[1]), order=1)[:H, :W]
    return np.clip(r / np.median(r[m > 0.9]), 0, 1.22) * (1 + 0.32 * np.clip(fin, -0.6, 0.6)), m


def papier(rel, m, terre=TERRE, mer=PAPIER, k=1.25, voisins=0.42):
    """Assemble le fond ; k : force du relief dans le pays, voisins : en dehors."""
    dedans = np.clip(1 - (1 - rel) * k, 0, 1.06)[..., None]
    dehors = np.clip(1 - (1 - rel) * voisins, 0, 1.03)[..., None]
    a = rgb(mer) * dehors * (1 - m[..., None]) + rgb(terre) * dedans * m[..., None]
    # la feuille posée sur la table : ombre douce au sud-est, filet au bord
    d = round(1.1 * S)
    ombre = np.clip(np.roll(flou(m, 1.6 * S), (d, d), (0, 1)) - m, 0, 1)
    a *= (1 - 0.30 * ombre)[..., None]
    return a


if __name__ == "__main__":
    rel, m = relief_et_masque()
    a = np.clip(fondre(papier(rel, m), PAPIER), 0, 1)
    Image.fromarray((a * 255 + 0.5).astype("u1")).save(TMP / "papier.png")
    tuiler((a * 255 + 0.5).astype("u1"), "papier")
