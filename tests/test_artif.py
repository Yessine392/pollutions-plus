"""Tests de la collecte artificialisation (sans réseau) : python -m unittest discover -s tests"""
import json
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "scripts"))

import build_artif as ba  # noqa: E402


def conso_csv(sep=";"):
    years = range(11, 25)
    head = ["idcom", "idcomtxt", "iddep"]
    for y in years:
        head += [f"naf{y}art{y + 1}"] + [f"art{y}{k}{y + 1}" for k in ("hab", "act", "inc", "mix", "fer", "rou")]
    head += ["naf11art25", "pop11", "pop22", "surfcom2025", "artcom1125"]
    rows = []
    # 01001 : 1 ha d'habitat par an et 0,5 ha de route en 2013, surface 1 000 ha (en m² comme le fichier réel)
    for code, nom, dep, hab, rou, surf in (("01001", "L'Abergement", "01", 10000, 5000, 1e7), ("2A004", "Ajaccio", "2A", 50000, 0, 8e7)):
        r = [code, nom, dep]
        tot = 0
        for y in years:
            rr = rou if y == 13 else 0
            r += [hab + rr, hab, 0, 0, 0, 0, rr]
            tot += hab + rr
        r += [tot, 700, 860, surf, round(tot / surf * 100, 2)]
        rows.append(r)
    return "\n".join(sep.join(str(x) for x in r) for r in [head, *rows])


OCS = """commune_code,nom,millesimes_1,pourcent_artif_1,surface_artif_1,millesimes_2,pourcent_artif_2,surface_artif_2,flux_surface_1_2,flux_percent_1_2,departement_code
01001,L'Abergement,2018,6.60,1031178.3,2021,6.61,1033036.7,1858.38,0.01,01
2A004,Ajaccio,2017,20.1,1,2020,20.5,1,12000,0.4,2A"""
IMP = OCS.replace("artif", "imper").replace("6.61", "2.84").replace("20.5", "12.2")


class Artif(unittest.TestCase):
    def run_build(self, conso_raw):
        def fake_fetch(url, tries=4, timeout=300):
            if "/datasets/?" in url or url.endswith("/"):
                raise OSError("pas d'API dans les tests")
            if url == ba.CONSO_FALLBACK:
                return conso_raw.encode()
            if url == ba.OCS_FALLBACK:
                return OCS.encode()
            if url == ba.IMP_FALLBACK:
                return IMP.encode()
            raise AssertionError(url)

        with tempfile.TemporaryDirectory() as tmp, mock.patch.object(ba, "fetch", fake_fetch), mock.patch.object(ba, "OUT", Path(tmp) / "a.json"), mock.patch.object(ba, "OUT_DETAIL", Path(tmp) / "d.json"):
            ba.main()
            return json.loads((Path(tmp) / "a.json").read_text()), json.loads((Path(tmp) / "d.json").read_text())

    def test_m2_vers_hectares(self):
        light, heavy = self.run_build(conso_csv())
        self.assertEqual(light["periode"], [2011, 2025])
        ha, pct, ocs, imp = light["v"]["01001"]
        self.assertAlmostEqual(ha, 14.5)  # 14 × 1 ha + 0,5 ha, malgré des valeurs en m²
        self.assertAlmostEqual(pct, 1.45, places=2)
        self.assertEqual((ocs, imp), (6.6, 2.8))
        d = dict(zip(heavy["columns"], heavy["v"]["01001"]))
        self.assertEqual(d["annuel"][2], 1.5)
        self.assertEqual((d["hab"], d["infra"]), (14, 0.5))
        self.assertEqual(d["ocs"][:2], [2018, 2021])
        self.assertEqual(heavy["dep"]["2A"][2], 1)  # Corse : code 2A conservé
        self.assertEqual(light["france"]["top"][0][1], "Ajaccio")
        self.assertEqual(light["france"]["annuel"][0], 6)  # 1 + 5 ha en 2011

    def test_separateur_virgule(self):
        light, _ = self.run_build(conso_csv(","))
        self.assertAlmostEqual(light["v"]["2A004"][0], 70)

    def test_arrondissements_de_lyon(self):
        raw = conso_csv().replace("01001;L'Abergement;01", "69381;Lyon 1er Arrondissement;69").replace("2A004;Ajaccio;2A", "69382;Lyon 2e Arrondissement;69")
        light, heavy = self.run_build(raw)
        self.assertAlmostEqual(light["v"]["69123"][0], 84.5)  # 14,5 + 70 ha
        self.assertEqual(heavy["v"]["69123"][0], "Lyon")


if __name__ == "__main__":
    unittest.main()
