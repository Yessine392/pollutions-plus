"""Tissage : le quadrillage des communes que lit la carte pour tisser ses fils (src/lib/tissuLayer.ts).

Pas de rendu : l'étoffe est dessinée en direct à tous les zooms. Une case de 562,5 m = un pixel, dont la couleur est
l'identifiant de la commune (src/lib/tableCommunes.ts) ; 0 : hors de France."""
import json

import numpy as np
from PIL import Image

from base import SORTIE, TMP

LARGE, HAUT = 2528, 2304  # multiples de 32 : la carte réunit les cases deux par deux, cinq fois
CASE = 0.5625  # km ; origine : le coin nord-ouest des rendus (X0, Y1)

codes = json.loads((TMP / "codes.json").read_text())
com = np.load(TMP / "communes.npy")  # cases de 250 m
ids = np.array([int(c.replace("2A", "200").replace("2B", "201")) if c else 0 for c in codes])
i = ((np.arange(HAUT) + 0.5) * CASE / 0.25).astype(int)
j = ((np.arange(LARGE) + 0.5) * CASE / 0.25).astype(int)
dedans = (i[:, None] < com.shape[0]) & (j[None] < com.shape[1])
g = np.where(dedans, ids[com[np.minimum(i, com.shape[0] - 1)][:, np.minimum(j, com.shape[1] - 1)]], 0)
f = SORTIE / "tissu.webp"
Image.fromarray(np.stack([g >> 16, (g >> 8) & 255, g & 255], -1).astype("u1")).save(f, lossless=True, quality=100, method=6)
print(f.name, f.stat().st_size // 1000, "ko,", len(np.unique(g)) - 1, "communes sur", len(codes) - 1)
