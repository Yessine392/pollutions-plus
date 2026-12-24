"""Tests de la collecte de l'ammoniac agricole (sans réseau) : python -m unittest discover -s tests"""
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "scripts"))
import build_ammoniac as ba  # noqa: E402
import check_data as cd  # noqa: E402


def carre(o, s, e, n):
    return [[o, s], [e, s], [e, n], [o, n], [o, s]]


class TestAmmoniac(unittest.TestCase):
    def test_millesime_le_plus_recent(self):
        lien = 'href="https://webdab01.umweltbundesamt.at/download/gridding{0}/{1}/NH3_{0}_GRID_{1}.zip?x=1"'
        page = " ".join(lien.format(*p) for p in ((2025, 2023), (2026, 2023), (2026, 2024), (2025, 2022)))
        annee, url = ba.dernier(page)
        self.assertEqual(annee, 2024)
        self.assertIn("gridding2026/2024/", url)
        with self.assertRaises(SystemExit):
            ba.dernier("<html></html>")

    def test_lecture_france_seule_et_mailles_a_l_ouest(self):
        t = "# en-tête\nFR;2024;K;NH3;-2.75;48.45;Mg;12.5\nDE;2024;K;NH3;8.05;49.05;Mg;3\n"
        self.assertEqual(ba.lire(t), {(-28, 484): 12.5})

    def test_unite_inattendue_arrete_la_collecte(self):
        with self.assertRaises(SystemExit):
            ba.lire("FR;2024;K;NH3;2.05;48.05;kg;1")

    def test_surface_partagee_entre_mailles(self):
        s = ba.surfaces([[carre(2.05, 48.0, 2.15, 48.1)]])
        self.assertEqual(set(s), {(20, 480), (21, 480)})
        self.assertAlmostEqual(s[20, 480], s[21, 480], places=6)
        self.assertAlmostEqual(sum(s.values()), 11.12 * 11.12 * 0.668, delta=0.5)

    def test_un_trou_se_retire(self):
        plein = ba.surfaces([[carre(2.0, 48.0, 2.1, 48.1)]])
        troue = ba.surfaces([[carre(2.0, 48.0, 2.1, 48.1), carre(2.02, 48.02, 2.07, 48.07)]])
        self.assertAlmostEqual(troue[20, 480] / plein[20, 480], 0.75, places=2)

    def test_maille_a_cheval_partagee_selon_la_surface(self):
        deps = [("01", "A", {(20, 480): 60.0}), ("02", "B", {(20, 480): 20.0, (21, 480): 80.0})]
        mailles, liste, perdu = ba.assembler({(20, 480): 8.0}, {(21, 480): 4.0, (90, 480): 1.0}, deps)
        self.assertEqual(perdu, 1.0)
        par = {d["code"]: d for d in liste}
        self.assertEqual((par["01"]["bat"], par["02"]["bat"], par["02"]["champs"]), (6, 2, 4))
        self.assertEqual([d["code"] for d in liste], ["01", "02"])  # 0,1 t/km² avant 0,06
        self.assertEqual(mailles, [20, 480, 80.0, 8000, 0, 0, 21, 480, 80.0, 0, 4000, 1])

    def test_controle_qualite_du_fichier_publie(self):
        self.assertEqual(cd.check_dataset("ammoniac", False, False).errors, [])


if __name__ == "__main__":
    unittest.main()
