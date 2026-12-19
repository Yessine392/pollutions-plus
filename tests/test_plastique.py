"""Tests de la collecte plastique (sans réseau) : python -m unittest discover -s tests"""
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "scripts"))

import build_plastique as bp  # noqa: E402


def ligne(titre, naf="", pays="FRANCE", typ="IC", town="Lyon", dep="69", date="2024/05/02", evts="Incendie,Fire", num="60001"):
    return {
        "Titre": titre, "NAF Code": naf, "Pays": pays, "Accident type": typ, "Town": town, "Department": dep,
        "Date": date, "Event type": evts, "ARIA Number": num, "European scale": "1H, 2En, 0Ec, 1M",
    }


def site(**kw):
    s = {"aiot": "0001", "nom": "PLASTURGIE X", "commune": "Lyon", "commune_api": "LYON", "insee": "69123", "cat": "transformation",
         "cats": 2, "q": 12, "regime": "Enregistrement", "seveso": 0, "ied": 0, "lon": 4.83, "lat": 45.75, "precis": 1}
    s.update(kw)
    return s


class Categories(unittest.TestCase):
    def test_rubriques(self):
        cats, q = bp.categorie([
            {"numeroRubrique": "3410", "alinea": "h"},
            {"numeroRubrique": "2661", "alinea": "1.a", "unite": "t/j", "quantiteTotale": "12.5"},
            {"numeroRubrique": "2714", "alinea": "1"},
        ])
        self.assertEqual(cats, {"production", "transformation", "dechets"})
        self.assertEqual(q, 12.5)

    def test_hors_plastique(self):
        # 3410-b (hydrocarbures oxygénés) et 2710 (collecte de déchets) ne sont pas du plastique
        self.assertEqual(bp.categorie([{"numeroRubrique": "3410", "alinea": "b"}, {"numeroRubrique": "2710"}])[0], set())

    def test_ferme(self):
        self.assertTrue(bp.ferme("Cessation déclarée"))
        self.assertFalse(bp.ferme("En exploitation avec titre"))
        self.assertFalse(bp.ferme("En fin d'exploitation"))


class Accidents(unittest.TestCase):
    def test_regle(self):
        self.assertTrue(bp.cite_plastique("Incendie dans un centre de recyclage de plastique", "Récupération de déchets triés"))
        self.assertTrue(bp.cite_plastique("Rejet de particules de PET", ""))
        self.assertTrue(bp.cite_plastique("Fuite de solvant", "Fabrication d'emballages en matières plastiques"))
        # le groupe NAF des produits chimiques de base cite les plastiques mais déborde largement
        self.assertFalse(bp.cite_plastique("Fuite d'ammoniac", "Fabrication de produits chimiques de base, de produits azotés et d'engrais, de matières plastiques de base"))
        self.assertFalse(bp.cite_plastique("Petite fuite d'huile", ""))

    def test_placement(self):
        comm = {"69123": ("Lyon", 4.84, 45.76), "13055": ("Marseille", 5.37, 43.3)}
        rows = [
            ligne("Incendie de granulés plastiques", num="1"),
            ligne("Incendie dans un stock de polystyrène", town="Marseille", dep="13", num="2", evts="Rejet prolongé,Extended Release"),
            ligne("Incendie de pneus", num="3"),  # aucun plastique cité, NAF vide
            ligne("Fuite de PVC", pays="ESPAGNE", num="4"),
            ligne("Fuite de PVC", typ="TMD", num="5"),
        ]
        acc, stats = bp.plastique_accidents(rows, [site()], comm)
        self.assertEqual([a[0] for a in acc], [1, 2])
        lyon = next(a for a in acc if a[0] == 1)
        self.assertEqual(lyon[6], "0001")  # posé sur le seul site du plastique de Lyon
        self.assertEqual(lyon[7], 1)  # incendie
        self.assertEqual(lyon[8], 2)  # gravité = max(H, En, Ec)
        marseille = next(a for a in acc if a[0] == 2)
        self.assertEqual((marseille[6], marseille[2]), ("", 5.37))  # centre de la commune
        self.assertEqual(marseille[7], 1)  # « Incendie » dans le titre
        self.assertEqual(stats["total"], 2)


if __name__ == "__main__":
    unittest.main()
