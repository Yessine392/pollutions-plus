#!/usr/bin/env python3
"""Construit public/data/industrie.json : établissements industriels qui déclarent
leurs rejets de polluants (registre IREP / E-PRTR, Géorisques).

Source : https://files.georisques.fr/irep/{année}.zip (emissions.csv, etablissements.csv).
On prend le millésime le plus récent disponible. Les coordonnées sont fournies dans des
projections variables (colonne Code_EPSG) : Lambert-93 et WGS84 sont convertis, le reste
est géocodé par commune via geo.api.gouv.fr. Bibliothèque standard uniquement."""
import csv
import datetime as dt
import io
import json
import math
import re
import unicodedata
import urllib.request
import zipfile
from collections import defaultdict
from pathlib import Path

OUT = Path(__file__).resolve().parent.parent / "public" / "data" / "industrie.json"
UA = {"User-Agent": "pollutions-plus-data-build"}

# Polluants mis en avant (clé courte -> motifs reconnus dans le libellé IREP, milieu)
KEYS = {
    "co2": (r"^CO2|dioxyde de carbone", "air"),
    "nox": (r"oxydes d'azote|NOx", "air"),
    "so2": (r"oxydes de soufre|SOx|SO2", "air"),
    "pm10": (r"PM10|poussi", "air"),
    "cov": (r"COVNM|compos.s organiques volatils", "air"),
    "metaux": (r"mercure|plomb|cadmium|arsenic|nickel|chrome|zinc|cuivre", None),
}


def get(url, timeout=300):
    with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=timeout) as r:
        return r.read()


def norm(s):
    s = unicodedata.normalize("NFKD", s or "").encode("ascii", "ignore").decode().lower()
    return re.sub(r"[^a-z0-9]+", "_", s).strip("_")


def read_csv(z, name):
    raw = z.read(name)
    for enc in ("utf-8-sig", "cp1252"):
        try:
            text = raw.decode(enc)
            break
        except UnicodeDecodeError:
            continue
    first = text.split("\n", 1)[0]
    delim = max([",", ";", "\t"], key=first.count)
    rows = list(csv.DictReader(io.StringIO(text), delimiter=delim))
    out = [{norm(k): (v or "").strip() for k, v in r.items() if k} for r in rows]
    print(f"{name}: {len(out)} lignes, colonnes : {list(out[0].keys()) if out else []}")
    if out:
        print("  exemple :", out[0])
    return out


def num(s):
    s = (s or "").replace("\u202f", "").replace(" ", "").replace(",", ".")
    try:
        return float(s)
    except ValueError:
        return None


def lambert93_to_wgs84(x, y):
    """Inverse Lambert-93 (IGN, ellipsoïde GRS80)."""
    n = 0.7256077650532670
    c = 11754255.426096
    xs, ys = 700000.0, 12655612.049876
    e = 0.0818191910428158
    lon0 = math.radians(3.0)
    dx, dy = x - xs, y - ys
    r = math.hypot(dx, dy)
    gamma = math.atan2(dx, -dy)
    lon = lon0 + gamma / n
    lat_iso = -1.0 / n * math.log(abs(r / c))
    lat = 2 * math.atan(math.exp(lat_iso)) - math.pi / 2
    for _ in range(12):
        lat = 2 * math.atan(
            ((1 + e * math.sin(lat)) / (1 - e * math.sin(lat))) ** (e / 2) * math.exp(lat_iso)
        ) - math.pi / 2
    return math.degrees(lon), math.degrees(lat)


def in_france(lon, lat):
    metro = -5.5 <= lon <= 9.8 and 41.2 <= lat <= 51.2
    drom = (-63 <= lon <= -60.7 and 14.3 <= lat <= 16.6) or (55 <= lon <= 56 and -21.5 <= lat <= -20.8) \
        or (-55 <= lon <= -51 and 2 <= lat <= 6) or (44.9 <= lon <= 45.4 and -13.1 <= lat <= -12.5)
    return metro or drom


def coords(r):
    x, y = num(r.get("coordonnees_x")), num(r.get("coordonnees_y"))
    epsg = (r.get("code_epsg") or "").strip()
    if x is None or y is None:
        return None
    cands = []
    if epsg == "2154" or (x > 1e5 and y > 6e6):
        cands.append(lambert93_to_wgs84(x, y))
    cands += [(x, y), (y, x)]
    for lon, lat in cands:
        if in_france(lon, lat):
            return round(lon, 5), round(lat, 5)
    return None


def latest_zip():
    year = dt.date.today().year
    for y in range(year, 2018, -1):
        url = f"https://files.georisques.fr/irep/{y}.zip"
        try:
            data = get(url)
            print("IREP :", url, len(data), "octets")
            return y, data
        except Exception as exc:  # noqa: BLE001
            print("absent :", url, exc)
    raise SystemExit("aucun millésime IREP trouvé")


def commune_centres():
    try:
        data = json.loads(get("https://geo.api.gouv.fr/communes?fields=code,nom,centre,codesPostaux&format=json"))
    except Exception as exc:  # noqa: BLE001
        print("geo.api indisponible :", exc)
        return {}
    by_name = {}
    for c in data:
        if not c.get("centre"):
            continue
        lon, lat = c["centre"]["coordinates"]
        for cp in c.get("codesPostaux") or []:
            by_name[(cp, norm(c["nom"]))] = (round(lon, 5), round(lat, 5))
            by_name.setdefault((cp, ""), (round(lon, 5), round(lat, 5)))
    return by_name


def main():
    year, data = latest_zip()
    z = zipfile.ZipFile(io.BytesIO(data))
    names = z.namelist()
    print("fichiers :", names)
    pick = lambda key: next(n for n in names if key in n.lower() and n.lower().endswith(".csv"))  # noqa: E731
    etabs = read_csv(z, pick("etablissement"))
    ems = read_csv(z, pick("emission"))

    centres = None
    sites = {}
    missing = 0
    for r in etabs:
        ident = r.get("identifiant")
        if not ident:
            continue
        pt = coords(r)
        if pt is None:
            if centres is None:
                centres = commune_centres()
            cp = r.get("code_postal", "")
            pt = centres.get((cp, norm(r.get("commune")))) or centres.get((cp, ""))
        if pt is None:
            missing += 1
            continue
        sites[ident] = {
            "nom": r.get("nom_etablissement", "").title()[:80],
            "commune": r.get("commune", "").title(),
            "activite": (r.get("libelle_eprtr") or r.get("libelle_ape") or "")[:90],
            "pt": pt,
        }
    print(f"{len(sites)} établissements localisés, {missing} sans coordonnées")

    # année la plus récente présente dans le fichier des émissions
    ycol = "annee_emission"
    years = [int(r[ycol]) for r in ems if r.get(ycol, "").isdigit()]
    ymax = max(years) if years else year
    agg = defaultdict(lambda: {"air": {}, "eau": {}, "sol": {}})
    for r in ems:
        if r.get(ycol) and r[ycol].isdigit() and int(r[ycol]) != ymax:
            continue
        ident = r.get("identifiant")
        if ident not in sites:
            continue
        milieu = norm(r.get("milieu"))
        m = "air" if "air" in milieu else "eau" if "eau" in milieu else "sol" if "sol" in milieu else None
        q = num(r.get("quantite"))
        if not m or q is None:
            continue
        unit = norm(r.get("unite", "kg_an"))
        if unit.startswith("t"):
            q *= 1000
        pol = r.get("polluant", "").strip()
        agg[ident][m][pol] = agg[ident][m].get(pol, 0) + q

    cols = ["nom", "commune", "activite", "lon", "lat", "co2", "nox", "so2", "pm10", "cov", "metaux", "nair", "neau", "top"]
    rows = []
    for ident, a in agg.items():
        s = sites[ident]
        vals = {}
        for key, (pat, milieu) in KEYS.items():
            tot = 0.0
            for m in ([milieu] if milieu else ["air", "eau", "sol"]):
                for pol, q in a[m].items():
                    if re.search(pat, pol, re.I):
                        tot += q
            vals[key] = round(tot) if tot else 0
        top = sorted(((m, p, q) for m in a for p, q in a[m].items()), key=lambda t: -t[2])
        top = [[m, p[:60], round(q, 1)] for m, p, q in top if not re.search(r"^CO2", p)][:8]
        rows.append([
            s["nom"], s["commune"], s["activite"], s["pt"][0], s["pt"][1],
            vals["co2"], vals["nox"], vals["so2"], vals["pm10"], vals["cov"], vals["metaux"],
            len(a["air"]), len(a["eau"]), top,
        ])
    rows.sort(key=lambda r: -(r[5] or 0))
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps({
        "source": f"Registre français des émissions polluantes (IREP, Géorisques), déclarations {ymax}",
        "annee": ymax,
        "unites": "kg/an",
        "columns": cols,
        "rows": rows,
    }, ensure_ascii=False, separators=(",", ":")))
    print(f"OK : {len(rows)} établissements avec rejets {ymax} -> {OUT} ({OUT.stat().st_size // 1024} Ko)")


if __name__ == "__main__":
    main()
