"""Tests des collectes de l'air fin et des pollens (sans réseau) : python -m unittest discover -s tests"""
import base64
import json
import sys
import tempfile
import unittest
from datetime import date
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "scripts"))

import build_air_fin as fin  # noqa: E402
import build_pollens as pol  # noqa: E402


class AirFin(unittest.TestCase):
    def test_codage(self):
        self.assertEqual(fin.coder(None, 400), 255)
        self.assertEqual(fin.coder(-1, 400), 0)
        self.assertEqual(fin.coder(9999, 400), 254)
        for v in (3, 15, 100, 180):
            self.assertAlmostEqual((fin.coder(v, 400) / 254) ** 2 * 400, v, delta=1.7)

    def test_cellules_en_france(self):
        c = set(fin.cellules())
        rang = lambda lat, lon: round((lat - 41.2) / 0.2) * 63 + round((lon + 5.5) / 0.25)
        self.assertIn(rang(48.8, 2.25), c)  # Paris
        self.assertIn(rang(42.2, 9.0), c)  # Corse
        self.assertNotIn(rang(40.0 + 11, 0.0), c)  # Angleterre
        self.assertNotIn(rang(46.0, -5.0), c)  # Atlantique
        self.assertTrue(1500 < len(c) < 1750)

    def passer(self, valeur):
        heures = [f"2026-12-24T{h:02d}:00" for h in range(3)]
        faux = lambda pts: [{"hourly": {"time": heures, **{k: [valeur, valeur, None] for k in fin.MAXI}}} for _ in pts]
        with tempfile.TemporaryDirectory() as t, mock.patch.multiple(fin, demander=faux, cellules=lambda: [0, 64], MINUTE=1e9), mock.patch.object(sys, "argv", ["x", t]):
            fin.main()
            return json.loads((Path(t) / "ozone.json").read_text())

    def test_fichier(self):
        d = self.passer(100.0)
        self.assertEqual(base64.b64decode(d["v"]), bytes([127, 127, 127, 127, 255, 255]))
        self.assertEqual((d["lat0"], d["lon0"], d["nx"], d["cellules"]), (41.2, -5.5, 63, [0, 64]))

    def test_collecte_vide_refusee(self):
        with self.assertRaises(SystemExit):
            self.passer(None)


class Pollens(unittest.TestCase):
    def test_semaine(self):
        self.assertIsNone(pol.semaine([1] * 6, 50))
        self.assertIsNone(pol.semaine([1] * 6 + [None], 50))
        niveau, jours = pol.semaine([0, 49, 50, 80, 0, 0, 0], 50)
        self.assertEqual(jours, 2)
        self.assertAlmostEqual(0.05 * 2000 ** ((niveau - 1) / 253), 1.6, delta=0.05)
        self.assertEqual(pol.semaine([0] * 7, 50), (0, 0))

    def test_maximums(self):
        self.assertEqual(pol.maximums([1] * 23 + [9] + [None] * 10 + [2] * 14), [9, None])

    def test_saison(self):
        self.assertEqual(pol.saison(date(2026, 12, 24)), 2026)
        self.assertEqual(pol.saison(date(2027, 3, 1)), 2026)
        self.assertEqual(pol.saison(date(2027, 4, 1)), 2027)

    def test_rangs_emboites(self):
        # un sommet sur quatre passe à la maille double, un sur seize à la suivante
        r = [pol.rang(i, j) for i in range(64) for j in range(64)]
        self.assertAlmostEqual(sum(x < 2 for x in r) / len(r), 1 / 4, delta=0.01)
        self.assertAlmostEqual(sum(x == 0 for x in r) / len(r), 1 / 16, delta=0.01)

    def test_reprise_apres_quota(self):
        pts = [[5.0, 45.0, 0], [6.0, 45.0, 2]]
        appels = []

        def faux(points, debut, fin_):
            appels.append(len(points))
            if len(appels) == 2:
                return None
            n = ((fin_ - debut).days + 1) * 24
            return [{"hourly": {k: [100.0] * n for k in pol.ESPECES}} for _ in points]

        class Jour(date):
            @classmethod
            def today(cls):
                return cls(2026, 12, 24)

        with tempfile.TemporaryDirectory() as t, mock.patch.multiple(pol, SORTIE=Path(t) / "p.json", maille=lambda: pts, demander=faux, PAR_REQUETE=1, MINUTE=1e9, date=Jour), mock.patch.object(sys, "argv", ["x"]):
            pol.main()
            d, niveaux, _ = pol.lire()
            self.assertEqual((niveaux[0] == 255, niveaux[-1]), (False, 255))
            pol.main()
            d, niveaux, jours = pol.lire()
            self.assertNotIn(255, niveaux)
            self.assertEqual((d["annee"], d["updated"], jours[0]), (2026, "2026-12-24", 7))
            pol.main()  # tout est lu : aucun nouvel appel
        self.assertEqual(len(appels), 3)


if __name__ == "__main__":
    unittest.main()
