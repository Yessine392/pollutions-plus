"""Tests de la collecte des balises de radioactivité (sans réseau) : python -m unittest discover -s tests"""
import sys
import unittest
from datetime import date
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "scripts"))
import build_radio as br  # noqa: E402

TETE = "irsnId,publicName,validation,doseRateRaw,measurementDate,Longitude,Latitude\n"


class TestRadio(unittest.TestCase):
    def test_mesures_valides_seulement(self):
        b = br.balises(
            TETE
            + "7,ICI,valide,90,2026-12-14T00:10:00Z,2.5,48.5\n"
            + "7,ICI,non valide,900,2026-12-14T00:20:00Z,2.5,48.5\n"
            + "7,ICI,valide,100,2026-12-14T03:00:00+00:00,2.5,48.5\n",
            date(2026, 12, 14),
        )["7"]
        self.assertEqual((b["n"], b["v"]), (3, [90, 100]))
        self.assertEqual(dict(b["tranches"]), {0: [90], 1: [100]})

    def test_colonne_disparue(self):
        with self.assertRaises(RuntimeError):
            br.balises("irsnId,publicName\n1,ICI\n", date(2026, 12, 14))

    def test_ciel_selon_l_altitude(self):
        self.assertEqual(br.ciel(0, 100), 35)
        self.assertEqual(br.ciel(2000, 200), 80)
        self.assertEqual(br.ciel(0, 31), 31, "la part du ciel ne dépasse jamais la mesure")

    def test_non_comparables(self):
        self.assertTrue(br.comparable("1103", 100))
        self.assertFalse(br.comparable("6001", 60))
        self.assertFalse(br.comparable("12", 22))
        self.assertFalse(br.comparable("12", None))


if __name__ == "__main__":
    unittest.main()
