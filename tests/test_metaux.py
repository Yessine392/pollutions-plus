"""Métaux des sols : projection de la grille RMQS et rattachement aux communes."""
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "scripts"))
import build_metaux as bm  # noqa: E402


class Metaux(unittest.TestCase):
    def test_lambert(self):
        # tour Eiffel : 596 420 m, 2 428 900 m environ en Lambert II étendu
        x, y = bm.lambert2e(2.2945, 48.8584)
        self.assertAlmostEqual(x, 596900, delta=700)
        self.assertAlmostEqual(y, 2428900, delta=700)

    def test_situer(self):
        carre = [[0, 45], [1, 45], [1, 46], [0, 46], [0, 45]]
        coms = [("Terre", carre, 0, 45, 1, 46)]
        self.assertEqual(bm.situer(0.5, 45.5, coms), ("Terre", 0.5, 45.5))
        nom, lon, lat = bm.situer(-0.05, 45.02, coms)  # en mer : ramené à l'intérieur
        self.assertEqual(nom, "Terre")
        self.assertTrue(bm.dedans(lon, lat, carre))


if __name__ == "__main__":
    unittest.main()
