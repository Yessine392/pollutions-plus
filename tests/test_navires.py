"""Tests de la collecte des navires (sans réseau) : python -m unittest discover -s tests"""
import io
import sys
import tempfile
import unittest
import zipfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "scripts"))
import build_navires as bn  # noqa: E402

URL = "https://exemple/gridding2026/2024/NOx_2026_GRID_2024.zip?x=1"


def archive(dossier, *lignes):
    tampon = io.BytesIO()
    with zipfile.ZipFile(tampon, "w") as z:
        z.writestr("NOx_F_RoadTransport_2026_GRID_2024.txt", "ATL;2024;F;NOx;-5.05;47.05;Mg;999\n")
        z.writestr("NOx_G_Shipping_2026_GRID_2024.txt", "# Format\n" + "\n".join(lignes) + "\n")
    (dossier / "NOx_2026_GRID_2024.zip").write_bytes(tampon.getvalue())


class TestNavires(unittest.TestCase):
    def test_grille_mers_seulement(self):
        with tempfile.TemporaryDirectory() as t:
            archive(
                Path(t),
                "ATL;2024;N14 G_Shipping;NOx;-5.05;47.05;Mg;10",
                "NOS;2024;N14 G_Shipping;NOx;1.55;50.95;Mg;20",
                "MED;2024;N14 G_Shipping;NOx;5.05;43.05;Mg;30",
                "MED;2024;N14 G_Shipping;NOx;20.05;38.05;Mg;40",  # hors du cadre
                "FR;2024;N14 G_Shipping;NOx;1.55;50.95;Mg;50",  # navigation nationale
            )
            g = bn.grille(URL, Path(t))
        self.assertEqual(g, {"ATL": {(-51, 470): 10}, "NOS": {(15, 509): 20}, "MED": {(50, 430): 30}})

    def test_mer_absente(self):
        with tempfile.TemporaryDirectory() as t:
            archive(Path(t), "ATL;2024;N14 G_Shipping;NOx;-5.05;47.05;Mg;10")
            with self.assertRaises(SystemExit):
                bn.grille(URL, Path(t))

    def test_memes_routes(self):
        a = {m: {(i, 0): float(i + 1) for i in range(200)} for m in bn.MERS}
        b = {m: {c: v * 0.9 for c, v in g.items()} for m, g in a.items()}
        self.assertTrue(bn.memes_routes(b, a))
        b["MED"] = {c: v * (1 + c[0] / 100) for c, v in a["MED"].items()}
        self.assertFalse(bn.memes_routes(b, a))


if __name__ == "__main__":
    unittest.main()
