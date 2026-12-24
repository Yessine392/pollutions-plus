"""Tests de la collecte pollution lumineuse (sans réseau) : python -m unittest discover -s tests"""
import json
import shutil
import sqlite3
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "scripts"))

import build_lumiere as bl  # noqa: E402

MOIS = [f"{a}-{m:02d}" for a in range(2014, 2026) for m in range(1, 13)]


def gpkg(path, n=30001):
    """GeoPackage minimal au schéma du Cerema : Paris éteint, une commune sombre, des communes stables."""
    db = sqlite3.connect(path)
    db.execute("create table gpkg_contents (table_name text, data_type text)")
    db.execute("insert into gpkg_contents values ('vecteur_extinction_communes', 'features')")
    cols = ", ".join(f'"{m}" REAL' for m in MOIS)
    db.execute(
        f'create table vecteur_extinction_communes (fid integer primary key, geom blob, code_insee text, nom text, code_dep text, code_reg text, population integer, d_extinct text, d_renov text, d_abandon text, d_extens text, changes_EP text, {cols})'
    )
    rows = [("75056", "Paris", 2100000, None, "2022-10", None, None, "R", [80.0] * 96 + [47.0] * 48)]
    rows.append(("50082", "Bricquebec", 5893, "2018-12, 2022-11", None, None, None, "E", [7.0] * 48 + [0.35] * 96))
    rows.append(("05001", "Sombre", 100, None, None, None, None, "HT", [0.05] * 144))
    rows.append(("2A004", "Ajaccio", 70000, None, None, "2020-01", "2021-05", "AD", [10.0] * 72 + [None] * 2 + [14.0] * 70))
    for i in range(n - len(rows)):
        rows.append((f"{10000 + i:05d}", f"C{i}", 500, None, None, None, None, "X", [1.0] * 144))
    q = ", ".join("?" * (10 + len(MOIS)))
    for code, nom, pop, de, dr, da, dd, ch, vals in rows:
        db.execute(
            f'insert into vecteur_extinction_communes (geom, code_insee, nom, code_dep, code_reg, population, d_extinct, d_renov, d_abandon, d_extens, changes_EP, {", ".join(chr(34) + m + chr(34) for m in MOIS)}) values (?, {q})',
            [b"", code, nom, code[:2], "11", pop, de, dr, da, dd, ch, *vals],
        )
    db.commit()
    db.close()


class Lumiere(unittest.TestCase):
    def test_pratique(self):
        self.assertEqual(bl.PRATIQUES[bl.pratique("ER")], "E")
        self.assertEqual(bl.PRATIQUES[bl.pratique("DR")], "R")
        self.assertEqual(bl.PRATIQUES[bl.pratique("AD")], "A")
        # rallumée après la dernière extinction : abandon ; éteinte de nouveau ensuite : extinction
        self.assertEqual(bl.PRATIQUES[bl.pratique("AER", "2022-11", "2025-01")], "A")
        self.assertEqual(bl.PRATIQUES[bl.pratique("AE", "2017-12, 2020-11, 2022-11", "2021-07")], "E")
        self.assertEqual(bl.PRATIQUES[bl.pratique("HT")], "HT")
        self.assertEqual(bl.PRATIQUES[bl.pratique("X")], "X")
        self.assertEqual(bl.PRATIQUES[bl.pratique(None)], "HT")

    def test_build(self):
        with tempfile.TemporaryDirectory() as tmp:
            src = Path(tmp) / "src.gpkg"
            gpkg(src)
            out = Path(tmp)
            with mock.patch.object(bl, "gpkg_url", return_value=("x", "2026-06-15")), mock.patch.object(
                bl, "fetch_to", side_effect=lambda url, path: shutil.copy(src, path)
            ), mock.patch.object(bl, "OUT", out / "lumiere.json"), mock.patch.object(bl, "OUT_DETAIL", out / "lumiere-communes.json"):
                bl.main()
            d = json.loads((out / "lumiere.json").read_text())
            det = json.loads((out / "lumiere-communes.json").read_text())
        self.assertEqual(d["annees"], list(range(2014, 2026)))
        # Paris : 47 en 2025, -41 % depuis 2014-2015, extinction partielle
        self.assertEqual(d["v"]["75056"], [47.0, -41, 1])
        # Bricquebec : éteint, -95 %
        self.assertEqual(d["v"]["50082"][2], 0)
        self.assertLess(d["v"]["50082"][1], -90)
        # commune trop sombre : pas d'évolution calculée
        self.assertEqual(d["v"]["05001"], [0.05, None, 5])
        # mois manquants ignorés dans la moyenne annuelle
        self.assertEqual(det["v"]["2A004"][2][6], 14.0)
        self.assertEqual(d["france"]["pratiques"]["E"], 1)
        # Paris (extinction partielle) ne compte pas dans les habitants des communes qui éteignent
        self.assertEqual(d["france"]["pop_extinction"], 5893)
        self.assertEqual(d["france"]["top_extinction"][0][:2], ["50082", "Bricquebec"])
        self.assertEqual(d["france"]["top_extinction"][0][3], "2018-12")
        self.assertEqual(det["v"]["50082"][4], "2018-12, 2022-11")


if __name__ == "__main__":
    unittest.main()
