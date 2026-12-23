"""Tests de la collecte ROCCH (sans réseau) : python -m unittest discover -s tests"""
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "scripts"))

import build_rocch as br  # noqa: E402

HEAD = "Lieu : Mnémonique;Lieu : Libellé;Passage : Latitude (Centroïde);Passage : Longitude (Centroïde);Passage : Date;Echantillon : Taxon support : Libellé;Résultat : Paramètre : Code;Résultat : Paramètre : Libellé;Résultat : Valeur quantitative;Résultat : Précision : Libellé;Résultat : Unité : Symbole;Résultat : Incertitude : Valeur;Date d'extraction de la donnée\n"
A2024 = HEAD + (
    "001-P-001;Pointe de la Fumée;46,05;-1,20;15/02/2024;Crassostrea gigas;CD;Cadmium;0,40;;mg.kg-1, p.h.;10;01/03/2026\n"
    "001-P-001;Pointe de la Fumée;46,05;-1,20;15/02/2024;Crassostrea gigas;HG;Mercure;0,02;<;mg.kg-1, p.h.;;01/03/2026\n"
    "002-P-009;Anse de Bertheaume;48,34;-4,69;20/02/2024;Mytilus edulis;PB;Plomb;2,1;;mg.kg-1, p.h.;;01/03/2026\n"
)
A2025 = HEAD + (
    "001-P-001;Pointe de la Fumée;46,05;-1,20;17/02/2025;Magallana gigas;CD;Cadmium;1,30;;mg.kg-1, p.h.;10;01/03/2026\n"
    "003-P-002;Point sec;43,40;3,70;10/02/2025;Mytilus galloprovincialis;CD;Cadmium;5,0;;mg.kg-1;;01/03/2026\n"
    "003-P-002;Point sec;43,40;3,70;10/02/2025;Mytilus galloprovincialis;PFOS;Acide perfluorooctanesulfonique;0,3;;µg.kg-1, p.h.;;01/03/2026\n"
)


class TestRocch(unittest.TestCase):
    def test_build(self):
        rows = {r[0]: r for r in br.build([A2024, A2025])}
        self.assertEqual(len(rows), 3)
        fumee = rows["001-P-001"]
        self.assertEqual((fumee[2], fumee[3], fumee[4], fumee[5]), (-1.2, 46.05, "Magallana gigas", "2025-02-17"))
        # le cadmium 2025 remplace celui de 2024, le mercure 2024 reste (sous la limite de quantification)
        self.assertEqual(fumee[6]["CD"][:4], [1.3, "mg.kg-1, p.h.", 0, "2025-02-17"])
        self.assertEqual(fumee[6]["HG"][2], 1)
        self.assertAlmostEqual(br.ratio_max(fumee[6]), 1.3)
        self.assertAlmostEqual(br.ratio_max(rows["002-P-009"][6]), 1.4)
        # poids sec : pas de comparaison à la teneur maximale (exprimée en poids humide)
        self.assertIsNone(br.ratio_max(rows["003-P-002"][6]))
        self.assertIn("PFOS", rows["003-P-002"][6])

    def test_entete_2025(self):
        # en-tête réel du fichier 2025 (sans libellé de paramètre, coordonnées x/y)
        head = "Lieu de surveillance : Mnémonique;Lieu de surveillance : Libellé;Passage : Date;Echantillon : Libellé du taxon support;Résultat : Code paramètre;Résultat : Valeur de la mesure;Résultat : Libellé précision;Résultat : Symbole unité de mesure associé au quintuplet;Résultat : Incertitude;Résultat : Symbole de l'unité incertitude;Résultat : Libellé méthode;Résultat : Service analyste : Code;Résultat : Libellé unité de mesure associé au quintuplet;Coordonnées passage : x;Coordonnées passage : y\n"
        txt = head + "001-P-001;Pointe;17/02/2025;Magallana gigas;CD;1,30;;mg.kg-1, p.h.;10;%;ICP-MS;LAB;milligramme par kilo;-1,20;46,05\n"
        rows = br.build([txt])
        self.assertEqual(len(rows), 1)
        self.assertEqual((rows[0][2], rows[0][3]), (-1.2, 46.05))
        self.assertEqual(rows[0][6]["CD"][:3], [1.3, "mg.kg-1, p.h.", 0])

    def test_colonne_manquante(self):
        with self.assertRaisesRegex(RuntimeError, "introuvable"):
            list(br.parse("a;b;c\n1;2;3\n"))

    def test_virgule(self):
        txt = A2024.replace(";", "|").replace(",", ".").replace("|", ",")
        self.assertEqual(len(br.build([txt])), 2)


if __name__ == "__main__":
    unittest.main()
