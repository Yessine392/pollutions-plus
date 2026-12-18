"""Tests des collectes chlordécone et air annuel (sans réseau) : python -m unittest discover -s tests"""
import datetime as dt
import json
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "scripts"))

import build_air_annuel as air  # noqa: E402
import build_chlordecone as chl  # noqa: E402

HEAD = ";".join(f'"{h}"' for h in [
    "Date de début", "Date de fin", "Organisme", "code zas", "Zas", "code site", "nom site", "type d'implantation",
    "Polluant", "type d'influence", "discriminant", "Réglementaire", "type d'évaluation", "procédure de mesure",
    "type de valeur", "valeur", "valeur brute", "unité de mesure", "taux de saisie", "couverture temporelle",
    "couverture de données", "code qualité", "validité"])


def ligne(heure, site, pol, val, ok="1", h=1, unite="µg-m3"):
    d0 = dt.datetime(2024, 1, 1, heure)
    d1 = d0 + dt.timedelta(hours=h)
    vals = [d0.strftime("%Y/%m/%d %H:%M:%S"), d1.strftime("%Y/%m/%d %H:%M:%S"), "A", "z", "Z", site, "Nom", "u", pol,
            "f", "A", "Oui", "x", "p", "moy", val, val, unite, "", "", "", "A", ok]
    return ";".join(f'"{v}"' for v in vals)


class AirAnnuel(unittest.TestCase):
    def test_moyenne_ponderee_doublons_invalides(self):
        txt = "\n".join([
            HEAD,
            ligne(0, "FR1", "NO2", "10"),
            ligne(1, "FR1", "NO2", "20"),
            ligne(1, "FR1", "NO2", "99"),  # même heure : ignorée
            ligne(2, "FR1", "NO2", "50", ok="-1"),  # invalide
            ligne(0, "FR1", "PM2.5", "5,5", h=24),  # moyenne journalière
            ligne(0, "FR1", "SO2", "3"),  # polluant non suivi
            ligne(3, "FR1", "NO2", "0,02", unite="mg-m3"),
        ])
        r = air.parse_day(txt)
        self.assertEqual(r[("FR1", "no2")], [50.0, 3.0])
        self.assertEqual(r[("FR1", "pm25")], [5.5 * 24, 24.0])
        self.assertNotIn(("FR1", "so2"), r)

    def test_entete_inattendu(self):
        with self.assertRaises(RuntimeError):
            air.parse_day('"a";"b"\n"1";"2"')


class Chlordecone(unittest.TestCase):
    def test_agregats(self):
        riv = [
            {"code_station": "S1", "libelle_station": "Rivière A", "date_prelevement": "2021-03-01", "resultat": 0.5, "code_remarque": "1", "code_unite": "133", "code_support": "3", "longitude": -61.0, "latitude": 14.7},
            {"code_station": "S1", "libelle_station": "Rivière A", "date_prelevement": "2023-03-01", "resultat": 0.01, "code_remarque": "2", "code_unite": "133", "code_support": "3", "longitude": -61.0, "latitude": 14.7},
            # sédiments en µg/kg : écartés
            {"code_station": "S1", "libelle_station": "Rivière A", "date_prelevement": "2023-04-01", "resultat": 900, "code_remarque": "1", "code_unite": "129", "code_support": "6", "longitude": -61.0, "latitude": 14.7},
        ]
        nap = [{"bss_id": "B1", "code_bss": "X/1", "nom_commune_actuel": "La Trinité", "date_debut_prelevement": "2024-01-31T00:00:00Z", "resultat": 31.9, "code_remarque_analyse": 1, "code_unite": "133", "longitude": -60.97, "latitude": 14.71}]
        ep = [
            {"code_commune": "97230", "nom_commune": "LA TRINITE", "date_prelevement": "2024-05-01T08:00:00Z", "resultat_numerique": 0, "resultat_alphanumerique": "<0,03"},
            {"code_commune": "97230", "nom_commune": "LA TRINITE", "date_prelevement": "2024-06-01T08:00:00Z", "resultat_numerique": 0.12, "resultat_alphanumerique": "0,12"},
        ]

        def fake(path, params, tries=4):
            if params.get("page", 1) > 1 or not params.get("date_debut_prelevement", params.get("date_min_prelevement", "")).startswith("2024") and "nappes" in path:
                return {"data": []}
            y = (params.get("date_debut_prelevement") or params.get("date_min_prelevement"))[:4]
            src = riv if "rivieres" in path else nap if "nappes" in path else ep
            key = "date_prelevement" if "nappes" not in path else "date_debut_prelevement"
            return {"data": [r for r in src if r[key][:4] == y], "next": None}

        with tempfile.TemporaryDirectory() as tmp, mock.patch.object(chl, "get", fake), mock.patch.object(chl, "OUT", Path(tmp) / "c.json"):
            chl.main()
            d = json.loads((Path(tmp) / "c.json").read_text())
        rows = {r[0]: dict(zip(d["columns"], r)) for r in d["rows"]}
        a = rows["S1"]
        self.assertEqual((a["max"], a["n"], a["nq"], a["over"]), (0.5, 2, 1, 1))
        self.assertEqual(a["moy"], 0.25)  # sous la limite de quantification : compté 0
        self.assertEqual(a["max_annuel"][d["annees"].index("2021")], 0.5)
        self.assertEqual(rows["B1"]["milieu"], "nap")
        nom, mx, moy, n, nq, over = d["robinet"]["97230"][:6]
        self.assertEqual((nom, mx, n, nq, over), ("La Trinite", 0.12, 2, 1, 1))


if __name__ == "__main__":
    unittest.main()
