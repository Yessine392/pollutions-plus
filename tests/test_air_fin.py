"""Tests des collectes de l'air fin et des pollens (sans réseau) : python -m unittest discover -s tests"""
import base64
import json
import math
import sys
import tempfile
import unittest
from datetime import date, datetime, timezone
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
        rang = lambda lat, lon: round((lat - 41.05) / 0.1) * 156 + round((lon + 5.55) / 0.1)
        self.assertIn(rang(48.85, 2.35), c)  # Paris
        self.assertIn(rang(42.25, 9.05), c)  # Corse
        self.assertNotIn(rang(51.05, 0.05), c)  # Angleterre
        self.assertNotIn(rang(46.05, -5.05), c)  # Atlantique
        self.assertTrue(7900 < len(c) < 8300)

    def test_voisinage_complet(self):
        # la fiche et la carte lisent quatre points de chaque côté d'un lieu : aucun ne doit manquer en France
        c = set(fin.cellules())
        for nom, lat, lon in (("Nice", 43.704, 7.266), ("Strasbourg", 48.573, 7.752), ("Lille", 50.629, 3.057), ("Brest", 48.39, -4.486), ("Menton", 43.775, 7.5), ("Bonifacio", 41.387, 9.159), ("Ouessant", 48.457, -5.096)):
            j, i = math.floor((lat - 41.05) / 0.1), math.floor((lon + 5.55) / 0.1)
            manquants = [(y, x) for y in range(j - 1, j + 3) for x in range(i - 1, i + 3) if y * 156 + x not in c]
            self.assertEqual(manquants, [], nom)

    def test_periode(self):
        # d'hier minuit à Paris (23 h UTC en hiver, 22 h en été), cinq jours au plus
        t = datetime(2026, 12, 24, 12, tzinfo=timezone.utc)
        h = fin.periode(t, 4e9)
        self.assertEqual((datetime.fromtimestamp(h[0], timezone.utc).isoformat(), len(h)), ("2026-12-22T23:00:00+00:00", 120))
        self.assertEqual(datetime.fromtimestamp(fin.periode(t.replace(month=7), 4e9)[0], timezone.utc).hour, 22)
        self.assertEqual(len(fin.periode(t, int(t.timestamp()))), 37)

    def passer(self, valeur, fin_prevision=4e9):
        heures = []

        def faux(k, h, duree):
            heures.append(len(h))
            return [[_Serie([valeur] * (len(h) - 1) + [None])] * 156]

        meta = json.dumps({"data_end_time": fin_prevision, "chunk_time_length": 193}).encode()
        with tempfile.TemporaryDirectory() as t, mock.patch.multiple(fin, telecharger=lambda c: meta, lire=faux, cellules=lambda: [0, 64]), mock.patch.object(sys, "argv", ["x", t]):
            fin.main()
            return json.loads((Path(t) / "ozone.json").read_text())

    def test_fichier(self):
        d = self.passer(100.0)
        octets = base64.b64decode(d["v"])
        self.assertEqual((octets[:2], octets[-2:], len(octets)), (bytes([254, 254]), bytes([255, 255]), 2 * len(d["heures"])))
        self.assertEqual((d["lat0"], d["lon0"], d["nx"], d["cellules"]), (41.05, -5.55, 156, [0, 64]))
        self.assertTrue(d["heures"][0].endswith("T00:00"))
        self.assertEqual((d["max"], self.passer(5000.0)["max"]), (100, 400))  # son propre maximum, sous le plafond

    def test_modele_a_zero_refuse(self):
        with self.assertRaises(SystemExit):
            self.passer(0.0)

    def test_collecte_vide_refusee(self):
        with self.assertRaises(SystemExit):
            self.passer(None)

    def test_prevision_trop_courte_refusee(self):
        with self.assertRaises(SystemExit):
            self.passer(100.0, int(datetime.now(timezone.utc).timestamp()) + 3600)


class _Serie(list):
    def tolist(self):
        return list(self)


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
