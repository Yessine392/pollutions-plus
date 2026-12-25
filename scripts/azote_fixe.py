#!/usr/bin/env python3
"""Construit scripts/azote_fixe.json : ce qui ne change pas d'un mois à l'autre pour la carte de l'azote déposé.

- mailles : surface de quatre milieux dans chaque maille de 0,1° de la métropole (CORINE Land Cover 2018) ;
- stations : azote mesuré dans la pluie par les stations françaises du réseau EMEP/MERA (base EBAS du NILU),
  à côté de ce que calcule le modèle EMEP au même endroit la même année.

À relancer à la main (nouvelle édition de CORINE, nouvelle année de mesures), pas par un workflow :
    pip install numpy pillow scipy pyproj netCDF4
    python scripts/azote_fixe.py 2024 communes.npy
communes.npy : la métropole en grille de 250 m (Lambert 93), faite par scripts/rendus/preparer.py communes."""
import datetime as dt
import io
import json
import re
import sys
import time
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import netCDF4
import numpy as np
from PIL import Image
from pyproj import Transformer
from scipy.spatial import cKDTree

OUT = Path(__file__).resolve().parent / "azote_fixe.json"
# couleurs officielles de CORINE ; les autres postes ne servent qu'à ne pas confondre
CORINE = {111: "e6004d", 112: "ff0000", 121: "cc4df2", 122: "cc0000", 123: "e6cccc", 124: "e6cce6", 131: "a600cc", 132: "a64d00", 133: "ff4dff", 141: "ffa6ff", 142: "ffe6ff", 211: "ffffa8", 212: "ffff00", 213: "e6e600", 221: "e68000", 222: "f2a64d", 223: "e6a600", 231: "e6e64d", 241: "ffe6a6", 242: "ffe64d", 243: "e6cc4d", 244: "f2cca6", 311: "80ff00", 312: "00a600", 313: "4dff00", 321: "ccf24d", 322: "a6ff80", 323: "a6e64d", 324: "a6f200", 331: "e6e6e6", 332: "cccccc", 333: "ccffcc", 334: "000000", 335: "a6e6cc", 411: "a6a6ff", 412: "4d4dff", 421: "ccccff", 422: "e6e6ff", 423: "a6a6e6", 511: "00ccf2", 512: "80f2e6", 521: "00ffa6", 522: "a6ffe6", 523: "e6f2ff"}
MILIEUX = [(311, 313), (312,), (512,), (321, 322)]  # feuillus et mixtes, résineux, plans d'eau, pelouses et landes
WMS = "https://data.geopf.fr/wms-r/wms?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&LAYERS=LANDCOVER.CLC18_FR&STYLES=&CRS=EPSG:2154&FORMAT=image/png&WIDTH=4000&HEIGHT=4000&BBOX="
EBAS = "https://thredds.nilu.no/thredds/"
EMEP = "https://thredds.met.no/thredds/dodsC/data/EMEP/2026_Reporting/EMEP01_rv5.8_year.%dmet_%demis.nc"
N = 400  # cases de 250 m par tuile de 100 km


def corine(terre):
    """Poste CORINE de chaque case de 250 m. Les tuiles sont lues à 25 m : plus grossières, leurs couleurs se mélangent."""
    k = np.array(list(CORINE))
    arbre = cKDTree([[int(h[i : i + 2], 16) for i in (0, 2, 4)] for h in CORINE.values()])

    def tuile(a):
        i, j = a
        if not terre[j * N : (j + 1) * N, i * N : (i + 1) * N].any():
            return a, None
        x, y = -60000 + i * 100000, 7240000 - j * 100000
        for essai in range(5):
            try:
                with urllib.request.urlopen(f"{WMS}{x},{y - 100000},{x + 100000},{y}", timeout=90) as r:
                    im = np.asarray(Image.open(io.BytesIO(r.read())).convert("RGB"))
                break
            except OSError:
                if essai == 4:
                    raise
                time.sleep(2**essai)
        o = np.zeros((N, N), "i2")
        for dy, dx in ((5, 5), (2, 2), (7, 2), (2, 7), (7, 7), (5, 1), (1, 5), (5, 8), (8, 5)):  # premier pixel de couleur franche
            d, n = arbre.query(im[dy::10, dx::10].reshape(-1, 3).astype(float))
            o = np.where(o == 0, np.where(d < 4, k[n], 0).reshape(N, N), o)
        return a, o

    out = np.zeros((13 * N, 15 * N), "i2")
    with ThreadPoolExecutor(8) as p:
        for (i, j), o in p.map(tuile, [(i, j) for i in range(15) for j in range(13)]):
            if o is not None:
                out[j * N : (j + 1) * N, i * N : (i + 1) * N] = o
    return out[: terre.shape[0], : terre.shape[1]]


def surfaces(poste, terre):
    y, x = np.nonzero(terre)
    lon, lat = Transformer.from_crs(2154, 4326, always_xy=True).transform((-60 + (x + 0.5) / 4) * 1e3, (7240 - (y + 0.5) / 4) * 1e3)
    cles, rang = np.unique(np.c_[np.floor(lat * 10), np.floor(lon * 10)].astype(int), axis=0, return_inverse=True)
    p = poste[y, x]
    km2 = [np.bincount(rang.ravel(), np.isin(p, m), len(cles)) / 16 for m in MILIEUX]
    return [v for (j, i), *s in zip(cles.tolist(), *(np.round(k, 1).tolist() for k in km2)) if any(s) for v in (i, j, *s)]


def stations(annee):
    """Azote (ammonium et nitrate) déposé par la pluie, kg par hectare : teneur pondérée par la pluie × pluie de l'année."""
    cat = urllib.request.urlopen(EBAS + "catalog/ebas/catalog.xml", timeout=120).read().decode()
    noms = sorted(set(re.findall(r'urlPath="(ebas/FR\d{4}R\.20190101090000\.[^"]*wet_only[^"]*precip\.\d+y\.1d[^"]*)"', cat)))
    m = netCDF4.Dataset(EMEP % (annee, annee))
    la, lo = m["lat"][:], m["lon"][:]
    out = []
    for n in noms:
        d = netCDF4.Dataset("m", memory=urllib.request.urlopen(EBAS + "fileServer/" + n, timeout=120).read())
        if "creativecommons.org/licenses/by/4.0" not in d.license:
            raise SystemExit(f"licence inattendue : {n}")
        t = d["time"][:]
        an = np.array([(dt.date(1900, 1, 1) + dt.timedelta(days=float(q))).year for q in t]) == annee
        lire = lambda v: np.ma.filled(d[v][:].astype(float), np.nan)[an]
        pluie, total = lire("precipitation_amount"), 0.0
        for v in ("ammonium_mg N_per_l", "nitrate_mg N_per_l"):
            c = lire(v)
            ok = ~np.isnan(c) & ~np.isnan(pluie) & (pluie > 0)
            if pluie[ok].sum() < 0.75 * np.nansum(pluie):
                raise SystemExit(f"{n} : moins des trois quarts de la pluie analysés")
            total += (c[ok] * pluie[ok]).sum() / pluie[ok].sum() * np.nansum(pluie) / 100
        lat, lon = float(d.geospatial_lat_min), float(d.geospatial_lon_min)
        i, j = int(abs(la - lat).argmin()), int(abs(lo - lon).argmin())
        mod = float(m["WDEP_RDN"][0, i, j] + m["WDEP_OXN"][0, i, j]) / 100
        out.append({"nom": d.title.split(" at ")[1], "lat": round(lat, 3), "lon": round(lon, 3), "mesure": round(total, 1), "calcule": round(mod, 1)})
    return sorted(out, key=lambda s: -s["mesure"])


if __name__ == "__main__":
    annee, grille = int(sys.argv[1]), np.load(sys.argv[2]) > 0
    poste = np.load(sys.argv[3]) if len(sys.argv) > 3 else corine(grille)  # troisième argument : postes déjà lus
    f = {"corine": 2018, "mailles": surfaces(poste, grille), "stations": {"annee": annee, "lieux": stations(annee)}}
    OUT.write_text(json.dumps(f, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(len(f["mailles"]) // 6, "mailles", [round(sum(f["mailles"][k::6])) for k in range(2, 6)], "km²", f["stations"]["lieux"])
