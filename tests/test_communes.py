"""Tests de la liste des communes (sans réseau) : python -m unittest discover -s tests"""
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "scripts"))

import build_communes as bc  # noqa: E402


class TestCommunes(unittest.TestCase):
    def test_anciens_codes(self):
        pt = {"coordinates": [2.35, 48.86]}
        v, anciens = bc.assembler(
            [
                {"code": "75056", "nom": "Paris", "centre": pt, "anciensCodes": []},
                {"code": "01033", "nom": "Valserhône", "centre": pt, "anciensCodes": ["01091"]},
            ],
            [{"code": "01033", "chefLieu": "01033"}, {"code": "01205", "chefLieu": "01033"}, {"code": "99001", "chefLieu": "99999"}],
        )
        self.assertEqual(v["75056"], ["Paris", 2.35, 48.86])
        self.assertEqual((anciens["01091"], anciens["01205"], anciens["75101"]), ("01033", "01033", "75056"))
        self.assertNotIn("01033", anciens)  # code toujours actuel
        self.assertNotIn("99001", anciens)  # chef-lieu inconnu


if __name__ == "__main__":
    unittest.main()
