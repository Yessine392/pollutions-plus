"""Tests de la collecte des feux et de leur fumée (sans réseau) : python -m unittest discover -s tests"""
import datetime as dt
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "scripts"))

try:
    import numpy as np

    import build_feux as feux
except ImportError:  # numpy n'est installé que par la collecte
    np = None


@unittest.skipIf(np is None, "numpy absent")
class Feux(unittest.TestCase):
    def test_fumee_codee_sur_un_octet_a_trois_pour_cent_pres(self):
        v = np.array([0, 0.3, 0.6, 5, 50, 89, 1500])
        lu = np.where(feux.coder(v) == 0, 0, 2.0 ** (feux.coder(v) / 23) - 1)
        self.assertEqual(lu[:2].tolist(), [0, 0])
        self.assertTrue((np.abs(lu[2:] - v[2:]) / (1 + v[2:]) < 0.016).all())

    def test_moyenne_du_jour_a_cheval_sur_deux_fichiers(self):
        jour = next(j for j in (dt.date(2026, 7, 1) + dt.timedelta(days=k) for k in range(200)) if self.debut(j) % feux.HEURES > feux.HEURES - 20)
        n = self.debut(jour) // feux.HEURES
        blocs = {k: (np.arange(feux.HEURES) + k * feux.HEURES - self.debut(jour)).reshape(1, 1, -1).astype("f4") for k in (n, n + 1)}
        self.assertAlmostEqual(float(feux.moyenne_du_jour(jour, blocs.get)[0, 0]), 11.5)
        self.assertIsNone(feux.moyenne_du_jour(jour, {n: blocs[n]}.get))

    @staticmethod
    def debut(j):
        return int(dt.datetime(j.year, j.month, j.day, tzinfo=dt.timezone.utc).timestamp() // 3600)

    def test_stations_heures_valides_seulement(self):
        tete = "code site;Polluant;valeur;validité\n"
        lignes = "".join(f"FR1;PM10;{40 if h < 20 else 900};{1 if h < 20 else -1}\nFR2;PM10;10;{1 if h < 17 else 0}\nFR3;NO2;10;1\n" for h in range(24))
        self.assertEqual(feux.moyennes_stations(tete + lignes), {"FR1": 40.0})

    def test_article_rendu_au_nom_de_la_commune(self):
        communes = {"Le Porge", "Les Arcs", "L'Argentière-la-Bessée", "Corte"}
        for nom, attendu in (("Porge", "Le Porge"), ("Arcs", "Les Arcs"), ("Argentière-la-Bessée", "L'Argentière-la-Bessée"), ("Corte", "Corte"), ("Inconnue", "Inconnue")):
            self.assertEqual(feux.nom_complet(nom, communes), attendu)
