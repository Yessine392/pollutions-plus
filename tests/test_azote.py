"""Tests de la collecte de l'azote déposé (sans réseau) : python -m unittest discover -s tests"""
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "scripts"))
import build_azote as ba  # noqa: E402
import check_data as cd  # noqa: E402

GRILLE = """Dataset {{
}} x;
---------------------------------------------
WDEP_RDN.WDEP_RDN[1][2][3]
[0][0], 1, 2, 3
[0][1], 4, 5, 6

lat.lat[1]
{lat}

lon.lon[1]
-5.45
"""


class TestAzote(unittest.TestCase):
    def test_les_calculs_provisoires_sont_ecartes(self):
        f = 'urlPath="data/EMEP/2026_Reporting/EMEP01_rv5.3_year.{}met_{}emis_rep2026.nc"'
        page = " ".join(f.format(*p) for p in ((2024, 2024), (2025, 2024), (1990, 1990)))
        self.assertEqual(sorted(ba.millesimes(page)), [1990, 2024])

    def test_lecture_de_la_grille(self):
        g = ba.lire_ascii(GRILLE.format(lat="41.05"))
        self.assertEqual(g["WDEP_RDN"][-55, 410], 1)
        self.assertEqual(g["WDEP_RDN"][-53, 411], 6)

    def test_une_grille_decalee_arrete_la_collecte(self):
        with self.assertRaises(SystemExit):
            ba.lire_ascii(GRILLE.format(lat="41.15"))

    def test_part_des_bois_au_dessus_des_seuils(self):
        bois = {"a": 1.0, "b": 2.0, "c": 1.0}
        self.assertEqual(ba.audessus({"a": 5, "b": 8, "c": 12}, {"a": 3, "b": 4, "c": 6}, bois), [75, 25])

    def test_les_bois_d_une_maille_a_cheval_se_partagent(self):
        fixe = {(20, 480): [40.0, 0, 0, 0], (21, 480): [10.0, 0, 0, 0]}
        d = {(p, m): {(20, 480): v, (21, 480): 2 * v} for m in ba.MILIEUX for p, v in (("RDN", 6.0), ("OXN", 2.0))}
        deps = [("01", "A", {(20, 480): 60.0}), ("02", "B", {(20, 480): 20.0, (21, 480): 80.0})]
        mailles, liste = ba.assembler(d, fixe, deps)
        par = {x["code"]: x for x in liste}
        self.assertEqual((par["01"]["bois"], par["02"]["bois"]), (30, 20))
        self.assertEqual((par["01"]["nh"], par["02"]["nh"]), (6, 9))  # 10 km² à 6 et 10 km² à 12
        self.assertEqual([x["code"] for x in liste], ["02", "01"])
        self.assertEqual(mailles, [20, 480, 400, 60, 20, 80, 80, 80, 1, 21, 480, 100, 120, 40, 160, 160, 160, 0])

    def test_controle_qualite_du_fichier_publie(self):
        self.assertEqual(cd.check_dataset("azote", False, False).errors, [])


if __name__ == "__main__":
    unittest.main()
