"""Déclarations IREP isolées écartées des séries longues (scripts/build_tendances.py) : npm test"""
import re
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "scripts"))
from build_industrie import KEYS  # noqa: E402
from build_tendances import pics_isoles  # noqa: E402

ANS = [str(y) for y in range(2010, 2020)]


def serie(v, **autres):
    return {"nox": {**{y: v for y in ANS}, **{k[1:]: q for k, q in autres.items()}}}


class Pics(unittest.TestCase):
    def test_pic_d_une_seule_annee(self):
        stat = {"a": serie(100, _2013=5000), "b": serie(2000)}
        self.assertEqual(pics_isoles(stat), [("a", "nox", 2013, 5000, 100)])

    def test_site_declare_une_seule_fois(self):
        stat = {"orne": {"nox": {"2013": 33200}}, "b": serie(3000)}
        self.assertEqual([p[0] for p in pics_isoles(stat)], ["orne"])

    def test_nouveau_declarant_garde(self):
        self.assertEqual(pics_isoles({"neuf": {"nox": {"2019": 33200}}, "b": serie(3000)}), [])

    def test_site_peu_suivi_mais_coherent_garde(self):
        self.assertEqual(pics_isoles({"a": {"nox": {"2013": 5000, "2014": 4000}}, "b": serie(3000)}), [])

    def test_petit_site_isole_garde(self):
        self.assertEqual(pics_isoles({"a": {"nox": {"2013": 900}}, "b": serie(3000)}), [])

    def test_montee_durable_gardee(self):
        montee = {"nox": {y: 100 if int(y) < 2015 else 5000 for y in ANS}}
        self.assertEqual(pics_isoles({"a": montee, "b": serie(2000)}), [])

    def test_libelles_du_soufre(self):
        pat = KEYS["so2"][0]
        for ok in ("Oxydes de soufre (SOx/SO2)", "Dioxyde de soufre", "Oxyde de soufre"):
            self.assertTrue(re.search(pat, ok, re.I), ok)
        for non in ("Hexafluorure de soufre (SF6)", "Sulfates", "Soufre total"):
            self.assertFalse(re.search(pat, non, re.I), non)


if __name__ == "__main__":
    unittest.main()
