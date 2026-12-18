#!/usr/bin/env python3
"""Construit les couches de la vue « Territoire » (bibliothèque standard uniquement).

Sorties dans public/data/ :
- radon.json      potentiel radon par commune (IRSN, 3 classes), data.gouv.fr
- casias.json     anciens sites industriels et activités de service (CASIAS, ex-BASIAS) comptés
                  par commune, via le WFS Géorisques (couche ms:SSP_ETS_GE_POINT)
- sis.json        secteurs d'information sur les sols (SIS), points, WFS Géorisques
- baignade.json   classement sanitaire des sites de baignade (ministère de la Santé), data.gouv.fr
- pesticides.json achats de substances pesticides par code postal de l'acheteur (BNV-D, OFB),
                  dernière année publiée, rapportés à la surface des communes du code postal

Chaque couche est construite indépendamment : si une source ne répond pas, les autres
fichiers sont quand même écrits et l'ancien fichier de la source en panne est conservé.
Usage : python scripts/build_territoire.py [radon casias sis baignade pesticides]
"""
import csv
import gzip
import io
import json
import math
import re
import sys
import time
import traceback
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
from datetime import date
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent / "public" / "data"
UA = {"User-Agent": "pollutions-plus-data-build"}
DGF = "https://www.data.gouv.fr/api/1/datasets"
WFS = "https://www.georisques.gouv.fr/services"
MS = "{http://mapserver.gis.umn.edu/mapserver}"
WFS_NS = "{http://www.opengis.net/wfs/2.0}"
TODAY = date.today().isoformat()


def fetch(url, tries=4, timeout=300):
    for k in range(tries):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=timeout) as r:
                return r.read()
        except Exception as exc:  # noqa: BLE001
            if k == tries - 1:
                raise
            print("  nouvel essai :", exc)
            time.sleep(5 * (k + 1))


def text_of(raw):
    data = raw[3:] if raw.startswith(b"\xef\xbb\xbf") else raw
    try:
        return data.decode("utf-8")
    except UnicodeDecodeError:
        return data.decode("latin-1")


def resource(dataset, pick):
    """URL de téléchargement de la ressource d'un jeu data.gouv.fr choisie par pick(titre, format)."""
    d = json.loads(fetch(f"{DGF}/{dataset}/"))
    for r in d["resources"]:
        if pick(r.get("title") or "", (r.get("format") or "").lower()):
            return r["url"], r.get("title"), r.get("last_modified")
    raise RuntimeError(f"aucune ressource retenue dans {dataset}")


def write(name, obj):
    out = ROOT / name
    out.write_text(json.dumps(obj, ensure_ascii=False, separators=(",", ":")))
    print(f"OK : {out.name} ({out.stat().st_size // 1024} Ko)")


# ---------- surfaces des communes (contours simplifiés déjà servis par le site) ----------

def ring_area_km2(ring):
    """Aire d'un anneau lon/lat sur la sphère (formule de Chamberlain et Duquette)."""
    r = 6371.0088
    s = 0.0
    for i in range(len(ring) - 1):
        (x1, y1), (x2, y2) = ring[i][:2], ring[i + 1][:2]
        s += math.radians(x2 - x1) * (2 + math.sin(math.radians(y1)) + math.sin(math.radians(y2)))
    return abs(s) * r * r / 2


def commune_areas():
    fc = json.loads((ROOT / "geo" / "communes.geojson").read_text(encoding="utf-8"))
    areas = {}
    for f in fc["features"]:
        g = f["geometry"]
        if not g:
            continue
        polys = g["coordinates"] if g["type"] == "MultiPolygon" else [g["coordinates"]]
        a = 0.0
        for p in polys:
            a += ring_area_km2(p[0]) - sum(ring_area_km2(h) for h in p[1:])
        code = f["properties"]["code_insee"]
        areas[code] = areas.get(code, 0) + a
    return areas


# ---------- WFS Géorisques ----------

def wfs_page(typename, props, start, page):
    raw = fetch(WFS + "?" + urllib.parse.urlencode({
        "service": "WFS", "version": "2.0.0", "request": "GetFeature",
        "typeNames": typename, "count": page, "startIndex": start,
        "propertyName": ",".join(props),
    }))
    clean = re.sub(r"[\x00-\x08\x0b\x0c\x0e-\x1f]", " ", raw.decode("utf-8", "replace"))
    try:
        root = ET.fromstring(clean.encode("utf-8"))
    except ET.ParseError as exc:
        print(f"  {typename} startIndex={start} : XML illisible ({exc}), page ignorée")
        return None
    rows = []
    for m in root.iter(WFS_NS + "member"):
        if not len(m):
            continue
        rec = {}
        for p in props:
            el = m[0].find(MS + p)
            rec[p] = (el.text or "").strip() if el is not None and el.text else ""
        rows.append(rec)
    return rows


def wfs_pages(typename, props, page=500, limit=600000, par=4):
    """Toutes les pages d'une couche WFS (500 objets au plus par requête), par lots de `par` requêtes."""
    from concurrent.futures import ThreadPoolExecutor

    start = 0
    with ThreadPoolExecutor(par) as ex:
        while start < limit:
            starts = [start + k * page for k in range(par)]
            pages = list(ex.map(lambda s: wfs_page(typename, props, s, page), starts))
            for s, rows in zip(starts, pages):
                if rows is None:
                    continue
                yield rows
                if s % 20000 == 0:
                    print(f"  {typename} startIndex={s} : {len(rows)} objets")
                if len(rows) < page:
                    return
            start += par * page


# ---------- couches ----------

def build_radon():
    url, _, _ = resource("connaitre-le-potentiel-radon-de-ma-commune", lambda t, f: f == "csv")
    rows = csv.DictReader(io.StringIO(text_of(fetch(url))), delimiter=";")
    v = {}
    for r in rows:
        code = (r.get("insee_com") or "").strip().zfill(5)
        cls = (r.get("classe_potentiel") or "").strip()
        if code and cls in ("1", "2", "3"):
            v[code] = int(cls)
    counts = {c: sum(1 for x in v.values() if x == c) for c in (1, 2, 3)}
    print("radon, communes par classe :", counts)
    if len(v) < 30000:
        raise RuntimeError(f"radon : seulement {len(v)} communes")
    write("radon.json", {
        "source": "IRSN (ASNR), « Connaître le potentiel radon de ma commune », data.gouv.fr, Licence Ouverte",
        "updated": TODAY,
        "v": v,
    })


def build_casias(areas):
    v = {}
    total = 0
    for rows in wfs_pages("ms:SSP_ETS_GE_POINT", ["code_insee", "etat_activite"]):
        for r in rows:
            code = r["code_insee"].zfill(5) if r["code_insee"] else ""
            if not code:
                continue
            c = v.setdefault(code, [0, 0])
            c[0] += 1
            if r["etat_activite"].lower().startswith("en activit"):
                c[1] += 1
            total += 1
    print(f"casias : {total} sites, {len(v)} communes")
    if total < 100000:
        raise RuntimeError(f"casias : seulement {total} sites")
    # [nombre de sites, dont encore en activité, surface de la commune en km²]
    out = {code: [n, act, round(areas[code], 1)] for code, (n, act) in v.items() if code in areas}
    write("casias.json", {
        "source": "Géorisques, carte des anciens sites industriels et activités de service (CASIAS, ex-BASIAS), BRGM",
        "updated": TODAY,
        "total": total,
        "v": out,
    })


def build_sis():
    pts = []
    for rows in wfs_pages("ms:SSP_CLASSIF_SIS_GE", ["code_metier", "nom_etablissement", "nom_commune", "code_insee", "x_wgs84", "y_wgs84"]):
        for r in rows:
            try:
                lon, lat = float(r["x_wgs84"]), float(r["y_wgs84"])
            except ValueError:
                continue
            pts.append([r["code_metier"], r["nom_etablissement"][:80], r["nom_commune"].title(), r["code_insee"], round(lon, 5), round(lat, 5)])
    print(f"sis : {len(pts)} secteurs")
    if len(pts) < 1000:
        raise RuntimeError(f"sis : seulement {len(pts)} secteurs")
    write("sis.json", {
        "source": "Géorisques, secteurs d'information sur les sols (SIS), arrêtés préfectoraux",
        "updated": TODAY,
        "columns": ["code", "nom", "commune", "insee", "lon", "lat"],
        "rows": pts,
    })


QUALITES = {"excellent": 4, "bon": 3, "suffisant": 2, "insuffisant": 1}


def build_baignade():
    url, _, modif = resource("qualite-des-sites-de-baignade-1", lambda t, f: f == "csv")
    rows = csv.DictReader(io.StringIO(text_of(fetch(url))), delimiter=";")
    out = []
    for r in rows:
        try:
            lat, lon = float(r["latitude"]), float(r["longitude"])
        except (ValueError, KeyError):
            continue
        q = QUALITES.get((r.get("qualite") or "").strip().lower(), 0)
        out.append([
            (r.get("nom_site") or "").strip()[:90],
            (r.get("libelle_geographique") or "").strip(),
            (r.get("code_geographique") or "").strip(),
            "mer" if (r.get("type_eau_norm") or "").upper().startswith("COT") else "douce",
            q,
            round(lon, 5),
            round(lat, 5),
        ])
    print(f"baignade : {len(out)} sites, classes :", {k: sum(1 for x in out if x[4] == q) for k, q in [*QUALITES.items(), ("non classé", 0)]})
    if len(out) < 2000:
        raise RuntimeError(f"baignade : seulement {len(out)} sites")
    write("baignade.json", {
        "source": "Ministère de la Santé (contrôle sanitaire des ARS), dernier classement publié, via data.gouv.fr (TACCT), Licence Ouverte",
        "updated": TODAY,
        "publie": (modif or "")[:10],
        # qualité : 4 excellente, 3 bonne, 2 suffisante, 1 insuffisante, 0 non classé
        "columns": ["nom", "commune", "insee", "eau", "qualite", "lon", "lat"],
        "rows": out,
    })


def build_pesticides(areas):
    # dernière année des achats par code postal et par substance
    d = json.loads(fetch(f"{DGF}/achats-de-pesticides-par-code-postal-1/"))
    best = None
    for r in d["resources"]:
        m = re.search(r"ACHAT_CP_SUBSTANCE_(\d{4})", r.get("title") or "")
        if m and (best is None or int(m.group(1)) > best[0]):
            best = (int(m.group(1)), r["url"], r["title"])
    if not best:
        raise RuntimeError("pesticides : aucun fichier ACHAT_CP_SUBSTANCE")
    annee, url, title = best
    print("pesticides :", title)
    raw = fetch(url, timeout=900)
    if raw[:2] == b"\x1f\x8b":
        raw = gzip.decompress(raw)
    reader = csv.reader(io.StringIO(text_of(raw)), delimiter=";")
    head = [h.strip().strip('"').lower() for h in next(reader)]
    i_cp, i_sub, i_cls, i_q = (head.index(k) for k in ("code_postal_acheteur", "substance", "classification", "quantite_substance"))
    i_et = head.index("achat_etranger") if "achat_etranger" in head else None
    cp_tot = {}
    for r in reader:
        if len(r) <= i_q:
            continue
        cp = r[i_cp].strip().strip('"')
        if not re.fullmatch(r"\d{5}|2[AB]\d{3}", cp):
            continue
        if i_et is not None and r[i_et].strip().lower().startswith("oui"):
            continue
        try:
            q = float(r[i_q].replace(",", "."))
        except ValueError:
            continue
        t = cp_tot.setdefault(cp, [0.0, 0.0, 0.0])
        t[0] += q
        if "CMR" in r[i_cls]:
            t[1] += q
        if "glyphosate" in r[i_sub].lower():
            t[2] += q
    print(f"pesticides {annee} : {len(cp_tot)} codes postaux, {sum(t[0] for t in cp_tot.values()) / 1000:.0f} t")

    # codes postaux -> communes (base officielle des codes postaux, La Poste)
    url_cp, _, _ = resource("base-officielle-des-codes-postaux", lambda t, f: f == "csv")
    cp_com, com_cp = {}, {}
    for r in csv.reader(io.StringIO(text_of(fetch(url_cp))), delimiter=";"):
        if len(r) < 3 or not re.fullmatch(r"\d{5}", r[2].strip()):
            continue
        code, cp = r[0].strip().zfill(5), r[2].strip()
        cp_com.setdefault(cp, set()).add(code)
        com_cp.setdefault(code, set()).add(cp)

    # Groupes : un code postal et ses communes. Une commune à plusieurs codes postaux (grandes villes)
    # réunit tous ses codes postaux. Valeur du groupe = kg achetés / surface totale des communes du groupe.
    out_cp = {}
    for cp, t in cp_tot.items():
        coms = [c for c in cp_com.get(cp, ()) if c in areas]
        if not coms:
            continue
        out_cp[cp] = [round(t[0], 1), round(t[1], 1), round(t[2], 1), round(sum(areas[c] for c in coms), 2), len(coms)]
    groups = {}
    for code, cps in com_cp.items():
        cps = sorted(cp for cp in cps if cp in out_cp)
        if not cps or code not in areas:
            continue
        key = "+".join(cps)
        if key not in groups:
            coms = set().union(*(cp_com[cp] for cp in cps)) & areas.keys()
            surf = sum(areas[c] for c in coms)
            tot = [sum(out_cp[cp][i] for cp in cps) for i in range(3)]
            groups[key] = [key, round(tot[0] / surf, 1) if surf else 0, round(tot[0]), round(tot[1]), round(tot[2]), round(surf), []]
        groups[key][6].append(code)
    n = sum(len(g[6]) for g in groups.values())
    print(f"pesticides : {n} communes rattachées à {len(groups)} groupes de codes postaux")
    if n < 20000:
        raise RuntimeError(f"pesticides : seulement {n} communes")
    write("pesticides.json", {
        "source": f"OFB, banque nationale des ventes de produits phytopharmaceutiques (BNV-D traçabilité), achats {annee} par code postal de l'acheteur ; La Poste, base officielle des codes postaux",
        "annee": annee,
        "updated": TODAY,
        # total national (chaque code postal compté une fois) : kg toutes substances, dont CMR, dont glyphosate
        "total": [round(sum(t[i] for t in cp_tot.values())) for i in range(3)],
        # Un groupe = un code postal (ou les codes postaux d'une même grande ville) et ses communes.
        "columns": ["cp", "kg_km2", "kg", "kg_cmr", "kg_glyphosate", "km2", "communes"],
        "rows": sorted(groups.values()),
    })


def main():
    want = set(sys.argv[1:]) or {"radon", "casias", "sis", "baignade", "pesticides"}
    areas = commune_areas() if want & {"casias", "pesticides"} else {}
    failed = []
    for name, fn in [
        ("radon", build_radon),
        ("baignade", build_baignade),
        ("sis", build_sis),
        ("pesticides", lambda: build_pesticides(areas)),
        ("casias", lambda: build_casias(areas)),
    ]:
        if name not in want:
            continue
        print(f"== {name}")
        try:
            fn()
        except Exception:  # noqa: BLE001
            traceback.print_exc()
            failed.append(name)
    if failed:
        print("ÉCHEC :", ", ".join(failed))
        sys.exit(1)


if __name__ == "__main__":
    main()
