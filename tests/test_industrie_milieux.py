"""Milieux du registre IREP : le rejet direct et le rejet vers une station d'épuration restent séparés."""
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "scripts"))

from build_industrie import est_station, milieu_de  # noqa: E402


class Milieux(unittest.TestCase):
    def test_libelles_du_registre(self):
        for libelle, attendu in (("Air", "air"), ("Eau (direct)", "eau"), ("Eau (indirect)", "station"), ("Sol", "sol"), ("", None), (None, None)):
            self.assertEqual(milieu_de(libelle), attendu, libelle)

    def test_une_station_d_epuration_n_envoie_pas_a_une_autre(self):
        self.assertTrue(est_station("Cu Limoges Metropole", "Installations de traitement des eaux urbaines résiduaires d'une capacité"))
        self.assertTrue(est_station("Syndicat Interdepartemental Pour L Assainissement", "Incinération des déchets"))
        self.assertFalse(est_station("Compagnie Europeenne De Tannage", "Tanneries"))


if __name__ == "__main__":
    unittest.main()
