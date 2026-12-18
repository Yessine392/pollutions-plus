#!/usr/bin/env python3
"""Construit public/data/nitrates_zv.json : les zones vulnérables aux nitrates d'origine agricole
(directive 91/676/CEE), délimitation en vigueur, métropole.

Source : Sandre (Système d'information sur l'eau), service WFS https://services.sandre.eaufrance.fr/geo/zrpe,
couche sa:ZoneVuln_delimitation_FXX, Licence Ouverte. Une entité par grand bassin, découpée au
niveau des sections cadastrales : très lourde (plus de 100 Mo en tout). On télécharge les bassins
un par un, on les simplifie (~250 m, invisible jusqu'au zoom 11) et on arrondit les coordonnées.

Sortie : un GeoJSON (une entité par bassin, propriétés courtes) avec les champs source et updated.
Dépendance : pip install shapely"""
import datetime as dt
import json
import math
import time
import urllib.parse
import urllib.request
from pathlib import Path

from shapely import make_valid
from shapely.geometry import mapping, shape
from shapely.ops import unary_union

WFS = "https://services.sandre.eaufrance.fr/geo/zrpe"
LAYER = "sa:ZoneVuln_delimitation_FXX"
OUT = Path(__file__).resolve().parent.parent / "public" / "data" / "nitrates_zv.json"
UA = {"User-Agent": "pollutions-plus-data-build"}
TOL = 0.004  # degrés (~350 m)
BASSINS = {"A": "Artois-Picardie", "B1": "Meuse", "B2": "Sambre", "C": "Rhin", "D": "Rhône-Méditerranée",
           "E": "Corse", "F": "Adour-Garonne", "G": "Loire-Bretagne", "H": "Seine-Normandie"}


def get(params, tries=4):
    url = WFS + "?" + urllib.parse.urlencode(params)
    for k in range(tries):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=600) as r:
                return r.read()
        except Exception as exc:  # noqa: BLE001
            if k == tries - 1:
                raise
            print("nouvel essai :", exc)
            time.sleep(10 * (k + 1))


def rnd(c):
    if isinstance(c[0], (int, float)):
        return [round(c[0], 3), round(c[1], 3)]
    return [rnd(x) for x in c]


def main():
    base = {"SERVICE": "WFS", "VERSION": "2.0.0", "REQUEST": "GetFeature", "TYPENAMES": LAYER}
    hits = get({**base, "RESULTTYPE": "hits"}).decode()
    total = int(hits.split('numberMatched="')[1].split('"')[0])
    print(f"{total} entités")
    feats = []
    area = 0.0
    for i in range(total):
        q = {**base, "OUTPUTFORMAT": "application/json; subtype=geojson", "SRSNAME": "EPSG:4326", "COUNT": 1, "STARTINDEX": i}
        try:
            raw = get({**q, "SORTBY": "gid"})
            fc = json.loads(raw)
        except Exception:  # noqa: BLE001 — tri non pris en charge (erreur XML) : ordre du serveur
            raw = get(q)
            fc = json.loads(raw)
        for f in fc.get("features", []):
            if not f.get("geometry"):
                continue
            p = f["properties"]
            g = make_valid(shape(f["geometry"])).simplify(TOL, preserve_topology=True)
            if g.geom_type == "GeometryCollection":
                g = unary_union([x for x in g.geoms if x.geom_type in ("Polygon", "MultiPolygon")])
            if g.is_empty:
                continue
            # surface approximative en km² (latitude moyenne de la France)
            area += g.area * 111.32 * 111.32 * math.cos(math.radians(g.centroid.y))
            m = mapping(g)
            bassin = str(p.get("CdBassinDCE") or "")
            feats.append({
                "type": "Feature",
                "properties": {
                    "code": p.get("CdEuZoneVuln"),
                    "bassin": BASSINS.get(bassin, bassin),
                    "maj": (p.get("DateMajZoneVuln") or "")[:10],
                    "auteur": p.get("AuteurZoneVuln") or "",
                    "texte": p.get("URLTexteReglem") or "",
                },
                "geometry": {"type": m["type"], "coordinates": rnd(m["coordinates"])},
            })
        print(f"  {i + 1}/{total} : {len(raw) / 1e6:.1f} Mo reçus")
    if not feats:
        raise SystemExit("aucune zone : fichier non écrit")
    OUT.write_text(json.dumps({
        "type": "FeatureCollection",
        "source": "Sandre, zones vulnérables aux nitrates (délimitation en vigueur), Licence Ouverte",
        "updated": dt.datetime.now(dt.timezone.utc).isoformat(timespec="seconds"),
        "km2": round(area),
        "features": feats,
    }, ensure_ascii=False, separators=(",", ":")))
    print(f"OK : {len(feats)} zones, ~{round(area):,} km² -> {OUT} ({OUT.stat().st_size // 1024} Ko)")


if __name__ == "__main__":
    main()
