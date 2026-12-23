"""Tests de la collecte de l'indice ATMO (sans réseau) : python -m unittest discover -s tests"""
import sys
import unittest
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "scripts"))

import build_atmo as atmo  # noqa: E402


def com(code, lon, lat, epci="E1", dep="29"):
    return {"code": code, "centre": {"coordinates": [lon, lat]}, "codeEpci": epci, "codeDepartement": dep}


def ligne(i, zone, qual, no2=1, o3=1, pm10=1, pm25=1, so2=1, date="2026-12-23"):
    return {"__id": i, "code_zone": zone, "date_ech": date, "code_qual": qual, "code_no2": no2, "code_o3": o3, "code_pm10": pm10, "code_pm25": pm25, "code_so2": so2}


class Collecte(unittest.TestCase):
    def pages(self, total, perdues=()):
        def faux(url, essais=5):
            n = int(url.split("?page=")[1].split("&")[0])
            ids = [i for i in range((n - 1) * atmo.PAGE, min(n * atmo.PAGE, total)) if i not in perdues]
            return {"meta": {"total": total}, "data": [{"__id": i} for i in ids]}

        with mock.patch.object(atmo, "lire", faux):
            return atmo.lignes()

    def test_toutes_les_pages(self):
        self.assertEqual(len(self.pages(450)), 450)

    def test_ligne_manquante_refusee(self):
        with self.assertRaises(SystemExit):
            self.pages(450, perdues={210})

    def test_epci_etendu_et_commune_prioritaire(self):
        cs = [com("29001", -4, 48), com("29002", -4.1, 48), com("29003", -4.2, 48, epci="E9")]
        j = atmo.par_commune([ligne(1, "E1", 2, o3=2), ligne(2, "29002", 3, o3=3), ligne(3, "E2", 1)], cs)["2026-12-23"]
        self.assertEqual(j, {"29001": (2, 1, 2, 1, 1, 1), "29002": (3, 1, 3, 1, 1, 1)})

    def test_indice_absent_ou_evenement_ecarte(self):
        self.assertEqual(atmo.par_commune([ligne(1, "E1", 0), ligne(2, "E1", 7)], [com("29001", -4, 48)]), {})


class Mailles(unittest.TestCase):
    def test_maille_du_centre(self):
        for k in ((2040, 1520), (2041, 1521), (3000, 2101)):
            self.assertEqual(atmo.maille(*atmo.centre(*k)), k)

    def test_voisines_a_une_maille(self):
        for k in ((10, 4), (10, 5)):
            for v in atmo.voisines(*k):
                d = ((atmo.centre(*k)[0] - atmo.centre(*v)[0]) ** 2 + (atmo.centre(*k)[1] - atmo.centre(*v)[1]) ** 2) ** 0.5
                self.assertAlmostEqual(d / atmo.PAS, 1)

    def test_trou_entoure_prend_la_commune_proche(self):
        k = (2040, 1520)
        inverse = {atmo.centre(*v): v for v in atmo.voisines(*k)}
        with mock.patch.object(atmo, "mercator", lambda a, b: (a, b)):
            m = atmo.repartir([com(f"{i}", *p) for i, p in enumerate(inverse)])
        self.assertEqual(len(m), 7)
        self.assertEqual(len(m[k]), 1)

    def test_resume_du_jour(self):
        cs = {c["code"]: c for c in (com("a", -4, 48), com("b", -4.1, 48), com("c", -4.2, 48))}
        jour = {"a": (2, 1, 2, 1, 1, 1), "b": (3, 1, 3, 1, 2, 1), "c": (2, 1, 2, 1, 1, 1)}
        r = atmo.resumer("2026-12-23", jour, {(1, 1): ["a", "b", "c"], (2, 1): ["x"]}, cs, {"29": "Finistère"})
        self.assertEqual(r["classes"], [0, 2, 1, 0, 0, 0])
        self.assertEqual(r["polluants"], {"no2": 0, "o3": 3, "pm10": 0, "pm25": 1, "so2": 0})
        self.assertEqual(r["mailles"], "12111" + "00000")
        self.assertEqual([(x["nom"], x["classe"], x["communes"], x["polluant"]) for x in r["lieux"]], [("Finistère", 3, 1, "o3")])

    def test_matin_incomplet_garde_le_fichier(self):
        lire = lambda url, essais=5: [com("29001", -4, 48)] if "communes" in url else [{"code": "29", "nom": "Finistère"}]
        sortie = mock.Mock()
        with mock.patch.multiple(atmo, lire=lire, lignes=lambda: [ligne(1, "29001", 2, date="2999-01-01")], OUT=sortie):
            atmo.main()
        sortie.write_text.assert_not_called()


if __name__ == "__main__":
    unittest.main()
