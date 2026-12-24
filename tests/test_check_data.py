"""Tests du contrôle qualité des données : python -m unittest discover -s tests"""
import datetime as dt
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "scripts"))

import check_data as cd  # noqa: E402
from build_sols import fusionner  # noqa: E402

SPEC = {
    "columns": ["code", "nom", "lon", "lat", "no3_max", "no3_date"],
    "min_rows": 1,
    "values": {"no3_max": (1000, 100)},
    "dates": ["no3_date"],
    "date_max_age": 400,
    "recent_within": 120,
}
COLS = SPEC["columns"]
TODAY = dt.date.today().isoformat()


def table(rows):
    return {"columns": list(COLS), "rows": [list(r) for r in rows]}


def run(rows, fix=False):
    b = cd.Bilan("test")
    d = table(rows)
    cd.check_table(d, SPEC, b, fix, "inexistant.json")
    return b, d


class Territoire(unittest.TestCase):
    def test_metropole_et_outre_mer(self):
        self.assertTrue(cd.en_france(2.35, 48.85))  # Paris
        self.assertTrue(cd.en_france(9.45, 42.70))  # Bastia
        self.assertTrue(cd.en_france(55.45, -20.88))  # Saint-Denis de La Réunion
        self.assertTrue(cd.en_france(-61.53, 16.24))  # Pointe-à-Pitre
        self.assertTrue(cd.en_france(-52.33, 4.93))  # Cayenne

    def test_hors_france(self):
        self.assertFalse(cd.en_france(10.2009, 52.1316))  # site breton projeté en Allemagne
        self.assertFalse(cd.en_france(-133.6, -88.3))
        self.assertFalse(cd.en_france(None, 48.0))


class Table(unittest.TestCase):
    def test_fichier_sain(self):
        b, _ = run([["1", "A", 2.0, 47.0, 12.0, TODAY]])
        self.assertEqual(b.errors, [])
        self.assertEqual(b.info["rows"], 1)
        self.assertEqual(b.info["derniere_mesure"], TODAY)

    def test_colonne_manquante(self):
        b = cd.Bilan("t")
        cd.check_table({"columns": ["code", "nom"], "rows": []}, SPEC, b, False, "x.json")
        self.assertIn("colonnes manquantes", b.errors[0])

    def test_point_hors_france_erreur_puis_correction(self):
        rows = [["1", "A", 2.0, 47.0, 12.0, TODAY], ["2", "B", 10.2, 52.1, 12.0, TODAY]]
        b, _ = run(rows)
        self.assertTrue(any("hors de France" in e for e in b.errors))
        b, d = run(rows, fix=True)
        self.assertEqual(b.errors, [])
        self.assertEqual(len(d["rows"]), 1)
        self.assertEqual(d["controle"]["hors_territoire"], 1)

    def test_valeurs_negatives_et_impossibles(self):
        b, _ = run([["1", "A", 2.0, 47.0, -1.0, TODAY], ["2", "B", 2.0, 47.0, 5000.0, TODAY]])
        self.assertTrue(any("négatives" in e for e in b.errors))
        self.assertTrue(any("impossibles" in e for e in b.errors))

    def test_valeur_exceptionnelle_signalee_sans_erreur(self):
        b, d = run([["1", "A", 2.0, 47.0, 440.0, TODAY]], fix=True)
        self.assertEqual(b.errors, [])
        self.assertTrue(any("exceptionnelles" in w for w in b.warnings))
        self.assertEqual(d["rows"][0][4], 440.0)  # aucune valeur n'est modifiée

    def test_dates(self):
        futur = (dt.date.today() + dt.timedelta(days=30)).isoformat()
        b, _ = run([["1", "A", 2.0, 47.0, 1.0, futur], ["2", "B", 2.0, 47.0, 1.0, "pas une date"]])
        self.assertTrue(any("futur" in e for e in b.errors))
        self.assertTrue(any("illisibles" in e for e in b.errors))

    def test_source_figee(self):
        vieux = (dt.date.today() - dt.timedelta(days=200)).isoformat()
        b, _ = run([["1", "A", 2.0, 47.0, 1.0, vieux]])
        self.assertTrue(any("plus à jour" in w for w in b.warnings))

    def test_plancher(self):
        b = cd.Bilan("t")
        cd.check_table(table([]), {**SPEC, "min_rows": 10}, b, False, "x.json")
        self.assertTrue(any("plancher" in e for e in b.errors))


class Sols(unittest.TestCase):
    def test_fusion_des_doublons(self):
        rows = [
            ["S1", "Cokerie", "Drocourt", "En cours", 2.9, 50.4, [], ""],
            ["S1", "Cokerie", "Rouvroy", "En cours", 2.9, 50.4, [], ""],
            ["S1", "Cokerie", "Drocourt", "En cours", 2.9, 50.4, [], ""],
            ["S2", "Décharge", "Reims", "Clôturée", 4.0, 49.2, [], ""],
        ]
        details = [{"insee": [c]} for c in ("62276", "62724", "62276", "51454")]
        out, suite = fusionner(rows, details)
        self.assertEqual(len(out), 2)
        self.assertEqual(suite[0]["insee"], ["62276", "62724"])
        self.assertEqual(out[0][2], "Drocourt, Rouvroy")


class DonneesPubliees(unittest.TestCase):
    """Les fichiers réellement publiés passent le contrôle (hors fraîcheur)."""

    def test_aucune_erreur(self):
        for name in cd.SPECS:
            b = cd.check_dataset(name, fix=False, stale_is_error=False)
            self.assertEqual(b.errors, [], f"{name} : {b.errors}")
        for rel, minimum in cd.GEO.items():
            b = cd.check_geo(rel, minimum)
            self.assertEqual(b.errors, [], f"{rel} : {b.errors}")


if __name__ == "__main__":
    unittest.main()
