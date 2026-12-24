"""Tests de la veille (sans réseau) : python -m unittest discover -s tests"""
import re
import sys
import unittest
from pathlib import Path

RACINE = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(RACINE / "scripts"))

import veille  # noqa: E402


class AirOutremer(unittest.TestCase):
    def test_trous(self):
        plein = {"times": ["2026-12-24T00:00"], "values": {"pm2_5": [[None, 4.2]]}, "wind": {"u": [[1.0]]}}
        self.assertEqual(veille.trous_air(plein), "")
        self.assertIn("grille vide", veille.trous_air({"times": []}))
        self.assertIn("ozone", veille.trous_air({**plein, "values": {"pm2_5": [[4.2]], "ozone": [[None]]}}))
        self.assertEqual(veille.trous_air({**plein, "wind": None}), "pas de vent")

    def test_memes_zones_que_le_site(self):
        ts = (RACINE / "src/lib/outremer.ts").read_text(encoding="utf-8")
        bloc = ts.split("export const ZONES_AIR", 1)[1].split("};", 1)[0]
        self.assertEqual(tuple(re.findall(r"^  (\w+): \[", bloc, re.M)), veille.ZONES_AIR)


class Envois(unittest.TestCase):
    def test_chaque_collecte_reessaie_son_envoi(self):
        """Deux collectes qui publient à la même seconde : la seconde doit réessayer au lieu d'échouer."""
        for f in sorted((RACINE / ".github/workflows").glob("data-*.yml")):
            texte = f.read_text(encoding="utf-8")
            if "git push" in texte:
                self.assertRegex(texte, r"git push[^\n]*&& exit 0", f.name)


if __name__ == "__main__":
    unittest.main()
