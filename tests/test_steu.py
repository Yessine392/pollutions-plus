"""Tests de la collecte des stations d'épuration (sans réseau) : python -m unittest discover -s tests"""
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "scripts"))
import build_steu as bs  # noqa: E402


def export(*stations):
    """Un export du portail : ses colonnes utiles, plus l'état de la station."""
    noms = [*bs.COLONNES.values(), "Etat du STEU au 31/12/2024"]
    return "\n".join(["|".join(noms), *("|".join(s.get(c, "") for c in [*bs.COLONNES, "etat"]) for s in stations)])


class TestSteu(unittest.TestCase):
    def test_colonnes_lues_par_leur_nom(self):
        r = next(bs.lignes(export({"code": "01", "nom": "Camiers", "perf": "Non", "etat": "En service"})))
        self.assertEqual((r["code"], r["nom"], r["perf"], r["etat"]), ("01", "Camiers", "Non", "En service"))

    def test_colonne_absente_arrete_la_collecte(self):
        with self.assertRaises(RuntimeError):
            next(bs.lignes("Code|Nom\n01|Camiers"))

    def test_avis_vide_ou_inconnu_reste_sans_avis(self):
        self.assertEqual([bs.avis(x) for x in ("Oui", "Non", "", "Inc.")], [1, 0, None, None])

    def test_une_ligne_par_station_en_service(self):
        brut = [
            {"code": "01", "etat": "En service", "nom": "a"},
            {"code": "01", "etat": "En service", "nom": "b"},
            {"code": "02", "etat": "Hors service", "nom": "c"},
        ]
        self.assertEqual([r["nom"] for r in bs.ranger(brut).values()], ["a"])


if __name__ == "__main__":
    unittest.main()
