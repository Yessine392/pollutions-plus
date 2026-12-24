"""Tests de la collecte des déchets des plages (sans réseau) : python -m unittest discover -s tests"""
import io
import sys
import unittest
import zipfile
from datetime import date
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "scripts"))
import build_plages as bp  # noqa: E402


def classeur(**feuilles):
    """Un .xlsx minimal : textes partagés, nombres en clair, cellules vides absentes."""
    textes, tampon = [], io.BytesIO()

    def cellule(ref, v):
        if isinstance(v, str):
            textes.append(v)
            return f'<c r="{ref}" t="s"><v>{len(textes) - 1}</v></c>'
        return f'<c r="{ref}"/>' if v is None else f'<c r="{ref}" s="1"><v>{v}</v></c>'

    with zipfile.ZipFile(tampon, "w") as z:
        for k, lignes in enumerate(feuilles.values(), 1):
            corps = "".join(f'<row r="{i}">' + "".join(cellule(f"{chr(65 + j)}{i}", v) for j, v in enumerate(l)) + "</row>" for i, l in enumerate(lignes, 1))
            z.writestr(f"xl/worksheets/sheet{k}.xml", f"<worksheet><sheetData>{corps}</sheetData></worksheet>")
        z.writestr("xl/workbook.xml", "".join(f'<sheet name="{n}" sheetId="{k}" r:id="rId{k}"/>' for k, n in enumerate(feuilles, 1)))
        z.writestr("xl/_rels/workbook.xml.rels", "".join(f'<Relationship Id="rId{k}" Target="worksheets/sheet{k}.xml"/>' for k in range(1, len(feuilles) + 1)))
        z.writestr("xl/sharedStrings.xml", "<sst>" + "".join(f"<si><t>{t.replace('&', '&amp;')}</t></si>" for t in textes) + "</sst>")
    return zipfile.ZipFile(tampon)


PLAGES = [["BeachCode", "BeachName", "Country"], ["FR1", "Pen & Mer", "FR"], ["ES1", "Playa", "ES"]]
ENTETE = ["BeachCode", "SurveyCode", "SurveyType", "SurveyDate", "SurveyLength", "SurveyStartLatitude", "SurveyStartLongitude"]
OBJETS = ["SurveyCode", "ItemCode", "NoItems"]
SURVEILLANCE = "MSFD_monitoring"


class TestPlages(unittest.TestCase):
    def lire(self, releves, objets):
        return bp.releves(classeur(Beaches=PLAGES, Surveys=[ENTETE, *releves], Litter=[OBJETS, *objets]))

    def test_seule_la_surveillance_francaise_depuis_2023(self):
        r = self.lire(
            [
                ["FR1", 1, SURVEILLANCE, 45292, 100, 48, -4],  # 1er janvier 2024
                ["FR1", 2, "Cleaning", 45292, 100, 48, -4],
                ["FR1", 3, SURVEILLANCE, 44900, 100, 48, -4],  # 2022
                ["ES1", 4, SURVEILLANCE, 45292, 100, 43, -4],
            ],
            [[1, "J79", 12], [2, "J79", 99], [3, "J79", 99]],
        )
        self.assertEqual(list(r), ["1"])
        self.assertEqual((r["1"]["nom"], r["1"]["date"], dict(r["1"]["objets"])), ("Pen & Mer", date(2024, 1, 1), {"fragment": 12}))

    def test_substances_ecartees_et_longueur_absente(self):
        r = self.lire([["FR1", 1, SURVEILLANCE, 45292, None, 48, -4]], [[1, "J217", 500], [1, "J27", 3], [1, "J999", 2]])
        self.assertEqual(r["1"]["long"], 100)
        self.assertEqual(dict(r["1"]["objets"]), {"megot": 3, "autre": 2})

    def test_mediane_pour_100_m(self):
        r = self.lire([["FR1", k, SURVEILLANCE, 45292 + k, 50 if k == 3 else 100, 48, -4] for k in (1, 2, 3)], [[1, "J27", 10], [2, "J27", 30], [3, "J79", 40]])
        rows, annees = bp.resumer(list(r.values()))
        self.assertEqual(annees, [2023, 2024])
        self.assertEqual((rows[0]["mediane"], rows[0]["min"], rows[0]["max"]), (30, 10, 80))
        self.assertEqual(sum(rows[0]["parts"]), 1)

    def test_chaque_code_dans_une_seule_famille(self):
        codes = [c for v in bp.CATEGORIES.values() for c in v.split()]
        self.assertEqual(len(codes), len(set(codes)))


if __name__ == "__main__":
    unittest.main()
