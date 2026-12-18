"""Tests du réseau hydrographique (sans réseau) : python -m unittest discover -s tests"""
import io
import sys
import unittest
import zipfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "scripts"))

import build_reseau as br  # noqa: E402

try:
    import shapefile  # noqa: F401

    PYSHP = True
except ImportError:  # la collecte installe pyshp ; les tests de construction n'en ont pas besoin
    PYSHP = False


def rec(rid, nxt, upland, dist, debit):
    return {"HYRIV_ID": rid, "NEXT_DOWN": nxt, "UPLAND_SKM": upland, "DIST_DN_KM": dist, "DIS_AV_CMS": debit}


# Seine près de Paris : 1 → 2 → 3 (3 se jette hors du jeu), 2 est numérisé à l'envers
SEINE = [
    (rec(1, 2, 40000, 380.0, 250.0), [(2.20, 48.80), (2.25, 48.82), (2.30, 48.84)]),
    (rec(2, 3, 41000, 370.0, 260.0), [(2.40, 48.86), (2.35, 48.85), (2.30, 48.84)]),
    (rec(3, 0, 42000, 360.0, 270.0), [(2.40, 48.86), (2.45, 48.88), (2.50, 48.90)]),
    (rec(4, 1, 10, 390.0, 0.1), [(2.10, 48.70), (2.20, 48.80)]),  # bassin trop petit
    (rec(5, 0, 5000, 10.0, 30.0), [(-3.0, 40.0), (-3.1, 40.1)]),  # en Espagne
]


class Construction(unittest.TestCase):
    def setUp(self):
        self.polys = br.charge_france()

    def test_filtre_et_oriente(self):
        tr, retournes = br.construit(SEINE, self.polys)
        ids = [t[0] for t in tr]
        self.assertEqual(sorted(ids), [1, 2, 3])
        self.assertEqual(retournes, 1)
        t2 = next(t for t in tr if t[0] == 2)
        # premier point décodé : l'amont (2.30, 48.84)
        self.assertEqual(t2[4][:2], [23000, 488400])
        self.assertEqual(t2[1:4], [3, 370.0, 260.0])

    def test_trace_en_differences(self):
        tr, _ = br.construit(SEINE, self.polys)
        t3 = next(t for t in tr if t[0] == 3)
        flat = t3[4]
        x, y = flat[0], flat[1]
        pts = [(x, y)]
        for i in range(2, len(flat), 2):
            x += flat[i]
            y += flat[i + 1]
            pts.append((x, y))
        self.assertEqual(pts[-1], (25000, 489000))

    def test_douglas_peucker(self):
        ligne = [(0, 0), (1, 0.00001), (2, 0), (3, 1)]
        self.assertEqual(br.douglas_peucker(ligne, 0.001), [(0, 0), (2, 0), (3, 1)])

    @unittest.skipUnless(PYSHP, "pyshp absent")
    def test_lecture_shapefile(self):
        import shapefile

        shp, shx, dbf = io.BytesIO(), io.BytesIO(), io.BytesIO()
        w = shapefile.Writer(shp=shp, shx=shx, dbf=dbf, shapeType=shapefile.POLYLINE)
        for name in ("HYRIV_ID", "NEXT_DOWN", "UPLAND_SKM", "DIST_DN_KM", "DIS_AV_CMS"):
            w.field(name, "N", decimal=3 if name in ("UPLAND_SKM", "DIST_DN_KM", "DIS_AV_CMS") else 0)
        for a, pts in SEINE:
            w.line([[list(p) for p in pts]])
            w.record(a["HYRIV_ID"], a["NEXT_DOWN"], a["UPLAND_SKM"], a["DIST_DN_KM"], a["DIS_AV_CMS"])
        w.close()
        z = io.BytesIO()
        with zipfile.ZipFile(z, "w") as zf:
            for ext, b in (("shp", shp), ("shx", shx), ("dbf", dbf)):
                zf.writestr(f"HydroRIVERS_v10_eu_shp/HydroRIVERS_v10_eu.{ext}", b.getvalue())
        recs = list(br.lire(z.getvalue()))
        self.assertEqual(len(recs), 5)
        tr, _ = br.construit(recs, self.polys)
        self.assertEqual(sorted(t[0] for t in tr), [1, 2, 3])


if __name__ == "__main__":
    unittest.main()
