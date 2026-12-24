import datetime as dt
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "scripts"))
import build_pesticides_air as pa  # noqa: E402

SUBST = ["Prosulfocarbe", "Folpel", "Lindane"]


def semaine(commune, x, y, debut, valeurs, substances=SUBST):
    return [
        {"commune": commune, "insee": None, "x": x, "y": y, "debut": debut, "fin": debut + dt.timedelta(days=7), "substance": s, "c": abs(v), "quantifie": v > 0}
        for s, v in zip(substances, valeurs)
    ]


def annee(commune, x, y, mois=range(1, 13), **k):
    return [m for i in mois for m in semaine(commune, x, y, dt.datetime(2022, i, 10), **k)]


class Calcul(unittest.TestCase):
    def nommer(self, insee, lon, lat, brut):
        return brut, None

    def calculer(self, mesures):
        return {l["nom"]: l for l in pa.calculer(mesures, self.nommer)["lieux"]}

    def test_sous_la_limite_vaut_zero_et_mois_absent_vaut_null(self):
        l = self.calculer(annee("A", 700000, 6600000, range(1, 11), valeurs=[2.0, -0.5, 0.1]))["A"]
        self.assertEqual(l["mois"][0], [2.0, 0.0, 0.1])
        self.assertIsNone(l["mois"][11])
        self.assertEqual([s[0] for s in l["subst"]], ["Prosulfocarbe", "Lindane"])

    def test_moins_de_neuf_mois_ecarte(self):
        d = self.calculer(annee("A", 700000, 6600000, valeurs=[1, 1, 1]) + annee("B", 900000, 6600000, range(1, 9), valeurs=[1, 1, 1]))
        self.assertEqual(list(d), ["A"])

    def test_preleveurs_voisins_reunis(self):
        d = self.calculer(annee("A", 700000, 6600000, valeurs=[1, 0, 0]) + annee("A", 701000, 6600000, valeurs=[3, 0, 0]))
        self.assertEqual(len(d), 1)
        self.assertEqual(d["A"]["mois"][0][0], 2.0)

    def test_substance_d_une_seule_campagne_ignoree(self):
        # le soufre, cherché dans quelques prélèvements, ne doit pas écraser les autres
        d = self.calculer(annee("A", 700000, 6600000, valeurs=[1, 1, 1]) + semaine("A", 700000, 6600000, dt.datetime(2022, 1, 10), [900], ["Soufre"]))
        self.assertEqual(sum(d["A"]["mois"][0]), 3.0)

    def test_substance_commune_inconnue_arrete_tout(self):
        with self.assertRaises(SystemExit):
            pa.calculer(annee("A", 700000, 6600000, valeurs=[1], substances=["Nouvelle"]), self.nommer)

    def test_lambert93(self):
        # Reims, et La Réunion que la source exprime aussi en Lambert 93
        lon, lat = pa.lambert93(774709, 6904884)
        self.assertAlmostEqual(lon, 4.0258, 3)
        self.assertAlmostEqual(lat, 49.2393, 3)
        lon, lat = pa.lambert93(10257384, 483648)
        self.assertAlmostEqual(lon, 55.561, 2)
        self.assertAlmostEqual(lat, -21.347, 2)

    def test_abscisse_avec_un_chiffre_de_trop(self):
        self.assertEqual(pa.redresser(3354120), 335412)
        self.assertEqual(pa.redresser(10257384), 10257384)


if __name__ == "__main__":
    unittest.main()
