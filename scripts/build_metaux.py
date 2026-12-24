#!/usr/bin/env python3
"""Construit public/data/metaux.json : les métaux mesurés dans les sols de métropole.

Source : Réseau de mesures de la qualité des sols (RMQS), première campagne 2000-2009, Gis Sol et INRAE
Info&Sols, Licence Ouverte 2.0, services WFS de https://geodata.inrae.fr (fiche
26f6c739-8601-5849-94b5-f5fb06cb79ed ; teneurs : DOI 10.15454/QSXKGA, seuils : DOI 10.15454/UEZXBY).

Un prélèvement par maille de 16 km : une parcelle de 400 m², de 0 à 30 cm et de 30 à 50 cm. Les coordonnées
publiées sont le centre de la maille, pas la parcelle : la valeur ne vaut ni pour ce point, ni pour toute la
maille. Le seuil de chaque maille est la borne haute habituelle de la région (calculée par INRAE sur les
prélèvements situés à moins de 50 km) : une teneur au-dessus sort de l'ordinaire du coin, sans dire si le
métal vient de la roche ou de l'homme.

Pièges de la source :
- la couche complète « rmqs_teneur_etm » répond en erreur 500 : on lit une couche par métal ;
- tous les seuils sont dans la seule couche « vibrisses_pb_0_30 », quel que soit le métal ;
- des centres de maille tombent en mer ou de l'autre côté de la frontière : ils sont ramenés sur la commune
  la plus proche (lon, lat), leur place dans la grille (col, lig) ne change pas.

Bibliothèque standard uniquement. Lancé deux fois par an par .github/workflows/data-metaux.yml.
"""
import json
import math
import sys
import time
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent / "public" / "data"
OUT = ROOT / "metaux.json"
UA = {"User-Agent": "pollutions-plus-data-build"}
WFS = "https://geodata.inrae.fr/geoserver/gissol_rmqs/wfs"
PAGE = "https://geodata.inrae.fr/geonetwork/srv/api/records/26f6c739-8601-5849-94b5-f5fb06cb79ed"
SOURCE = "Gis Sol, réseau de mesures de la qualité des sols (RMQS), campagne 2000-2009, INRAE Info&Sols, Licence Ouverte 2.0"
METAUX = ["cu", "pb", "cd", "hg", "as", "zn", "ni", "cr"]
MAILLE = 16000  # mètres, en Lambert II étendu
ORIGINE = (7000, 12000)  # centre de la maille (0, 0)


def couche(nom: str) -> list[dict]:
    q = {"service": "WFS", "version": "2.0.0", "request": "GetFeature", "outputFormat": "application/json", "srsName": "EPSG:4326", "typeNames": f"gissol_rmqs:{nom}"}
    for essai in range(4):
        try:
            with urllib.request.urlopen(urllib.request.Request(f"{WFS}?{urllib.parse.urlencode(q)}", headers=UA), timeout=120) as r:
                return json.load(r)["features"]
        except (OSError, ValueError, KeyError) as e:
            print(f"{nom} : essai {essai + 1}, {e}", file=sys.stderr)
            time.sleep(5 * (essai + 1))
    sys.exit(f"{nom} : couche illisible, rien n'est publié")


def lambert2e(lon: float, lat: float) -> tuple[float, float]:
    """WGS84 vers Lambert II étendu (EPSG:27572), la projection de la grille RMQS. Même calcul dans src/lib/metaux.ts."""
    a, f = 6378137.0, 1 / 298.257223563
    e2 = f * (2 - f)
    x, y = math.radians(lon), math.radians(lat)
    n = a / math.sqrt(1 - e2 * math.sin(y) ** 2)
    # changement de référentiel WGS84 vers NTF
    X, Y, Z = n * math.cos(y) * math.cos(x) + 168, n * math.cos(y) * math.sin(x) + 60, n * (1 - e2) * math.sin(y) - 320
    a, b = 6378249.2, 6356515.0
    e2 = 1 - (b / a) ** 2
    e = math.sqrt(e2)
    p = math.hypot(X, Y)
    y = math.atan2(Z, p * (1 - e2))
    for _ in range(5):
        y = math.atan2(Z + e2 * a / math.sqrt(1 - e2 * math.sin(y) ** 2) * math.sin(y), p)
    iso = math.log(math.tan(math.pi / 4 + y / 2) * ((1 - e * math.sin(y)) / (1 + e * math.sin(y))) ** (e / 2))
    r = 11745793.39 * math.exp(-0.7289686274 * iso)
    g = 0.7289686274 * (math.atan2(Y, X) - math.radians(2.33722917))
    return 600000 + r * math.sin(g), 8199695.768 - r * math.cos(g)


def communes() -> list[tuple]:
    """Contours (anneau extérieur, métropole) et noms, avec leur emprise."""
    noms = {r[0]: r[1] for r in json.loads((ROOT / "eau.json").read_text("utf-8"))["rows"]}
    l = []
    for f in json.loads((ROOT / "geo" / "communes.geojson").read_text("utf-8"))["features"]:
        code, g = f["properties"]["code_insee"], f["geometry"]
        if not g or code.startswith("97") or code not in noms:
            continue
        for poly in [g["coordinates"]] if g["type"] == "Polygon" else g["coordinates"]:
            xs, ys = [p[0] for p in poly[0]], [p[1] for p in poly[0]]
            l.append((noms[code], poly[0], min(xs), min(ys), max(xs), max(ys)))
    return l


def dedans(x: float, y: float, anneau: list) -> bool:
    ok = False
    for (x1, y1), (x2, y2) in zip(anneau, anneau[1:]):
        if (y1 > y) != (y2 > y) and x < (x2 - x1) * (y - y1) / (y2 - y1) + x1:
            ok = not ok
    return ok


def situer(lon: float, lat: float, coms: list[tuple]) -> tuple[str, float, float]:
    """Commune du centre de maille, ou la plus proche : au-delà de 1,5 km, le point y est ramené."""
    for nom, anneau, a, b, c, d in coms:
        if a <= lon <= c and b <= lat <= d and dedans(lon, lat, anneau):
            return nom, lon, lat
    k = math.cos(math.radians(lat))
    mieux = (9.0, "", lon, lat)
    for nom, anneau, a, b, c, d in coms:
        if max((a - lon) * k, (lon - c) * k, b - lat, lat - d) >= mieux[0]:
            continue
        for x, y in anneau:
            e = math.hypot((x - lon) * k, y - lat)
            if e < mieux[0]:
                # un peu à l'intérieur de la commune, pas sur son trait
                mieux = (e, nom, x + ((a + c) / 2 - x) * 0.3, y + ((b + d) / 2 - y) * 0.3)
    # les contours simplifiés laissent de petits vides entre communes : là, le point ne bouge pas
    return (mieux[1], lon, lat) if mieux[0] < 0.015 else mieux[1:]


def main() -> None:
    sites: dict[int, dict] = {}
    demandes = []
    for m in METAUX:
        for suffixe, champ in (("surf", f"{m}_tot_1"), ("prof", f"{m}_tot_2")):
            # l'arsenic n'a pas été publié entre 30 et 50 cm, le mercure y a sept valeurs seulement
            if suffixe == "prof" and m in ("as", "hg"):
                continue
            demandes.append((f"teneur_{m}_tot_{suffixe}", f"{m}_{suffixe}", champ))
    with ThreadPoolExecutor(4) as pool:
        lues = list(pool.map(couche, [d[0] for d in demandes] + ["vibrisses_pb_0_30"]))
    for (_, cle, champ), features in zip(demandes, lues):
        for f in features:
            p = f["properties"]
            s = sites.setdefault(p["id_site"], {"xy": f["geometry"]["coordinates"]})
            s[cle] = p[champ]
    for f in lues[-1]:
        p = f["properties"]
        if p["no_cellule"] in sites:
            for m in METAUX:
                sites[p["no_cellule"]][f"{m}_seuil"] = p[f"{m}_hz0_30"]

    coms = communes()
    rows, ecart = [], 0.0
    for i, s in sorted(sites.items()):
        if all(s.get(f"{m}_surf") is None for m in METAUX):
            continue
        x, y = lambert2e(*s["xy"])
        c, l = (x - ORIGINE[0]) / MAILLE, (y - ORIGINE[1]) / MAILLE
        ecart = max(ecart, abs(c - round(c)), abs(l - round(l)))
        nom, lon, lat = situer(*s["xy"], coms)
        rows.append([str(i), nom, round(lon, 4), round(lat, 4), round(c), round(l)] + [s.get(f"{m}_{k}") for m in METAUX for k in ("surf", "seuil", "prof")])
    if ecart > 0.02:
        sys.exit(f"grille de 16 km non reconnue (écart de {ecart:.3f} maille) : rien n'est publié")
    if len({(r[4], r[5]) for r in rows}) != len(rows):
        sys.exit("deux prélèvements dans la même maille : rien n'est publié")
    out = {
        "source": SOURCE,
        "url": PAGE,
        "updated": datetime.now(timezone.utc).replace(microsecond=0).isoformat(),
        "campagne": [2000, 2009],
        "unite": "mg/kg",
        "columns": ["id", "nom", "lon", "lat", "col", "lig"] + [f"{m}_{k}" for m in METAUX for k in ("surf", "seuil", "prof")],
        "rows": rows,
    }
    OUT.write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")), "utf-8")
    print(f"{len(rows)} prélèvements, écart à la grille {ecart:.4f} maille, {OUT.stat().st_size // 1000} ko")


if __name__ == "__main__":
    main()
