"""Tests de la collecte des anciennes mines (sans réseau) : python -m unittest discover -s tests"""
import csv
import json
import sys
import unittest
from pathlib import Path

RACINE = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(RACINE / "scripts"))

import build_mines as bm  # noqa: E402

GEO = {"type": "Polygon", "coordinates": []}


def titre(**k):
    p = {"id": "x", "statut": "échu", "type": "concession", "domaine": "minéraux et métaux", "substances": ["fer"], "departements": ["Moselle"], **k}
    return {"properties": p, "geometry": GEO}


class TestMines(unittest.TestCase):
    def test_famille(self):
        f = lambda *s, d="minéraux et métaux": bm.famille(list(s), d)
        self.assertEqual(f("plomb", "argent"), "plomb")
        self.assertEqual(f("argent", "cuivre"), "cuivre")
        self.assertEqual(f("cuivre", "plomb"), "plomb")
        self.assertEqual(f("or", "arsenic"), "metaux")
        self.assertEqual(f("étain"), "metaux")
        self.assertEqual(f("houille", d="combustibles fossiles"), "charbon")
        self.assertEqual(f("thorium", d="éléments radioactifs"), "uranium")
        self.assertIsNone(f("hydrocarbures liquides"))

    def test_retenus(self):
        garde = [titre(), titre(statut="valide"), titre(type="permis exclusif de recherches"), titre(departements=["Guyane"]), titre(domaine="géothermie")]
        self.assertEqual(len(bm.retenus(garde)), 1)

    def test_annee(self):
        self.assertEqual(bm.annee("31-12-2018"), 2018)
        self.assertIsNone(bm.annee(None))

    def test_inventaire_recopie(self):
        with (RACINE / "scripts/mines/secteurs.csv").open(encoding="utf-8") as f:
            l = list(csv.DictReader(f, delimiter=";"))
        self.assertEqual(len(l), 45)
        for s in l:
            self.assertIn(s["classe"], bm.CLASSES)
            self.assertIn(s["famille"], bm.FAMILLES)
            self.assertIn(s["dep"], bm.DEPS)
            self.assertIn(s["stabilite"], ("I", "II", "III"))
        self.assertEqual(sum(s["classe"] in "DE" and s["etude"] == "1" for s in l), 16)
        self.assertEqual(len(json.loads((RACINE / "scripts/mines/uranium.json").read_text())["rows"]), 254)


if __name__ == "__main__":
    unittest.main()
