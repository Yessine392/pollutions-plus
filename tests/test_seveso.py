"""Tests de la collecte Seveso et accidents ARIA (sans réseau) : python -m unittest discover -s tests"""
import struct
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "scripts"))

import build_seveso as bs  # noqa: E402

ENTETE = (
    '"Search criterias";"Result count"\nValues;3\n\n"La base de données ARIA…"\n"Les informations…"\n"Malgré tout…"\n\n'
    'Titre;"Publication type";Date;"ARIA Number";"NAF Code";Pays;Department;Town;"Accident type";"Event type";Material;'
    'Equipements;"Danger class";"Root causes";Disturbances;Consequences;"European scale";URL;Contenu\n'
)


def ligne(titre, date, num, naf, pays, dep, town, typ, contenu, scale="0H, 0En, 0Ec, 1M", evts="Incendie,Fire"):
    return f'"{titre}";Accident;{date};{num};"{naf}";{pays};{dep};{town};"{typ}";"{evts}";;;;;;;"{scale}";;"{contenu}"\n'


def site(**kw):
    s = {"aiot": "0001", "nom": "RAFFINERIE X", "commune": "Donges", "commune_api": "DONGES", "insee": "44052", "seuil": "haut",
         "naf": "19", "ied": 1, "etat": "En exploitation avec titre", "lon": -2.07, "lat": 47.31, "precis": 1}
    s.update(kw)
    return s


class Outils(unittest.TestCase):
    def test_norm(self):
        self.assertEqual(bs.norm("Saint-Étienne-du-Rouvray"), bs.norm("ST ETIENNE DU ROUVRAY"))
        self.assertEqual(bs.norm("Sainte-Foy"), bs.norm("STE FOY"))

    def test_echelle(self):
        self.assertEqual(bs.echelle("2H, 0En, 3Ec, 1M"), {"H": 2, "En": 0, "Ec": 3, "M": 1})
        self.assertEqual(bs.echelle(""), {"H": 0, "En": 0, "Ec": 0, "M": 0})

    def test_date(self):
        self.assertEqual(bs.date_iso("2022/06/20"), "2022-06-20")
        self.assertEqual(bs.date_iso("?"), "")

    def test_dep(self):
        self.assertEqual(bs.dep_of("97209"), "972")
        self.assertEqual(bs.dep_of("2A004"), "2A")
        self.assertEqual(bs.norm_dep("1"), "01")

    def test_lambert(self):
        lon, lat = bs.lambert93_to_wgs84(652469, 6862035)  # Paris, Notre-Dame
        self.assertAlmostEqual(lon, 2.35, delta=0.02)
        self.assertAlmostEqual(lat, 48.85, delta=0.02)

    def test_dbf(self):
        champs = [(b"CODE", 6), (b"LIBELLE", 40)]
        recs = [("19", "Cokéfaction et raffinage"), ("19.20Z", "Raffinage du pétrole")]
        hlen = 32 + 32 * len(champs) + 1
        rlen = 1 + sum(n for _, n in champs)
        raw = bytearray(struct.pack("<BBBBIHH20x", 3, 26, 1, 1, len(recs), hlen, rlen))
        for nom, n in champs:
            raw += nom.ljust(11, b"\0") + b"C" + b"\0" * 4 + bytes([n]) + b"\0" * 15
        raw += b"\r"
        for code, lib in recs:
            raw += b" " + code.encode().ljust(6) + lib.encode("cp850").ljust(40)
        rows = bs.read_dbf(bytes(raw))
        self.assertEqual(rows[1]["LIBELLE"], "Raffinage du pétrole")


class Liens(unittest.TestCase):
    def setUp(self):
        self.comm = {"44052": ("Donges", -2.08, 47.32), "71150": ("Crissey", 4.88, 46.81)}
        self.naf = {bs.norm("Raffinage du pétrole"): "19", bs.norm("Entreposage et stockage"): "52"}

    def lier(self, lignes, sites):
        rows = bs.parse_aria(ENTETE + "".join(lignes))
        return bs.lier_accidents(rows, sites, self.comm, self.naf)

    def test_meme_activite_sur_le_site(self):
        acc, st = self.lier([ligne("Feu", "2020/01/02", 1, "Raffinage du pétrole", "FRANCE", "44", "DONGES", "IC,CLASSIFIED INSTALLATION", "fuite", "3H, 1En, 0Ec, 2M")], [site()])
        self.assertEqual(len(acc), 1)
        a = acc[0]
        self.assertEqual(a[6], "0001")  # placé sur le site
        self.assertEqual((a[2], a[3]), (-2.07, 47.31))
        self.assertEqual(a[7], 0)  # pas cité
        self.assertEqual(a[8], 3)  # gravité = max(H, En, Ec)
        self.assertEqual(a[14], "Incendie")  # libellé français seulement

    def test_autre_activite_ignoree(self):
        acc, _ = self.lier([ligne("Feu", "2020/01/02", 2, "Entreposage et stockage", "FRANCE", "44", "DONGES", "IC", "rien")], [site()])
        self.assertEqual(acc, [])

    def test_cite_hors_commune_seveso(self):
        acc, _ = self.lier([ligne("Feu", "2022/06/20", 3, "Entreposage et stockage", "FRANCE", "71", "CRISSEY", "IC", "site classé Seveso seuil bas")], [site()])
        self.assertEqual(len(acc), 1)
        self.assertEqual(acc[0][7], 1)
        self.assertEqual(acc[0][4], "71150")
        self.assertEqual(acc[0][6], "")  # centre de la commune

    def test_etranger_et_transport_exclus(self):
        acc, _ = self.lier(
            [
                ligne("Feu", "2020/01/02", 4, "Raffinage du pétrole", "BELGIQUE", "44", "DONGES", "IC", "Seveso"),
                ligne("Camion", "2020/01/02", 5, "Raffinage du pétrole", "FRANCE", "44", "DONGES", "TMDROUTE", "Seveso"),
            ],
            [site()],
        )
        self.assertEqual(acc, [])

    def test_deux_sites_meme_activite(self):
        acc, st = self.lier([ligne("Feu", "2020/01/02", 6, "Raffinage du pétrole", "FRANCE", "44", "DONGES", "IC", "x")], [site(), site(aiot="0002", nom="DEPOT Y")])
        self.assertEqual(len(acc), 1)
        self.assertEqual(acc[0][6], "")  # ambigu : aucun site désigné
        self.assertEqual(st["plusieurs_sites"], 1)

    def test_accident_majeur_hors_seveso(self):
        naf = "Entreposage et stockage"
        acc, st = self.lier(
            [
                ligne("Silo", "1997/08/20", 7, naf, "FRANCE", "71", "CRISSEY", "IC", "rien", "4H, 0En, 4Ec, 2M"),
                ligne("Petit feu", "1998/08/20", 8, naf, "FRANCE", "71", "CRISSEY", "IC", "rien", "3H, 0En, 0Ec, 2M"),
                ligne("Hôpital", "1999/08/20", 9, "Activités hospitalières", "FRANCE", "71", "CRISSEY", "IC", "rien", "6H, 0En, 0Ec, 0M"),
            ],
            [site()],
        )
        self.assertEqual([a[0] for a in acc], [7])  # conséquences très graves et activité industrielle
        self.assertEqual(acc[0][7], 2)
        self.assertEqual(acc[0][6], "")
        self.assertEqual(st["majeur"], 1)

    def test_azf_garde_sa_place(self):
        azf = next(g for g in bs.GRANDS if g["aria"] == 21329)
        acc, _ = self.lier([ligne("Explosion", "2001/09/21", 21329, "Engrais", "FRANCE", "31", "TOULOUSE", "IC", "rien", "6H, 2En, 6Ec, 4M")], [site()])
        self.assertEqual((acc[0][2], acc[0][3], acc[0][4]), (azf["lon"], azf["lat"], "31555"))

    def test_commune_fusionnee(self):
        rows = bs.parse_aria(ENTETE + ligne("Silo", "1997/08/20", 7, "Entreposage et stockage", "FRANCE", "71", "ANCIENNE", "IC", "rien", "5H, 0En, 0Ec, 0M"))
        acc, _ = bs.lier_accidents(rows, [site()], self.comm, self.naf, {("71", "ANCIENNE"): ("71150", "Crissey", 4.9, 46.8)})
        self.assertEqual(acc[0][2:6], [4.9, 46.8, "71150", "Crissey"])

    def test_adresse_de_la_fiche(self):
        base = "https://www.aria.developpement-durable.gouv.fr/"
        self.assertEqual(bs.fiche_aria(21329, base + "fiche_detaillee/21329-2/"), "fiche_detaillee/21329-2/")
        self.assertEqual(bs.fiche_aria(67660, base + "accident/67660/"), "")
        self.assertEqual(bs.fiche_aria(1, "https://ailleurs.fr/accident/1/"), "")


if __name__ == "__main__":
    unittest.main()
