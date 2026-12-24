"""Tests de la collecte des médicaments en rivière (sans réseau) : python -m unittest discover -s tests"""
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "scripts"))
import build_medicaments as bm  # noqa: E402

MET = "6755"


def analyse(jour, valeur, trouve=True, code=MET, **k):
    r = {"code_station": "S", "date_prelevement": jour, "resultat": valeur, "code_remarque": "1" if trouve else "10", "symbole_unite": "µg/L"}
    return code, {**r, "code_support": "3", "code_fraction": "23", "longitude": 1.0, "latitude": 45.0, **k}


class TestMedicaments(unittest.TestCase):
    def test_un_laboratoire_peu_sensible_ne_gonfle_pas_le_taux(self):
        # il ne voit rien sous 0,5 µg/L : garder ses seuls positifs donnerait 100 %
        j = bm.journees([analyse("2025-01-10", 0.5, False), analyse("2025-02-10", 0.5, False), analyse("2025-03-10", 0.8), analyse("2024-03-10", 0.03)])
        self.assertEqual(bm.bilan(j)["S"][MET][:4], [1, 1, 0.03, 4])

    def test_analyses_en_double_le_meme_jour(self):
        j = bm.journees([analyse("2025-01-10", 0.02, False), analyse("2025-01-10", 0.05), analyse("2025-01-11", 0.02, False), analyse("2025-01-11", 0.005, False)])
        self.assertEqual(j["S", "2025-01-10", MET], (0.05, True))
        self.assertEqual(j["S", "2025-01-11", MET], (0.005, False))

    def test_seule_l_eau_en_microgrammes_compte(self):
        self.assertTrue(bm.utile(analyse("2025-01-10", 0.1)[1]))
        for k in ({"symbole_unite": "ng/L"}, {"code_support": "4"}, {"code_qualification": "2"}, {"longitude": None}):
            self.assertFalse(bm.utile(analyse("2025-01-10", 0.1, **k)[1]), k)

    def test_cherche_sans_etre_comparable_n_est_pas_zero(self):
        flou = [analyse(f"2025-0{m}-10", 1.0, False) for m in (1, 2, 3)]
        rare = [analyse("2025-01-10", 0.1, code="5354")]
        (r,) = bm.lignes(bm.bilan(bm.journees(flou + rare)), {"S": ("L'ORB À BÉZIERS", 1.0, 45.0)}, {})
        parts = r[6]
        self.assertEqual((parts[0], parts[1], parts[2]), (-1, None, None))
        self.assertIsNone(r[4])

    def test_noms_en_capitales(self):
        self.assertEqual(bm.titre("L'ORB À BÉZIERS"), "L'Orb à Béziers")
        self.assertEqual(bm.titre("ARC (13) A AIX-EN-PROVENCE  1"), "Arc (13) à Aix-en-Provence 1")
        self.assertEqual(bm.titre("FURAN à ANDREZIEUX"), "Furan à Andrezieux")
        self.assertEqual(bm.titre("Le Lez à Lattes"), "Le Lez à Lattes")

    def test_trimestres_sans_trou(self):
        import datetime as dt

        t = list(bm.trimestres(dt.date(2023, 1, 1), dt.date(2024, 2, 9)))
        self.assertEqual((t[0][0], t[-1][1]), (dt.date(2023, 1, 1), dt.date(2024, 2, 9)))
        for (_, b), (a, _) in zip(t, t[1:]):
            self.assertEqual((a - b).days, 1)


if __name__ == "__main__":
    unittest.main()
