"""Tests du fichier niveau de vie et pollution (sans réseau) : python -m unittest discover -s tests"""
import io
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "scripts"))
import build_niveau_vie as bn  # noqa: E402
import check_data as cd  # noqa: E402


def commune(code, lon=2.0, lat=48.0, pop=100, type_="commune-actuelle"):
    return {"code": code, "nom": code, "population": pop, "type": type_, "mairie": {"coordinates": [lon, lat]}}


class TestNiveauVie(unittest.TestCase):
    def test_valeur_secrete_absente(self):
        t = '"GEO";"GEO_OBJECT";"FILOSOFI_MEASURE";"OBS_VALUE"\n"01001";"COM";"MED_SL";28270\n"01002";"COM";"MED_SL";\n"01";"DEP";"MED_SL";25000\n"01001";"COM";"PR_MD60";9\n'
        self.assertEqual(bn.niveaux(io.StringIO(t)), {"01001": 28270})

    def test_air_trois_dernieres_annees(self):
        t = "date_mesure,geocode_commune,libelle_commune,polluant,valeur\n" + "".join(f"{a}-01-01,01001,x,NO2,{v}\n" for a, v in ((2021, 0), (2022, 8), (2023, 10), (2024, 12))) + "2024-01-01,01001,x,O3,99\n"
        self.assertEqual(bn.no2(io.StringIO(t)), ({"01001": 10}, [2022, 2024]))

    def test_air_refuse_une_serie_trop_ancienne(self):
        t = "date_mesure,geocode_commune,libelle_commune,polluant,valeur\n" + "".join(f"{a}-01-01,01001,x,NO2,5\n" for a in (2019, 2020, 2021))
        with self.assertRaises(RuntimeError):
            bn.no2(io.StringIO(t))

    def test_site_le_plus_proche(self):
        p = bn.Proches([(2.0, 48.0), (3.4, 48.0), (-1.0, 44.0)])
        for lon, lat in ((2.45, 48.02), (2.9, 47.3), (0.1, 45.0)):
            self.assertAlmostEqual(p.distance(lon, lat), min(bn.km(lon, lat, *s) for s in ((2.0, 48.0), (3.4, 48.0), (-1.0, 44.0))))
        self.assertAlmostEqual(bn.km(2, 48, 2, 49), 111.2, 1)

    def test_groupes_egaux_en_habitants(self):
        b = bn.quintiles([(i, 10) for i in range(1, 101)])
        self.assertEqual(b, [20, 40, 60, 80])

    def test_arrondissements_et_villes_entieres(self):
        arr = commune("69381", pop=40, type_="arrondissement-municipal")
        l, v, sans, total = bn.ranger([arr, commune("69123", pop=500), commune("01001"), commune("01002", pop=30), commune("97101", lat=16.0)], {"69381": 30000, "69123": 28000, "01001": 25000}, {"69123": 17.0}, {"69123": 1, "01001": 6}, [(2.0, 48.0)])
        self.assertEqual([r[0] for r in l], ["69381", "01001"])
        self.assertEqual((l[0][6], l[0][8], l[1][6], l[1][8]), (17.0, 1, None, 0))
        self.assertEqual(([r[0] for r in v], sans, total), (["69123"], 30, 170))


    def test_controle_refuse_des_groupes_inegaux(self):
        d = {"columns": ["pop", "niveau"], "bornes": [1, 2, 3, 4], "villes": [1, 2, 3], "sans_niveau": 0, "rows": [[13_000_000, n] for n in (1, 2, 3, 4, 5)]}
        b = cd.Bilan("x")
        cd.check_niveau_vie(d, b)
        self.assertEqual(b.errors, [])
        d["rows"][0][0] = 5_000_000
        cd.check_niveau_vie(d, b)
        self.assertTrue(b.errors)


if __name__ == "__main__":
    unittest.main()
