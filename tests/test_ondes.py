"""Tests de la collecte des ondes des antennes (sans réseau) : python -m unittest discover -s tests"""
import json
import sys
import unittest
from pathlib import Path
from unittest import mock

RACINE = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(RACINE / "scripts"))
import build_ondes as bo  # noqa: E402


def faux(mesures):
    """L'interface de Cartoradio : bornes comprises des deux côtés."""
    return lambda zone, bas, haut: {i: (lon, lat) for i, (lon, lat, v) in mesures.items() if bas <= v <= haut}


class TestOndes(unittest.TestCase):
    def test_valeur_pile_entre_deux_tranches_compte_une_fois_dans_la_haute(self):
        m = {1: (2.0, 48.0, 0.4), 2: (2.1, 48.0, 3.0), 3: (2.2, 48.0, 5.5)}
        self.assertEqual({i: x[2] for i, x in bo.niveaux("x", faux(m)).items()}, {1: 0, 2: 3, 3: 5})

    def test_la_plus_forte_pile_sur_une_limite(self):
        self.assertEqual(bo.niveaux("x", faux({1: (2.0, 48.0, 1.0)}))[1][2], 1)

    def test_mesure_manquante_arrete_la_collecte(self):
        def troue(zone, bas, haut):
            return {1: (2.0, 48.0), 2: (2.0, 48.0)} if haut - bas > 1 else {1: (2.0, 48.0)} if bas == 0 else {}

        with self.assertRaises(RuntimeError):
            bo.niveaux("x", troue)

    def test_cases_sans_position_precise(self):
        r = bo.cases([(2.34567, 48.85123, 0, None), (2.3461, 48.8549, 12.3, False), (5.0, 45.0, 1, None)])
        self.assertEqual(r, [[2.35, 48.85, 2, 1, 12.3, 1], [5.0, 45.0, 1, 1, 1, 0]])

    def test_la_fiche_ne_rend_que_le_niveau_et_l_avis(self):
        brut = {"data": {"mesureglobale": "9.5", "conformite": "true", "adresse": {"voie": "1 rue X"}}}
        with mock.patch.object(bo, "lire", return_value=brut):
            self.assertEqual(bo.fiche(1), (9.5, True))

    def test_fichier_publie_sans_adresse(self):
        d = json.loads((RACINE / "public" / "data" / "ondes.json").read_text(encoding="utf-8"))
        self.assertEqual(d["columns"], ["lon", "lat", "n", "n1", "max", "nc"])
        self.assertEqual(sum(r[2] for r in d["rows"]), d["n"])
        for lon, lat, *_ in d["rows"]:
            self.assertEqual((lon, lat), (round(lon, 2), round(lat, 2)))


if __name__ == "__main__":
    unittest.main()
