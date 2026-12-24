import json
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "scripts"))

import positions as ps  # noqa: E402
from build_territoire import caler_baignade  # noqa: E402


def carre(lon, lat, c=0.05):
    return [[[lon - c, lat - c], [lon + c, lat - c], [lon + c, lat + c], [lon - c, lat + c], [lon - c, lat - c]]]


def communes():
    def c(code, nom, lon, lat, cp):
        return {"code": code, "nom": nom, "centre": {"coordinates": [lon, lat]}, "mairie": {"coordinates": [lon + 0.01, lat]}, "codesPostaux": [cp]}

    x = ps.Communes(
        {"82121": [carre(1.35, 44.0)], "35184": [carre(-2.05, 48.2)], "83069": [carre(6.13, 43.12)]},
        [c("82121", "Montauban", 1.35, 44.0, "82000"), c("35184", "Montauban-de-Bretagne", -2.05, 48.2, "35360"), c("83069", "Hyères", 6.13, 43.12, "83400")],
        [{"code": "35999", "nom": "Saint-M'Hervon", "chefLieu": "35184"}],
    )
    # contour complet : Hyères y retrouve son île
    ile = carre(6.2, 43.0, 0.03)

    def interroger(url):
        if "/communes?lon=" in url:
            return b"[]"
        code = url.split("/communes/")[1][:5]
        return json.dumps({"contour": {"type": "MultiPolygon", "coordinates": x.contours[code] + ([ile] if code == "83069" else [])}}).encode()

    x.interroger = interroger
    return x


class Contours(unittest.TestCase):
    def setUp(self):
        self.c = communes()

    def test_distance(self):
        self.assertEqual(self.c.ecart((1.36, 44.01), ["82121"]), 0)
        self.assertAlmostEqual(self.c.ecart((1.35, 44.15), ["82121"]), 11.06, delta=0.1)
        self.assertIsNone(self.c.ecart((1.35, 44.0), ["99999"]))

    def test_une_ile_absente_du_contour_simplifie_reste_dans_sa_commune(self):
        self.assertGreater(self.c.distance(6.2, 43.0, "83069"), 5)
        self.assertEqual(self.c.ecart((6.2, 43.0), ["83069"]), 0)

    def test_noms_et_homonymes(self):
        self.assertEqual(ps.cle_nom("ST M'HERVON CEDEX 2"), ps.cle_nom("Saint-M'Hervon"))
        self.assertEqual(self.c.declarees("MONTAUBAN", "82000"), ["82121"])
        self.assertEqual(self.c.declarees("Saint M'Hervon", "35360"), ["35184"])
        self.assertEqual(self.c.declarees("Montauban", ""), [])


class Usines(unittest.TestCase):
    ICPE, IREP = (1.36, 44.01), (1.33, 43.98)

    def juger(self, icpe, irep, indices=None, geo=None):
        return ps.juger_usine(communes(), ["82121"], icpe, irep, lambda p: (indices or {}).get(p, 0), geo)

    def test_registres_d_accord(self):
        self.assertEqual(self.juger((1.36, 44.01), (1.361, 44.011)), ((1.36, 44.01), ps.EXACT))

    def test_un_point_en_mer_ne_vaut_rien(self):
        self.assertEqual(self.juger((-4.0, 45.0), self.IREP), (self.IREP, ps.EXACT))

    def test_la_zone_industrielle_departage(self):
        self.assertEqual(self.juger(self.ICPE, self.IREP, {self.IREP: 1}), (self.IREP, ps.EXACT))

    def test_rien_ne_departage(self):
        self.assertEqual(self.juger(self.ICPE, self.IREP), (self.ICPE, ps.DESACCORD))

    def test_centre_de_commune(self):
        self.assertEqual(self.juger((1.35, 44.0), None), ((1.35, 44.0), ps.CENTRE))

    def test_sans_point_valable_l_adresse_puis_le_centre(self):
        self.assertEqual(self.juger((-4.0, 45.0), None, geo=(1.34, 44.02, "82121", 0.9, "housenumber")), ((1.34, 44.02), ps.ADRESSE))
        self.assertEqual(self.juger((-4.0, 45.0), None), ((1.35, 44.0), ps.CENTRE))

    def test_fichier_corrige_une_seule_fois_et_accidents_suivis(self):
        d = {"columns": ["nom", "commune", "insee", "lon", "lat", "aiot", "precis"], "rows": [["Usine", "Ailleurs", "35184", -2.05, 48.2, "A1", 1], ["AIOT TEST", "X", "", 2.0, 47.0, "A2", 1]]}
        fiche = {"raisonSociale": "Usine", "commune": "MONTAUBAN", "codePostal": "82000", "adresse1": "", "adresse2": "", "adresse3": "", "longitude": 1.36, "latitude": 44.01}
        rien = lambda _: {}  # noqa: E731
        bouges = ps.corriger_usines(d, "seveso", communes(), {"A1": fiche}, geocode=rien, topo=rien)
        self.assertEqual(d["rows"], [["Usine", "Montauban", "82121", 1.36, 44.01, "A1", ps.EXACT]])
        acc = {"columns": ["aria", "lon", "lat", "insee", "commune", "aiot"], "rows": [[1, -2.05, 48.2, "35184", "Ailleurs", "A1"], [2, 0, 0, "", "", ""]]}
        self.assertEqual(ps.suivre(acc, bouges), 1)
        self.assertEqual(acc["rows"][0], [1, 1.36, 44.01, "82121", "Montauban", "A1"])
        self.assertEqual(ps.corriger_usines(d, "seveso", communes(), {"A1": fiche}, geocode=rien, topo=rien), {})


class Sols(unittest.TestCase):
    def controler(self, *sites, geo=None):
        base = {"nom": "Site", "insee": ["82121"], "cp": "82000", "adresse": "", "polygone": False}
        return ps.controler_sols([{**base, **s} for s in sites], communes(), lambda _: geo or {})

    def test_bien_place(self):
        self.assertEqual(self.controler({"lon": 1.36, "lat": 44.01}), {})

    def test_hors_de_france(self):
        self.assertEqual(self.controler({"lon": 9.0, "lat": 52.0})[0], {"precis": ps.CENTRE, "point": (1.35, 44.0), "insee": "82121"})
        self.assertEqual(self.controler({"lon": 9.0, "lat": 52.0}, geo={0: (1.34, 44.02, "82121", 0.9, "street")})[0]["precis"], ps.ADRESSE)
        self.assertEqual(self.controler({"lon": 9.0, "lat": 52.0, "insee": ["99999"]})[0], {"perdu": True})

    def test_un_terrain_dessine_ne_va_pas_au_centre(self):
        self.assertEqual(self.controler({"lon": 1.35, "lat": 44.3, "polygone": True})[0], {"precis": ps.HORS_COMMUNE})

    def test_meme_point_pour_trois_sites(self):
        r = self.controler(*({"lon": 1.36, "lat": 44.01, "nom": n} for n in ("Garage", "Forge", "Teinture")))
        self.assertEqual({c["precis"] for c in r.values()}, {ps.POINT_COMMUN})


class Baignade(unittest.TestCase):
    def test_autre_liste_officielle_ou_signalement(self):
        rows = [["LAC", "Montauban", "82121", "douce", 4, 5.0, 45.0], ["PLAGE", "Hyères", "83069", "mer", 4, 7.0, 43.5], ["ILE", "Hyères", "83069", "mer", 4, 6.2, 43.0]]
        from build_territoire import cle_site

        caler_baignade(rows, communes(), {cle_site("82121", "LAC"): (1.36, 44.01)})
        self.assertEqual([r[5:] for r in rows], [[1.36, 44.01, 1], [7.0, 43.5, ps.HORS_COMMUNE], [6.2, 43.0, 1]])


if __name__ == "__main__":
    unittest.main()
