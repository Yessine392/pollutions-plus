"""Tests de la collecte SISE-Eaux (sans réseau) : python -m unittest discover -s tests"""
import sys
import tempfile
import unittest
import zipfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "scripts"))

import build_sise as bs  # noqa: E402

UDI = "inseecommune,nomcommune,quartier,cdreseau,nomreseau,debutalim\n75056,PARIS,,075000227,EST,2010-01-01\n75056,PARIS,,075000228,OUEST,2010-01-01\n30179,MOUSSAC,,030000111,MOUSSAC,2010-01-01\n"
PLV = (
    "cddept,cdreseau,inseecommuneprinc,nomcommuneprinc,cdreseauamont,nomreseauamont,pourcentdebit,referenceprel,dateprel,heureprel,conclusionprel,ugelib,distrlib,moalib,plvconformitebacterio,plvconformitechimique,plvconformitereferencebact,plvconformitereferencechim\n"
    "075,075000227,75056,PARIS,,,,P1,2026-03-01,10h00,ok,,,,C,C,C,C\n"
    "075,075000228,75056,PARIS,,,,P2,2026-04-01,10h00,ok,,,,C,C,C,C\n"
    "075,075000228,75056,PARIS,,,,P3,2026-05-01,10h00,\"conforme, sauf bactéries\",,,,N,C,N,C\n"
    "030,030000111,30179,MOUSSAC,,,,P4,2026-06-01,10h00,ok,,,,C,N,C,C\n"
    "030,030000111,30179,MOUSSAC,,,,P5,2026-06-02,10h00,derogation,,,,S,D,C,C\n"
    "030,030000111,30179,MOUSSAC,,,,P6,2026-06-03,10h00,sans objet,,,,S,S,C,C\n"
    "030,030000111,30179,MOUSSAC,,,,P0,2020-06-01,10h00,ancien,,,,N,N,C,C\n"
)
RES = (
    "cddept,referenceprel,cdparametresiseeaux,cdparametre,libmajparametre,libminparametre,libwebparametre,qualitparam,insituana,rqana,cdunitereferencesiseeaux,cdunitereferencesandre,limitequal,refqual,valtraduite,casparam,referenceanl\n"
    "075,P1,NO3,1340,NITRATES (EN NO3),,,N,N,25,MG/L,162,<=50 mg/L,,25,,A1\n"
    "075,P3,ECOLI,1449,ESCHERICHIA COLI /100ML - MF,,,N,N,2,n/100mL,,<=0 n/(100mL),,2,,A2\n"
    "030,P4,TFA,8858,ACIDE TRIFLUOROACETIQUE,,,N,N,\"13,0\",µg/L,133,,,\"13,0\",76-05-1,A3\n"
    "030,P4,PFAS20,8847,SOMME DES 20 PFAS,,,N,N,\"0,15\",µg/L,133,<=0.1 µg/L,,\"0,15\",,A4\n"
    "030,P0,TFA,8858,ACIDE TRIFLUOROACETIQUE,,,N,N,99,µg/L,133,,,99,,A5\n"
)
CENTRES = {"75056": ("Paris", 2.35, 48.86), "30179": ("Moussac", 4.22, 43.98)}


def make_zip(path, sep=","):
    with zipfile.ZipFile(path, "w") as z:
        conv = (lambda s: s) if sep == "," else (lambda s: s.replace(",", sep))
        z.writestr("DIS_COM_UDI_2026.txt", conv(UDI))
        z.writestr("DIS_PLV_2026.txt", conv(PLV))
        z.writestr("DIS_RESULT_2026.txt", RES.encode("latin-1", errors="replace") if sep == "," else conv(RES))


class TestSise(unittest.TestCase):
    def build(self, sep=","):
        with tempfile.TemporaryDirectory() as tmp:
            p = Path(tmp) / "dis-2026.zip"
            make_zip(p, sep)
            return bs.build([p], CENTRES, "2025-12-01", "2026-12-19")

    def test_conformite_et_tfa(self):
        d = self.build()
        rows = {r[0]: dict(zip(d["columns"], r)) for r in d["rows"]}
        paris, moussac = rows["75056"], rows["30179"]
        # Paris : 3 prélèvements récents sur ses deux UDI, un non conforme en bactériologie
        self.assertEqual((paris["n"], paris["nc_bact"], paris["nc_pc"]), (3, 1, 0))
        self.assertEqual(paris["derniere_nc"], "2026-05-01")
        self.assertEqual(paris["params_nc"], [["ESCHERICHIA COLI /100ML - MF", 1]])
        self.assertIsNone(paris["tfa_max"])
        # Moussac : le prélèvement de 2020 est hors fenêtre (ni conformité ni TFA à 99)
        self.assertEqual((moussac["n"], moussac["nc_pc"]), (2, 1))
        # sous dérogation : compté à part, ni conforme ni non conforme ; sans objet : ignoré
        self.assertEqual((moussac["derog"], paris["derog"]), (1, 0))
        self.assertEqual((moussac["tfa_max"], moussac["tfa_n"], moussac["tfa_date"]), (13.0, 1, "2026-06-01"))
        self.assertEqual(moussac["params_nc"], [["SOMME DES 20 PFAS", 1]])
        f = d["france"]
        self.assertEqual((f["communes"], f["plv"], f["tfa_communes"], f["tfa_repere"]), (2, 5, 1, 1))
        self.assertEqual(f["top_tfa"][0], ["30179", "Moussac", 13.0])

    def test_point_virgule(self):
        d = self.build(sep=";")
        self.assertEqual(len(d["rows"]), 2)

    def test_colonne_manquante(self):
        with tempfile.TemporaryDirectory() as tmp:
            p = Path(tmp) / "dis.zip"
            with zipfile.ZipFile(p, "w") as z:
                z.writestr("DIS_COM_UDI_2026.txt", UDI)
                z.writestr("DIS_PLV_2026.txt", "a,b,c\n1,2,3\n")
                z.writestr("DIS_RESULT_2026.txt", RES)
            with self.assertRaisesRegex(RuntimeError, "PLV"):
                bs.build([p], CENTRES, "2025-12-01", "2026-12-19")

    def test_limite(self):
        self.assertEqual(bs.limite("<=50 mg/L"), 50)
        self.assertEqual(bs.limite("<=0,10 µg/L"), 0.1)
        self.assertEqual(bs.limite(">=6,5 et <=9 unité pH"), 9)
        self.assertIsNone(bs.limite(""))
        self.assertEqual(bs.jour("15/03/2026"), "2026-03-15")


if __name__ == "__main__":
    unittest.main()
