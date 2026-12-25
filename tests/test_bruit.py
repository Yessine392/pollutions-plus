"""Carte du bruit vue de loin : la couleur d'un point (scripts/bruit_loin.py)."""
import json
import os
import sys
import unittest

RACINE = os.path.join(os.path.dirname(__file__), "..")
sys.path.insert(0, os.path.join(RACINE, "scripts"))
try:
    import numpy as np
    import bruit_loin as b
except ImportError:  # numpy, pillow et shapely ne sont installés que pour la collecte
    b = None


@unittest.skipIf(b is None, "numpy, pillow ou shapely absent")
class Loin(unittest.TestCase):
    def route(self, *largeurs):
        """Route verticale : largeur de chaque bande, de la plus faible à la plus forte, en points de 100 m environ."""
        parts = np.zeros((5, 64, 64), np.uint8)
        for i, l in enumerate(largeurs):
            parts[:, :, 32 : 32 + l] = 0
            parts[i, :, 32 : 32 + l] = b.FIN * b.FIN
        return parts

    def test_une_chaussee_bruyante_ne_suffit_pas(self):
        parts = self.route(4, 2)
        parts[1, :, 32:34] -= 2
        parts[4, :, 32:34] = 2  # plus de 75 dB sur un huitième de deux points : la chaussée seule
        c = b.classer(parts)
        self.assertGreater(c[20:40].max(), 0)
        self.assertLess(c[20:40].max(), 5)

    def test_une_autoroute_large_garde_son_niveau(self):
        self.assertEqual(b.classer(self.route(6, 5, 4, 3, 2))[32, 32], 5)

    def test_reduire_ne_garde_pas_la_plus_forte(self):
        self.assertEqual(b.reduire(np.array([[1, 5], [2, 0]], np.uint8))[0, 0], 2)
        self.assertEqual(b.reduire(np.array([[0, 5], [0, 0]], np.uint8))[0, 0], 5)
        self.assertEqual(b.reduire(np.zeros((2, 2), np.uint8))[0, 0], 0)
        self.assertEqual(b.reduire(np.array([[1, 2], [3, 5]], np.uint8))[0, 0], 2)


class Fichiers(unittest.TestCase):
    def test_tuiles_des_la_vue_du_pays(self):
        with open(os.path.join(RACINE, "public", "data", "bruit.json"), encoding="utf-8") as f:
            d = json.load(f)
        self.assertLessEqual(d["zmin"], 4)
        for c in ("route-jour", "route-nuit", "rail-jour", "rail-nuit"):
            self.assertTrue(os.listdir(os.path.join(RACINE, "public", "data", "bruit", c, str(d["zmin"]))))


if __name__ == "__main__":
    unittest.main()
