#!/usr/bin/env python3
"""Construit public/data/no2_sat.json : le dioxyde d'azote vu par le satellite Sentinel-5P (TROPOMI),
colonne troposphérique moyennée sur les derniers jours disponibles, au-dessus de la France.

Source : produits OFFL L2 NO2 de Copernicus Sentinel-5P, convertis en GeoTIFF par MEEO et diffusés
sans compte sur le registre de données ouvertes d'AWS (s3://meeo-s5p/COGT). On ne lit que la fenêtre
France de chaque orbite. Seules les mesures de qualité >= 75 % (ciel dégagé) sont gardées, comme le
recommande l'ESA. Dépendances : rasterio, numpy."""
import datetime as dt
import json
import re
import sys
import urllib.parse
import urllib.request
from pathlib import Path

import numpy as np
import rasterio
from rasterio.windows import from_bounds

BUCKET = "https://meeo-s5p.s3.eu-central-1.amazonaws.com/"
PREFIX = "COGT/OFFL/L2__NO2___/"
OUT = Path(__file__).resolve().parent.parent / "public" / "data" / "no2_sat.json"
BBOX = (-5.6, 41.0, 10.0, 51.6)  # ouest, sud, est, nord
JOURS = int(sys.argv[1]) if len(sys.argv) > 1 else 30
QA_MIN = 75
MIN_OBS = 3  # en dessous, la moyenne d'une maille ne veut rien dire


def keys(prefix):
    out, token = [], None
    while True:
        q = {"list-type": "2", "prefix": prefix, "max-keys": "1000"}
        if token:
            q["continuation-token"] = token
        with urllib.request.urlopen(BUCKET + "?" + urllib.parse.urlencode(q), timeout=60) as r:
            xml = r.read().decode()
        out += re.findall(r"<Key>([^<]+)</Key>", xml)
        m = re.search(r"<NextContinuationToken>([^<]+)</NextContinuationToken>", xml)
        if not m:
            return out
        token = m.group(1)


def main():
    total = count = None
    lats = lons = None
    jours_lus, orbites = [], 0
    day = dt.date.today()
    essais = 0
    with rasterio.Env(GDAL_DISABLE_READDIR_ON_OPEN="EMPTY_DIR", CPL_VSIL_CURL_ALLOWED_EXTENSIONS=".tif", GDAL_HTTP_MAX_RETRY="3", GDAL_HTTP_RETRY_DELAY="2"):
        while len(jours_lus) < JOURS and essais < JOURS + 45:
            essais += 1
            day -= dt.timedelta(days=1)
            ks = keys(f"{PREFIX}{day:%Y/%m/%d}/")
            # le satellite survole la France en début d'après-midi : orbites commencées entre 9 h et 14 h UTC
            tropo = [k for k in ks if k.endswith("nitrogendioxide_tropospheric_column_4326.tif") and 9 <= int(k.split("____")[1][9:11]) <= 13]
            vu = False
            for k in tropo:
                try:
                    with rasterio.open("/vsicurl/" + BUCKET + k) as ds:
                        w = from_bounds(*BBOX, ds.transform).round_offsets().round_lengths()
                        a = ds.read(1, window=w)
                        if total is None:
                            t = ds.window_transform(w)
                            lons = [round(t.c + (i + 0.5) * t.a, 4) for i in range(a.shape[1])]
                            lats = [round(t.f + (j + 0.5) * t.e, 4) for j in range(a.shape[0])]
                            total = np.zeros(a.shape, dtype=np.float64)
                            count = np.zeros(a.shape, dtype=np.int32)
                        nodata = ds.nodata
                    with rasterio.open("/vsicurl/" + BUCKET + k.replace("nitrogendioxide_tropospheric_column", "qa_value")) as ds:
                        q = ds.read(1, window=from_bounds(*BBOX, ds.transform).round_offsets().round_lengths())
                except Exception as exc:  # noqa: BLE001
                    print("orbite illisible :", k.rsplit("/", 1)[-1][:60], exc)
                    continue
                if a.shape != total.shape or q.shape != total.shape:
                    continue
                ok = (a != nodata) & np.isfinite(a) & (q >= QA_MIN) & (q <= 100) & (a < 0.01)
                if ok.any():
                    total[ok] += a[ok]
                    count[ok] += 1
                    orbites += 1
                    vu = True
            if vu:
                jours_lus.append(day.isoformat())
    if len(jours_lus) < 10:
        raise SystemExit("moins de dix jours lisibles : on ne remplace rien")
    # mol/m² -> µmol/m², entier ; -1 : trop peu de passages sans nuage
    moy = np.where(count >= MIN_OBS, np.rint(total / np.maximum(count, 1) * 1e6), -1).astype(int)
    moy = np.where((count >= MIN_OBS) & (moy < 0), 0, moy)
    OUT.write_text(json.dumps({
        "source": "Copernicus Sentinel-5P TROPOMI, NO2 troposphérique (OFFL L2), GeoTIFF MEEO sur AWS Open Data",
        "updated": dt.datetime.now(dt.timezone.utc).isoformat(timespec="seconds"),
        "debut": jours_lus[-1],
        "fin": jours_lus[0],
        "jours": len(jours_lus),
        "unite": "µmol/m²",
        "lats": lats,
        "lons": lons,
        "values": moy.ravel().tolist(),
        "obs": int(np.median(count[count > 0])) if (count > 0).any() else 0,
    }, separators=(",", ":")))
    v = moy[moy >= 0]
    print(f"OK : {len(jours_lus)} jours ({jours_lus[-1]} -> {jours_lus[0]}), {orbites} orbites, mailles renseignées {len(v) / moy.size:.0%}, médiane {np.median(v):.0f}, p99 {np.percentile(v, 99):.0f}, max {v.max()} µmol/m² -> {OUT.stat().st_size // 1024} Ko")


if __name__ == "__main__":
    main()
