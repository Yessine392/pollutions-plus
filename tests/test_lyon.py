"""Tests de la préparation de Lyon rue par rue (sans réseau) : python -m unittest discover -s tests"""
import gzip
import json
import struct
import sys
import tempfile
import unittest
from pathlib import Path

RACINE = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(RACINE / "scripts"))
import build_lyon as bl  # noqa: E402


def lire_varints(b):
    v = d = 0
    for o in b:
        v |= (o & 127) << d
        d += 7
        if o < 128:
            yield (v >> 1) ^ -(v & 1)
            v = d = 0


class TestLyon(unittest.TestCase):
    def test_immeubles_en_ecarts(self):
        b = bl.coder_batiments([([[(-3, 5), (400, 5), (400, 900)]], 1700, 210), ([[(410, 900), (420, 900), (420, 890)]], 1690, 90)])
        self.assertEqual(list(lire_varints(b)), [1, 1700, 210, 3, -3, 5, 403, 0, 0, 895, 1, 1690, 90, 3, 10, 0, 10, 0, 0, -10])

    def test_nuit_mediane_de_la_derniere_annee_validee(self):
        nuit = lambda an, v, ok="True", st="A": {"id_capteur": st, "validee": ok, "lnight": v, "date": f"{an}-03-01"}
        l = [nuit(2021, "50,0")] * 5 + [nuit(2022, "60,5"), nuit(2022, "61"), nuit(2022, "75")] + [nuit(2023, "10", "False")] * 9 + [nuit(2022, "1", st="B")]
        self.assertEqual(bl.mediane_nuits(l, "A", 3), (2022, 61.0, 3))
        self.assertEqual(bl.mediane_nuits(l, "A", 4), (2021, 50.0, 5))  # trop peu de nuits en 2022
        self.assertIsNone(bl.mediane_nuits(l, "C", 1))

    def test_page_de_maintenance_refusee(self):
        with tempfile.TemporaryDirectory() as t:
            f = Path(t) / "page.html"
            f.write_text("<!DOCTYPE html><title>Maintenance</title>")
            with self.assertRaises(SystemExit):
                bl.lire(f.as_uri(), Path(t), "sis.json")
            self.assertFalse((Path(t) / "sis.json").exists())

    def test_les_deux_fichiers_vont_ensemble(self):
        d = json.loads((RACINE / "public/data/lyon.json").read_text())
        brut = gzip.decompress((RACINE / "public/data/lyon/ville.bin").read_bytes())
        tete = struct.unpack_from("<8I", brut)
        self.assertEqual(tete[7], d["immeubles"])
        self.assertEqual(32 + sum(tete[:7]), len(brut))


if __name__ == "__main__":
    unittest.main()
