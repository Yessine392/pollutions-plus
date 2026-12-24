"""Carreaux du vitrail de l'ozone (public/data/geo/vitrail-0.json et vitrail-1.json).

Deux découpages du pays en morceaux de taille voisine : environ 620 pour la France entière, 4 000 pour une région
(plus près, chaque commune devient son carreau, avec les tuiles public/data/geo/communes). Centres répartis par
k-moyennes sur le territoire, cellules de Voronoï coupées au contour du pays (france.json).
À relancer seulement si le contour change : pip install numpy scipy shapely pyproj"""
import json
from pathlib import Path

import numpy as np
import shapely
from pyproj import Transformer
from scipy.spatial import cKDTree
from shapely.geometry import MultiPoint, box, shape

GEO = Path(__file__).resolve().parent.parent / "public/data/geo"
METROPOLE = box(-6, 41, 10, 52)
VERS_L93 = Transformer.from_crs(4326, 2154, always_xy=True).transform
VERS_GPS = Transformer.from_crs(2154, 4326, always_xy=True).transform


def transform(f, g):
    return shapely.transform(g, lambda c: np.column_stack(f(c[:, 0], c[:, 1])))


pays = transform(VERS_L93, METROPOLE.intersection(shape(json.loads((GEO / "france.json").read_text())["geometry"]))).buffer(0)
rng = np.random.default_rng(5)
o, s, e, n = pays.bounds
for niveau, nb, tirage, dec in ((0, 620, 30_000, 4), (1, 4000, 80_000, 3)):
    q = rng.uniform((o, s), (e, n), (tirage * 3, 2))
    q = q[shapely.contains_xy(pays, q[:, 0], q[:, 1])][:tirage]
    c = q[rng.choice(len(q), nb, replace=False)]
    for _ in range(15):  # relaxation de Lloyd : chaque centre au milieu de son morceau
        r = cKDTree(c).query(q)[1]
        k = np.bincount(r, minlength=len(c))
        c = np.column_stack([np.bincount(r, q[:, a], len(c)) for a in (0, 1)])[k > 0] / k[k > 0, None]
    traits = []
    for cel in shapely.voronoi_polygons(MultiPoint(c), extend_to=pays.envelope).geoms:
        for p in getattr(cel.intersection(pays), "geoms", [cel.intersection(pays)]):
            if p.geom_type != "Polygon" or p.area < 1e6:  # éclats de côte de moins d'1 km²
                continue
            g = shapely.set_precision(transform(VERS_GPS, p), 10**-dec)
            if g.geom_type != "Polygon" or g.is_empty:
                continue
            x, y = VERS_GPS(*p.representative_point().coords[0] if not p.contains(p.centroid) else p.centroid.coords[0])
            anneaux = [[[round(a, dec), round(b, dec)] for a, b in r.coords] for r in (g.exterior, *g.interiors)]
            traits.append({"type": "Feature", "id": len(traits), "properties": {"x": round(x, 3), "y": round(y, 3)}, "geometry": {"type": "Polygon", "coordinates": anneaux}})
    f = GEO / f"vitrail-{niveau}.json"
    f.write_text(json.dumps({"type": "FeatureCollection", "features": traits}, separators=(",", ":")))
    print(f.name, len(traits), "carreaux", f.stat().st_size // 1024, "Ko")
