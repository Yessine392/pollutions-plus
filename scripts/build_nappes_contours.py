#!/usr/bin/env python3
"""Contours officiels des nappes : public/data/geo/nappes.json (en surface) et nappes-dessous.json (plus bas).

Source : Sandre, polygones élémentaires des masses d'eau souterraine, rapportage 2022, Licence Ouverte. Chaque
polygone porte un « horizon » : 1 pour la première nappe sous le sol, 2 pour celle qu'elle recouvre, etc.
Le découpage officiel change tous les six ans : le script se lance à la main (workflow data-nappes-contours).

    pip install geopandas pyogrio shapely && python scripts/build_nappes_contours.py"""
import io
import json
import urllib.request
import zipfile
from pathlib import Path
from tempfile import TemporaryDirectory

import geopandas as gpd
import pandas as pd
import shapely

BASE = "https://services.sandre.eaufrance.fr/telechargement/geo/MDO/MasseDEau/vrap_2022"
OUT = Path(__file__).resolve().parent.parent / "public" / "data" / "geo"
TERRITOIRES = ["FXX", "GLP", "MTQ", "GUF", "REU", "MYT"]
SOURCE = "Sandre / Eaufrance, masses d'eau souterraine, rapportage 2022 (Licence Ouverte)"


def lire(couche, territoire):
    url = f"{BASE}/{couche}/{couche}_{territoire}-gpkg.zip"
    with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "pollutions-plus-data-build"}), timeout=600) as r:
        z = zipfile.ZipFile(io.BytesIO(r.read()))
    with TemporaryDirectory() as d:
        nom = next(n for n in z.namelist() if n.endswith(".gpkg"))
        return gpd.read_file(z.extract(nom, d))


def surfaces(g, plus_petite):
    """Ne garde que les surfaces, sans les confettis (m²)."""
    parts = [p for p in shapely.get_parts(shapely.make_valid(g)) if p.geom_type in ("Polygon", "MultiPolygon")]
    parts = [q for p in parts for q in shapely.get_parts(p) if q.area >= plus_petite]
    return shapely.multipolygons(parts) if parts else None


def simplifier(g, tolerance, plus_petite):
    """Contours communs simplifiés ensemble : deux nappes voisines gardent la même limite, sans jour ni recouvrement."""
    geo = shapely.set_precision(shapely.make_valid(g.geometry.values), 5)
    ok = shapely.coverage_is_valid(geo)
    print("  limites communes :", "exactes" if ok else "approchées")
    g = g.assign(geometry=[surfaces(x, plus_petite) for x in shapely.coverage_simplify(geo, tolerance)])
    return g[g.geometry.notna()]


def ecrire(nom, g, decimales):
    features = []
    for r in g.itertuples():
        geo = shapely.geometry.mapping(r.geometry)
        geo = {"type": geo["type"], "coordinates": json.loads(json.dumps(geo["coordinates"]), parse_float=lambda v: round(float(v), decimales))}
        features.append({"type": "Feature", "properties": {"code": r.code, "nom": r.nom, "horizon": int(r.horizon)}, "geometry": geo})
    f = OUT / nom
    f.write_text(json.dumps({"type": "FeatureCollection", "source": SOURCE, "features": features}, ensure_ascii=False, separators=(",", ":")))
    print(f"{nom} : {len(features)} contours, {f.stat().st_size // 1024} Ko")


def main():
    dessus, dessous = [], []
    for t in TERRITOIRES:
        noms = lire("MasseDEauSouterraine", t).set_index("CdEuMasseDEau")
        p = lire("PolygMasseDEauSouterraine", t)
        p = p[p.CdEuMasseDEau.isin(noms.index)]
        # rattachés aux codes courts, ceux que donne Hub'Eau (« DG123 »)
        p = p.assign(code=p.CdEuMasseDEau.map(noms.CdMasseDEau), nom=p.CdEuMasseDEau.map(noms.NomMasseDEau).str.strip(), horizon=p.Horizon.fillna(1).astype(int))
        p = p[["code", "nom", "horizon", "geometry"]].dissolve(["code", "horizon"], as_index=False)
        print(t, len(noms), "nappes,", len(p), "polygones")
        dessus.append(simplifier(p[p.horizon == 1], 250, 2e5).to_crs(4326))
        bas = p[p.horizon > 1]
        if len(bas):
            bas = bas.assign(geometry=[surfaces(x, 2e6) for x in shapely.simplify(bas.geometry.values, 700)])
            dessous.append(bas[bas.geometry.notna()].to_crs(4326))
    if sum(len(d) for d in dessus) < 400:
        raise SystemExit("trop peu de contours : on ne remplace rien")
    ecrire("nappes.json", pd.concat(dessus), 4)
    ecrire("nappes-dessous.json", pd.concat(dessous), 3)


if __name__ == "__main__":
    main()
