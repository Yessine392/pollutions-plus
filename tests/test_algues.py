"""Tests de la collecte des algues vertes (sans réseau) : python -m unittest discover -s tests"""
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "scripts"))
import build_algues as ba  # noqa: E402


class TestAlgues(unittest.TestCase):
    def test_tableau_du_rapport(self):
        t = ba.tableau('"Baies","2010","2024"\n"La Fresnaye ",49.2,38\n"Vide",,1\n')
        self.assertEqual(t, {"la fresnaye": {"2010": 49.2, "2024": 38.0}, "vide": {"2024": 1.0}})

    def test_secteur_sans_nitrates_arrete_la_collecte(self):
        with self.assertRaises(RuntimeError):
            ba.secteurs({}, {})

    def test_chaque_secteur_a_un_code_unique(self):
        self.assertEqual(len({s[0] for s in ba.SECTEURS}), len(ba.SECTEURS))

    def test_grille_relue_telle_quelle(self):
        # deux cases voisines, un doublon de lecture, une trace infime
        g = ba.ranger([(1, 1012.5, 2012.5, 1.5), (2, 1037.5, 1987.5, 0.25), (1, 1012.5, 2012.5, 1.5), (3, 5000, 5000, 0.01)])
        i = j = 0
        lus = []
        for di, dj, p in zip(g["di"], g["dj"], g["parts"]):
            i, j = i + di, j + dj
            lus.append(((j + 0.5) * 25, (0.5 - i) * 25, p))
        self.assertEqual(lus, [(1012.5, 2012.5, 150), (1037.5, 1987.5, 25)])
        self.assertEqual(g["traces"], 1)


if __name__ == "__main__":
    unittest.main()
