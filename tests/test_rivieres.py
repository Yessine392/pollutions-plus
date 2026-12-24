import datetime as dt
import importlib.util
import unittest
from pathlib import Path

spec = importlib.util.spec_from_file_location("build_rivieres", Path(__file__).parent.parent / "scripts" / "build_rivieres.py")
br = importlib.util.module_from_spec(spec)
spec.loader.exec_module(br)


class Retards(unittest.TestCase):
    """Une agence ou un territoire qui cesse de publier garde ses 24 derniers mois ; les autres, la fenêtre courante."""

    def setUp(self):
        self.fetch = br.fetch
        self.depts = br.DEPTS
        br.DEPTS = ["08", "972"]
        self.base = [
            ("08", "02001", "2024-12-09"), ("08", "02001", "2023-01-05"), ("08", "02001", "2022-11-01"),  # Rhin-Meuse, à l'arrêt
            ("08", "03001", "2026-06-01"), ("08", "03001", "2024-06-01"),  # Seine-Normandie, à jour
            ("972", "08205101", "2024-12-18"), ("972", "08205101", "2021-01-01"),
        ]
        br.fetch = lambda code, d, a, b: [
            {"code_station": s, "date_prelevement": j} for dep, s, j in self.base if dep == d and a.isoformat() <= j <= b.isoformat()
        ]

    def tearDown(self):
        br.fetch, br.DEPTS = self.fetch, self.depts

    def test_periodes(self):
        end = dt.date(2026, 12, 24)
        lues, periodes = br.collecter(end - br.DEUX_ANS, end)
        self.assertEqual(list(periodes), ["02", "972"])
        self.assertEqual(periodes["972"][1], dt.date(2024, 12, 18))
        jours = lambda d: sorted((r["code_station"], r["date_prelevement"]) for r in lues["no3", d])
        self.assertEqual(jours("08"), [("02001", "2023-01-05"), ("02001", "2024-12-09"), ("03001", "2026-06-01")])
        self.assertEqual(jours("972"), [("08205101", "2024-12-18")])

    def test_quelques_stations_encore_suivies(self):
        """Une station sur trois publie encore : les deux autres restent, et ses analyses récentes aussi."""
        self.base = [("08", s, j) for s, j in [
            ("01001", "2024-12-10"), ("01001", "2022-12-20"), ("01002", "2024-11-05"),
            ("01003", "2024-10-01"), ("01003", "2025-09-10"),
        ]]
        end = dt.date(2026, 12, 24)
        lues, periodes = br.collecter(end - br.DEUX_ANS, end)
        self.assertEqual(periodes, {"01": (dt.date(2022, 12, 11), dt.date(2025, 9, 10))})
        self.assertEqual(len(lues["no3", "08"]), 5)


if __name__ == "__main__":
    unittest.main()
