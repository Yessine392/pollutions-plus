"""Tests de la collecte des décharges et incinérateurs (sans réseau) : python -m unittest discover -s tests"""
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "scripts"))
import build_dechets as bd  # noqa: E402


def site(id, pos, ch4=None, **k):
    return {"id": id, "nom": id, "pos": pos, "insee": "01001", "commune": "", "secteur": "5.(d)", "ape": "38.21Z", "irep": pos, "icpe": None, "rubriques": set(), "ch4": ch4 or {}, "co2": {}, "bio": {}, **k}


class TestDechets(unittest.TestCase):
    def test_trois_systemes_de_coordonnees(self):
        for p, attendu in (((-0.53, 44.8), (-0.53, 44.8)), ((367100, 2349100), (-0.7908, 48.0994)), ((840196, 6374120), (4.7621, 44.4521))):
            lon, lat = bd.degres(*p)
            self.assertAlmostEqual(lon, attendu[0], 4)
            self.assertAlmostEqual(lat, attendu[1], 4)
        self.assertIsNone(bd.degres(0, 0))

    def test_position_trop_loin_remplacee_par_le_centre(self):
        centre = (5.0, 46.0)
        self.assertEqual(bd.placer([(9.0, 42.0), (5.01, 46.01)], centre), ((5.01, 46.01), 0))
        self.assertEqual(bd.placer([None, (9.0, 42.0)], centre), (centre, 1))

    def test_unites_et_seuil(self):
        e = {"datas": [{"libelleRejet": "Air", "rejets": [{"description": "Méthane (CH4)", "unite": "kg/an", "datas": [{"annee": 2024, "quantite": "250000"}, {"annee": 2025, "quantite": "< seuil"}, {"annee": 2023, "quantite": None}]}]}]}
        self.assertEqual(bd.rejets_air(e)["ch4"], {2024: 250, 2025: 0})

    def test_annee_aberrante_ecartee_mais_pas_une_vraie_hausse(self):
        s = {2010: 200, 2011: 9000, 2012: 210, 2013: 190, 2014: 0}
        self.assertEqual(bd.nettoyer(s, 8), [(2011, 9000)])
        self.assertEqual(s[2014], 0)
        hausse = {2010: 100, 2011: 100, 2012: 100, 2013: 600, 2014: 1500}
        self.assertEqual(bd.nettoyer(hausse, 8), [])

    def test_declarations_voisines_reunies(self):
        (d, autre) = bd.reunir([site("a", (5, 46), {2010: 100}), site("b", (5.005, 46), {2010: 300, 2011: 0}), site("c", (6, 46), {2010: 50})])
        self.assertEqual((d["id"], d["ch4"], d["reunis"]), ("b", {2010: 400, 2011: 0}, [["a", "a"]]))
        self.assertEqual(autre["id"], "c")

    def test_fichier(self):
        four = site("f", (5.0, 46.0), secteur="5.(b)", co2={2024: 90000, 2025: 100000}, bio={2025: 60000})
        ciment = site("k", (5.0, 46.0), secteur="5.(b)", ape="23.51Z", co2={2025: 9e5})
        d = bd.construire([four, ciment, site("a", (5.0, 46.0), {2024: 0, 2025: 300})], [{"code": "01001", "nom": "Ici", "centre": {"coordinates": [5.0, 46.0]}}])
        self.assertEqual([(r[0], r[1], r[3]) for r in d["rows"]], [("a", "d", "Ici"), ("f", "i", "Ici")])
        self.assertEqual(d["periodes"], [[2006, 2010], [2011, 2015], [2016, 2020], [2021, 2025]])
        self.assertEqual(d["rows"][0][8][-3:], [None, 0, 300])
        self.assertEqual(d["ch4_france"][-1], 300)


if __name__ == "__main__":
    unittest.main()
