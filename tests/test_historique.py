"""Tests de l'archive historique (sans réseau) : python -m unittest discover -s tests"""
import datetime as dt
import gzip
import json
import os
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "scripts"))

import archive_historique as ah  # noqa: E402

D = dt.date(2026, 3, 10)


def csv_jour(day, rows):
    head = '"Date de début";"Date de fin";"Organisme";"code zas";"Zas";"code site";"nom site";"type d\'implantation";"Polluant";"type d\'influence";"discriminant";"Réglementaire";"type d\'évaluation";"procédure de mesure";"type de valeur";"valeur";"valeur brute";"unité de mesure";"taux de saisie";"couverture temporelle";"couverture de données";"code qualité";"validité"'
    lines = [head]
    for site, pol, h, v, ok in rows:
        start = f"{day.isoformat().replace('-', '/')} {h:02d}:00:00"
        lines.append(f'"{start}";"";"";"";"";"{site}";"";"";"{pol}";"";"";"";"";"";"";"{v}";"";"µg-m3";"";"";"";"A";"{ok}"')
    return "\n".join(lines)


class Series(unittest.TestCase):
    def test_set_extend_and_prepend(self):
        s = ah.serie_set(None, D, 1.0)
        s = ah.serie_set(s, D + dt.timedelta(days=3), 4.0)
        self.assertEqual(s, {"debut": "2026-03-10", "v": [1.0, None, None, 4.0]})
        s = ah.serie_set(s, D - dt.timedelta(days=2), 0.5)
        self.assertEqual(s["debut"], "2026-03-08")
        self.assertEqual(s["v"], [0.5, None, 1.0, None, None, 4.0])
        self.assertEqual(ah.serie_get(s, D), 1.0)
        self.assertIsNone(ah.serie_get(s, D + dt.timedelta(days=30)))


class Lcsqa(unittest.TestCase):
    def test_parse_keeps_valid_hours_of_the_day(self):
        rows = [("FR1", "NO2", h, "10,0", "1") for h in range(20)]
        rows += [("FR1", "NO2", 21, "999", "-1")]  # invalide
        rows += [("FR1", "O3", h, str(40 + h), "1") for h in range(24)]
        text = csv_jour(D, rows)
        # une heure de la veille dans le fichier du jour est écartée
        text += "\n" + csv_jour(D - dt.timedelta(days=1), [("FR1", "NO2", 23, "500", "1")]).split("\n")[1]
        out = ah.parse_lcsqa(text, D)
        self.assertEqual(out[("FR1", "no2")], [20, 200.0, 10.0])
        self.assertEqual(out[("FR1", "o3")][2], 63.0)

    def test_part_air_writes_station_and_summary(self):
        with tempfile.TemporaryDirectory() as tmp:
            rows = [("FR9", "PM10", h, "20", "1") for h in range(24)] + [("FR9", "NO2", h, "5", "1") for h in range(10)]
            with mock.patch.object(ah, "ARCH", Path(tmp)), mock.patch.object(ah, "HIER", D), mock.patch.object(
                ah, "lcsqa_day", lambda day: ah.parse_lcsqa(csv_jour(day, rows), day)
            ):
                ah.part_air(2)
                st = json.loads((Path(tmp) / "air/stations/FR9.json").read_text())
                self.assertEqual(st["pm10"], {"debut": "2026-03-09", "v": [20.0, 20.0]})
                self.assertNotIn("no2", st)  # 10 heures seulement : pas de moyenne journalière
                fr = json.loads((Path(tmp) / "air/zones/FR.json").read_text())
                self.assertEqual(fr["pm10"]["med"], [20.0, 20.0])
                ah.part_index()
                inv = json.loads((Path(tmp) / "index.json").read_text())
                self.assertEqual(inv["jeux"][0]["id"], "air-stations")
                self.assertEqual(inv["jeux"][0]["fin"], "2026-03-10")


class Cams(unittest.TestCase):
    def test_batch_and_daily_means(self):
        calls = []

        def fake(points, d0, d1):
            calls.append((len(points), d0, d1))
            times = [f"{(d0 + dt.timedelta(days=k)).isoformat()}T{h:02d}:00" for k in range((d1 - d0).days + 1) for h in range(24)]
            return [{"hourly": {"time": times, **{v: [2.0] * len(times) for v in ah.CAMS_VARS}}} for _ in points]

        with tempfile.TemporaryDirectory() as tmp, mock.patch.object(ah, "ARCH", Path(tmp)), mock.patch.object(
            ah, "HIER", D
        ), mock.patch.object(ah, "cams_fetch", fake), mock.patch.object(ah, "CAMS_LOT", 3), mock.patch.object(ah.time, "sleep", lambda s: None):
            ah.part_cams(5)
            self.assertEqual(calls[0][1:], (D - dt.timedelta(days=2), D))  # le plus récent d'abord
            f = json.loads((Path(tmp) / "air/cams/2026/pm25.json").read_text())
            self.assertEqual(sorted(f["jours"]), ["2026-03-08", "2026-03-09", "2026-03-10"])
            self.assertEqual(len(f["jours"]["2026-03-10"]), len(ah.LATS) * len(ah.LONS))
            calls.clear()
            ah.part_cams(5)  # le passage suivant rattrape les jours plus anciens
            self.assertEqual(calls[0][1:], (D - dt.timedelta(days=4), D - dt.timedelta(days=3)))


class Instantanes(unittest.TestCase):
    def test_copies_once_per_month(self):
        with tempfile.TemporaryDirectory() as tmp:
            data = Path(tmp) / "data"
            data.mkdir()
            (data / "eau.json").write_text('{"rows":[]}')
            with mock.patch.object(ah, "ARCH", Path(tmp) / "arch"), mock.patch.object(ah, "DATA", data):
                ah.part_instantanes()
                mois = ah.TODAY.strftime("%Y-%m")
                gz = Path(tmp) / "arch/instantanes" / mois / "eau.json.gz"
                self.assertEqual(gzip.decompress(gz.read_bytes()), b'{"rows":[]}')
                ah.part_index()
                inv = json.loads((Path(tmp) / "arch/index.json").read_text())
                self.assertEqual(inv["jeux"][-1]["mois"], {mois: ["eau"]})


if __name__ == "__main__":
    unittest.main()
