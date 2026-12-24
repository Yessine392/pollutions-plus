"""Tests des collectes Géorisques complètes et des déclarations industrielles aberrantes (sans réseau) :
python -m unittest discover -s tests"""
import sys
import unittest
import urllib.error
import urllib.parse
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "scripts"))

import build_industrie as ind  # noqa: E402
import build_territoire as terr  # noqa: E402
import check_data  # noqa: E402


def reponse(ids):
    objets = "".join(f"<wfs:member><ms:X><ms:id>{i}</ms:id></ms:X></wfs:member>" for i in ids)
    return (f'<wfs:FeatureCollection xmlns:wfs="http://www.opengis.net/wfs/2.0" xmlns:ms="http://mapserver.gis.umn.edu/mapserver">'
            f"{objets}</wfs:FeatureCollection>").encode()


class Wfs(unittest.TestCase):
    def setUp(self):
        self.urls = []

    def collecte(self, pages, erreurs=0):
        reste = [erreurs]

        def faux(url):
            q = dict(urllib.parse.parse_qsl(urllib.parse.urlparse(url).query))
            self.urls.append(q)
            if q["startIndex"] == "10" and reste[0]:
                reste[0] -= 1
                return b'<ExceptionReport xmlns="http://www.opengis.net/ows/1.1"><Exception>panne</Exception></ExceptionReport>'
            return reponse(pages.get(int(q["startIndex"]), []))

        with mock.patch.object(terr, "fetch", faux), mock.patch.object(terr.time, "sleep"):
            return [r["id"] for rows in terr.wfs_pages("ms:X", ["id"], "id", page=10, par=2) for r in rows]

    def test_page_incomplete_au_milieu_ne_coupe_pas_la_collecte(self):
        pages = {0: range(0, 10), 10: range(10, 17), 20: range(20, 30), 30: range(30, 34)}
        ids = self.collecte(pages)
        self.assertEqual(len(ids), 31)
        self.assertIn("33", ids)
        self.assertTrue(all(q["sortBy"] == "id" for q in self.urls))

    def test_doublons_entre_pages(self):
        self.assertEqual(len(self.collecte({0: range(0, 10), 10: range(8, 18)})), 18)

    def test_message_d_erreur_du_serveur_n_est_pas_la_fin(self):
        pages = {0: range(0, 10), 10: range(10, 20), 20: range(20, 25)}
        self.assertEqual(len(self.collecte(pages, erreurs=2)), 25)
        with self.assertRaises(RuntimeError):
            self.collecte(pages, erreurs=99)


class Casias(unittest.TestCase):
    def test_arrondissements_et_communes_absorbees(self):
        site = lambda c: {"code_insee": c, "etat_activite": "En arrêt"}  # noqa: E731
        v, total, perdus = terr.compter_casias(
            [[site("75101"), site("75120"), site("13055"), site("69381")], [site("01033"), site("99999"), site("")]],
            {"75056": 105.0, "13055": 240.0, "69123": 48.0, "01015": 20.0},
            {"01033": "01015"},
        )
        self.assertEqual(v, {"75056": [2, 0], "13055": [1, 0], "69123": [1, 0], "01015": [1, 0]})
        self.assertEqual((total, perdus), (7, 2))

    def controle(self, sans=()):
        deps = [f"{i:02d}" for i in range(1, 96) if i != 20] + ["2A", "2B"]
        v = {f"{d}{k:03d}": [1, 0, 10.0] for d in deps for k in range(1, 200) if d not in sans}
        b = check_data.Bilan("casias")
        check_data.check_other("casias", {"v": v}, b)
        return b.errors

    def test_departement_vide_refuse(self):
        self.assertEqual(self.controle(), [])
        self.assertTrue(any("75" in e for e in self.controle(sans=("75",))))


class Industrie(unittest.TestCase):
    COLS = ["id", "nom", "co2", "nox", "so2", "pm10", "nh3", "cov", "metaux", "pfas", "top"]

    def test_erreur_d_unite_ecartee(self):
        rows = [
            ["A", "Usine A", 3603000000, 0, 0, 0, 0, 0, 0, 0, [["air", "Perfluorocarbures (PFC)", 1.61e7], ["eau", "Sulfates", 1.7e6]]],
            ["B", "Aciérie", 5476000000, 0, 0, 0, 0, 0, 0, 0, []],
            ["C", "Site récent", 900000000, 0, 0, 0, 0, 0, 0, 0, []],
        ]
        hist = {
            "A": {"co2": {2003: 1.56e7, 2004: 1.77e7, 2010: 1.04e7, 2025: 3.6e9}},
            "B": {"co2": {2022: 6e9, 2023: 5e9, 2024: 5.2e9}},
            "C": {"co2": {2024: 1e6}},  # une seule année : pas assez pour juger
        }
        e = ind.ecarter(self.COLS, rows, 2025, hist)
        self.assertEqual(e, {"A": [["co2", 3603000000, 15600000], ["Perfluorocarbures (PFC)", 1.61e7, None]]})
        self.assertEqual([r[2] for r in rows], [0, 5476000000, 900000000])
        self.assertEqual([t[1] for t in rows[0][10]], ["Sulfates"])


class Millesime(unittest.TestCase):
    def test_une_panne_ne_fait_pas_publier_une_annee_plus_ancienne(self):
        absent = urllib.error.HTTPError("u", 404, "Not Found", None, None)
        with mock.patch.object(ind, "get", side_effect=[absent, b"zip"]):
            self.assertEqual(ind.latest_zip()[1], b"zip")
        with mock.patch.object(ind, "get", side_effect=[absent, urllib.error.URLError("reset"), b"vieux"]):
            with self.assertRaises(urllib.error.URLError):
                ind.latest_zip()


class Masses(unittest.TestCase):
    def test_un_rejet_de_quelques_grammes_ne_devient_pas_zero(self):
        self.assertEqual(ind.masse(0.2), 0.2)
        self.assertEqual(ind.masse(0.0184), 0.018)
        self.assertEqual(ind.masse(1234.6), 1235)
        self.assertEqual(ind.masse(0), 0)


if __name__ == "__main__":
    unittest.main()
