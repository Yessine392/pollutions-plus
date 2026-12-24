#!/usr/bin/env python3
"""Construit les couches de la vue « Territoire » (bibliothèque standard uniquement).

Sorties dans public/data/ :
- radon.json      potentiel radon par commune (IRSN, 3 classes), data.gouv.fr
- casias.json     anciens sites industriels et activités de service (CASIAS, ex-BASIAS) comptés
                  par commune, via le WFS Géorisques (couche ms:SSP_ETS_GE_POINT)
- sis.json        secteurs d'information sur les sols (SIS), points, WFS Géorisques
- baignade.json   classement sanitaire des sites de baignade (ministère de la Santé), data.gouv.fr
- baignade/       prélèvements, classements et interdictions des dernières saisons, site par site, un fichier
                  par département : la carte ne le charge qu'au clic sur une eau de baignade
- pesticides.json achats de substances pesticides par code postal de l'acheteur (BNV-D, OFB),
                  dernière année publiée, rapportés à la surface des communes du code postal

Chaque couche est construite indépendamment : si une source ne répond pas, les autres
fichiers sont quand même écrits et l'ancien fichier de la source en panne est conservé.
Usage : python scripts/build_territoire.py [radon casias sis baignade releves pesticides]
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
import unicodedata
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
from collections import Counter
from datetime import date
from pathlib import Path

import positions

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

def wfs_rows(raw, props):
    """Objets d'une réponse WFS. Lève une erreur si le serveur a répondu par un message d'erreur :
    sans cela, une panne passagère ressemblerait à la fin de la couche."""
    clean = re.sub(r"[\x00-\x08\x0b\x0c\x0e-\x1f]", " ", raw.decode("utf-8", "replace"))
    root = ET.fromstring(clean.encode("utf-8"))
    if not root.tag.endswith("FeatureCollection"):
        raise RuntimeError(f"réponse WFS inattendue : {' '.join(root.itertext()).strip()[:200]}")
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


def wfs_page(typename, props, start, page, tri, tries=4):
    url = WFS + "?" + urllib.parse.urlencode({
        "service": "WFS", "version": "2.0.0", "request": "GetFeature",
        "typeNames": typename, "count": page, "startIndex": start,
        "propertyName": ",".join(props), "sortBy": tri,
    })
    for k in range(tries):
        raw = fetch(url)
        try:
            return wfs_rows(raw, props)
        except (ET.ParseError, RuntimeError) as exc:
            if k == tries - 1:
                raise RuntimeError(f"{typename} startIndex={start} : {exc}") from exc
            print(f"  {typename} startIndex={start} : {exc}, nouvel essai")
            time.sleep(5 * (k + 1))


def wfs_pages(typename, props, tri, page=500, limit=600000, par=4):
    """Toutes les pages d'une couche WFS (500 objets au plus par requête), par lots de `par` requêtes.

    `tri` : identifiant unique de la couche. Sans tri, le serveur renvoie les objets dans un ordre qui
    peut changer d'une page à l'autre (doublons et oublis). La fin de la couche est une page VIDE : le
    serveur renvoie parfois une page incomplète au milieu, et s'y arrêter avait fait perdre 50 000
    anciens sites industriels (Paris, Bas-Rhin, Loiret…)."""
    from concurrent.futures import ThreadPoolExecutor

    vus = set()
    with ThreadPoolExecutor(par) as ex:
        for start in range(0, limit, par * page):
            starts = [start + k * page for k in range(par)]
            pages = list(ex.map(lambda s: wfs_page(typename, props, s, page, tri), starts))
            for s, rows in zip(starts, pages):
                neufs = [r for r in rows if r[tri] not in vus]
                vus.update(r[tri] for r in neufs)
                if s % 20000 == 0 or 0 < len(rows) < page:
                    print(f"  {typename} startIndex={s} : {len(rows)} objets")
                yield neufs
            if not pages[-1]:
                return
    raise RuntimeError(f"{typename} : plus de {limit} objets, limite à relever")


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


# Arrondissements de Paris, Lyon et Marseille : comptés avec leur commune, comme les contours de la carte
ARRONDISSEMENTS = {
    **{f"751{i:02d}": "75056" for i in range(1, 21)},
    **{f"6938{i}": "69123" for i in range(1, 10)},
    **{f"132{i:02d}": "13055" for i in range(1, 17)},
}


def communes_absorbees():
    """Ancien code INSEE -> code de la commune actuelle, pour les communes déléguées ou associées."""
    try:
        rows = json.loads(fetch("https://geo.api.gouv.fr/communes_associees_deleguees?fields=code,chefLieu&format=json"))
    except Exception as exc:  # noqa: BLE001
        print("  communes déléguées indisponibles :", exc)
        return {}
    return {r["code"]: r["chefLieu"] for r in rows if r.get("chefLieu") and r["chefLieu"] != r["code"]}


def compter_casias(pages, areas, anciennes):
    """Sites par commune actuelle. Rend (comptes, total, sites dont la commune n'est pas sur la carte)."""
    v, total, perdus = {}, 0, 0
    for rows in pages:
        for r in rows:
            total += 1
            code = r["code_insee"].zfill(5) if r["code_insee"] else ""
            code = ARRONDISSEMENTS.get(code, code)
            if code not in areas:
                code = anciennes.get(code, code)
            if code not in areas:
                perdus += 1
                continue
            c = v.setdefault(code, [0, 0])
            c[0] += 1
            if r["etat_activite"].lower().startswith("en activit"):
                c[1] += 1
    return v, total, perdus


def build_casias(areas):
    pages = wfs_pages("ms:SSP_ETS_GE_POINT", ["id_etablissement", "code_insee", "etat_activite"], "id_etablissement")
    v, total, perdus = compter_casias(pages, areas, communes_absorbees())
    print(f"casias : {total} sites, {len(v)} communes, {perdus} sites sans commune reconnue")
    if total < 280000:
        raise RuntimeError(f"casias : seulement {total} sites (309 716 en décembre 2026)")
    # [nombre de sites, dont encore en activité, surface de la commune en km²]
    write("casias.json", {
        "source": "Géorisques, carte des anciens sites industriels et activités de service (CASIAS, ex-BASIAS), BRGM",
        "updated": TODAY,
        "total": total,
        "v": {code: [n, act, round(areas[code], 1)] for code, (n, act) in sorted(v.items())},
    })


def build_sis():
    pts, sites = [], []
    champs = ["id", "code_metier", "nom_etablissement", "nom_commune", "code_insee", "x_wgs84", "y_wgs84", "adresse", "code_postal"]
    for rows in wfs_pages("ms:SSP_CLASSIF_SIS_GE", champs, "id"):
        for r in rows:
            try:
                lon, lat = round(float(r["x_wgs84"]), 5), round(float(r["y_wgs84"]), 5)
            except ValueError:
                continue
            pts.append([r["code_metier"], r["nom_etablissement"][:80], r["nom_commune"].title(), r["code_insee"], lon, lat, positions.EXACT])
            sites.append({"nom": r["nom_etablissement"], "lon": lon, "lat": lat, "insee": [r["code_insee"]], "commune": r["nom_commune"],
                          "cp": r["code_postal"], "adresse": r["adresse"], "polygone": True})
    # un secteur à cheval sur plusieurs communes a une ligne par commune, avec le même point
    par_code = {}
    for p, s in zip(pts, sites):
        par_code.setdefault((p[0], p[4], p[5]), set()).add(p[3])
    for p, s in zip(pts, sites):
        s["insee"] = sorted(par_code[(p[0], p[4], p[5])])
    communes = positions.Communes.charger()
    bouges = signales = 0
    for i, c in positions.controler_sols(sites, communes).items():
        p = pts[i]
        if "point" in c:
            print(f"  {p[1][:40]} ({p[2]}) : {p[4]}, {p[5]} remplacé par {c['point']}, précision {c['precis']}")
            p[4], p[5] = c["point"]
            bouges += 1
        elif "insee" in c:
            print(f"  {p[1][:40]} : commune {p[2]} corrigée en {communes.nom[c['insee']]}")
            p[2], p[3] = communes.nom[c["insee"]], c["insee"]
        p[6] = c.get("precis", positions.HORS_COMMUNE)
        signales += p[6] != positions.EXACT
    total = len({p[0] for p in pts})
    print(f"sis : {len(pts)} lignes, {total} secteurs, {bouges} déplacés, {signales} signalés")
    if len(pts) < 1000:
        raise RuntimeError(f"sis : seulement {len(pts)} secteurs")
    write("sis.json", {
        "source": "Géorisques, secteurs d'information sur les sols (SIS), arrêtés préfectoraux",
        "updated": TODAY,
        "total": total,
        "columns": ["code", "nom", "commune", "insee", "lon", "lat", "precis"],
        "controle": {"positions": {"deplaces": bouges, "signales": signales}},
        "rows": pts,
    })


def caler_baignade(rows, communes, officiels):
    """Remet à sa place une eau de baignade située loin de sa commune quand le rapportage européen, autre fichier du
    ministère, l'y place ; sinon la signale. Ajoute la colonne « precis »."""
    for r in rows:
        ecart = communes.ecart((r[5], r[6]), [r[2]])
        precis = positions.EXACT
        if ecart is not None and ecart > positions.DOUTE_KM:
            autre = officiels.get(cle_site(r[2], r[0]))
            if autre and (communes.ecart(autre, [r[2]]) or 0) <= positions.DOUTE_KM:
                print(f"  {r[0]} ({r[1]}) : {r[5]}, {r[6]} remplacé par {autre}")
                r[5], r[6] = autre
            else:
                precis = positions.HORS_COMMUNE
        r.append(precis)


def sites_rapportage():
    """{commune et nom: (lon, lat)} d'après les listes de sites du rapportage, la plus récente en dernier."""
    par, out = fichiers_rapportage(json.loads(fetch(f"{DGF}/{RAPPORTAGE}/"))["resources"]), {}
    for an in sorted(par):
        for r in lignes(par[an]["sites"]) if "sites" in par[an] else ():
            try:
                lon, lat = (round(float(champ(r, k).replace(",", ".")), 5) for k in ("longitude", "latitude"))
            except ValueError:
                continue
            out[cle_site(champ(r, "code insee").zfill(5), champ(r, "nom du site"))] = (lon, lat)
    return out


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
    caler_baignade(out, positions.Communes.charger(), sites_rapportage())
    write("baignade.json", {
        "source": "Ministère de la Santé (contrôle sanitaire des ARS), dernier classement publié, via data.gouv.fr (TACCT), Licence Ouverte",
        "updated": TODAY,
        "publie": (modif or "")[:10],
        # qualité : 4 excellente, 3 bonne, 2 suffisante, 1 insuffisante, 0 non classé
        "columns": ["nom", "commune", "insee", "eau", "qualite", "lon", "lat", "precis"],
        "rows": out,
    })
    aligner_classements()


def aligner_classements():
    """Le fichier TACCT publie le classement avec une saison de retard : la carte prend celui du rapportage officiel
    (dossier baignade/, écrit par build_releves). Un site absent du rapportage garde le sien."""
    releves = {}
    saisons = []
    for f in (ROOT / "baignade").glob("*.json"):
        d = json.loads(f.read_text())
        saisons, releves = d["saisons"], {**releves, **d["sites"]}
    if not saisons:
        return
    carte, an, changes, sans = json.loads((ROOT / "baignade.json").read_text()), saisons[-1], 0, 0
    c = {k: i for i, k in enumerate(carte["columns"])}
    for r in carte["rows"]:
        q = releves.get(cle_site(r[c["insee"]], r[c["nom"]]), {}).get("q", {}).get(str(an))
        sans += q is None
        if q is not None and q != r[c["qualite"]]:
            r[c["qualite"]] = q
            changes += 1
    carte["classement"] = an
    carte["source"] = f"Ministère de la Santé (contrôle sanitaire des ARS), classement {an}, via data.gouv.fr, Licence Ouverte"
    write("baignade.json", carte)
    print(f"  classement {an} : {changes} sites changent de classe, {sans} sans classement cette saison")


# Rapportage européen de la saison balnéaire : un jeu de quatre fichiers par saison, publié l'été suivant
RAPPORTAGE = "donnees-de-rapportage-de-la-saison-balneaire-1"
SAISONS = 4
STATUTS = {"pre-saison": 1, "pendant une pollution": 2, "fin de pollution": 3}  # 0 : prélèvement ordinaire


def plat(t):
    """Sans accents, en minuscules, soulignés et espaces confondus : les titres changent d'une année à l'autre."""
    t = unicodedata.normalize("NFD", t or "").encode("ascii", "ignore").decode().lower()
    return re.sub(r"[\s_]+", " ", t).strip()


def jour(t):
    m = re.match(r"(\d{2})/(\d{2})/(\d{4})", (t or "").strip())
    return f"{m[3]}-{m[2]}-{m[1]}" if m else None


def lignes(url):
    """Lignes d'un fichier du rapportage, avec des noms de colonnes sans accents."""
    lu = csv.reader(io.StringIO(text_of(fetch(url))), delimiter=";")
    tete = [plat(h) for h in next(lu)]
    for r in lu:
        yield dict(zip(tete, r))


def champ(r, *debuts):
    """Première colonne dont le nom commence par l'un des débuts donnés."""
    for d in debuts:
        for k, v in r.items():
            if k.startswith(d):
                return (v or "").strip()
    return ""


def classement(t):
    """4 excellent à 1 insuffisant, comme dans baignade.json ; le ministère écrit le mot jusqu'en 2023, puis 1 à 4."""
    t = plat(t)
    if t in ("1", "2", "3", "4"):
        return 5 - int(t)
    # « insuffisamment de prélèvements » n'est pas un classement
    return next((q for mot, q in (("excellent", 4), ("bon", 3), ("suffisant", 2), ("insuffisant", 1)) if t.startswith(mot)), 0)


def cle_site(insee, nom):
    return f"{insee}|{plat(nom)}"


def fichiers_rapportage(ressources):
    """{saison: {"sites" | "carac" | "saison" | "resultats": url}} pour les fichiers CSV du jeu."""
    par = {}
    for r in ressources:
        t = plat(r.get("title"))
        an = re.search(r"20\d\d", t)
        genre = next((g for g, mot in (("resultats", "resultat"), ("carac", "caracteristique"), ("saison", "informations sur la saison"), ("sites", "liste des sites")) if mot in t.replace("-", " ")), None)
        if an and genre and (r.get("format") or "").lower() == "csv":
            par.setdefault(int(an[0]), {}).setdefault(genre, r["url"])
    return par


def build_releves():
    carte = json.loads((ROOT / "baignade.json").read_text())
    c = {k: i for i, k in enumerate(carte["columns"])}
    par = fichiers_rapportage(json.loads(fetch(f"{DGF}/{RAPPORTAGE}/"))["resources"])
    saisons = sorted(a for a, f in par.items() if {"resultats", "carac"} <= f.keys())[-SAISONS:]
    if not saisons:
        raise RuntimeError("relevés de baignade : aucune saison complète")
    print("relevés de baignade : saisons", saisons)

    # code européen du site → notre site, par commune et nom, sinon par la position (à une centaine de mètres)
    noms = {cle_site(r[c["insee"]], r[c["nom"]]): r for r in carte["rows"]}
    lieux = {(r[c["insee"]], round(r[c["lon"]], 3), round(r[c["lat"]], 3)): r for r in carte["rows"]}
    code_de = {}
    for an in sorted(par, reverse=True):
        if "sites" not in par[an]:
            continue
        for r in lignes(par[an]["sites"]):
            code = champ(r, "code unique")
            insee = champ(r, "code insee").zfill(5)
            site = noms.get(cle_site(insee, champ(r, "nom du site")))
            if not site:
                try:
                    lon, lat = (float(champ(r, k).replace(",", ".")) for k in ("longitude", "latitude"))
                except ValueError:
                    continue
                site = lieux.get((insee, round(lon, 3), round(lat, 3)))
            if code and site:
                code_de.setdefault(code, cle_site(site[c["insee"]], site[c["nom"]]))
    # FRK2101010D001530 : la lettre dit si les limites sont celles de l'eau douce (D) ou de la mer, estuaires compris
    eau_de = {cle: "douce" if code[-7:-6] == "D" else "mer" for code, cle in code_de.items()}
    print("  types d'eau :", Counter((code[-7:-6], noms[cle][c["eau"]]) for code, cle in code_de.items() if cle in noms))

    sites = {}
    for an in saisons:
        for r in lignes(par[an]["carac"]):
            cle = code_de.get(champ(r, "code unique"))
            if not cle:
                continue
            s = sites.setdefault(cle, {"id": None, "q": {}, "p": {}, "e": []})
            s["q"][str(an)] = classement(champ(r, "classement"))
            m = re.search(r"idSite=(\d+)&codeDept=(\w+)", champ(r, "lien url"), re.I)
            if m:
                s["id"] = m[2] + m[1]
        classes = sum(1 for s in sites.values() if s["q"].get(str(an)))
        if classes < 0.8 * len(carte["rows"]):
            raise RuntimeError(f"relevés de baignade : {classes} sites classés en {an}, le codage du classement a dû changer")
        lus = 0
        for r in lignes(par[an]["resultats"]):
            cle, d = code_de.get(champ(r, "code unique")), jour(champ(r, "date d"))
            statut = plat(champ(r, "statut du prelevement"))
            if not cle or not d or "manquant" in statut:
                continue
            try:
                germes = [int(float(champ(r, k).replace(",", "."))) for k in ('resultat "ent', 'resultat "esch')]
            except ValueError:
                continue
            # négatif : sous la limite de détection (la colonne n'existe que depuis la saison 2025)
            germes = [-v if "detection" in plat(champ(r, k)) else v for v, k in zip(germes, ("statut du resultat ei", "statut du resultat ec"))]
            sites.setdefault(cle, {"id": None, "q": {}, "p": {}, "e": []})["p"].setdefault(str(an), []).append([d, *germes, next((n for mot, n in STATUTS.items() if mot in statut), 0)])
            lus += 1
        print(f"  {an} : {lus} prélèvements rattachés")
    derniere = saisons[-1]
    if "saison" in par[derniere]:
        for r in lignes(par[derniere]["saison"]):
            cle, t = code_de.get(champ(r, "code unique")), champ(r, "type d'evenement")
            a, b = jour(champ(r, "date de debut")), jour(champ(r, "date de fin"))
            if cle in sites and a and "interdiction" in plat(t):
                sites[cle]["e"].append([t, a, b])

    if len(sites) < 0.8 * len(carte["rows"]):
        raise RuntimeError(f"relevés de baignade : {len(sites)} sites rattachés sur {len(carte['rows'])}")
    dossier = ROOT / "baignade"
    dossier.mkdir(exist_ok=True)
    par_dep = {}
    for cle, s in sites.items():
        s["eau"] = eau_de[cle]
        for l in s["p"].values():
            l.sort()
        s["e"].sort(key=lambda e: e[1])
        par_dep.setdefault(cle[:3] if cle.startswith("97") else cle[:2], {})[cle] = s
    for vieux in dossier.glob("*.json"):
        if vieux.stem not in par_dep:
            vieux.unlink()
    for dep, l in sorted(par_dep.items()):
        (dossier / f"{dep}.json").write_text(json.dumps({"updated": TODAY, "saisons": saisons, "sites": dict(sorted(l.items()))}, ensure_ascii=False, separators=(",", ":")))
    poids = sum(f.stat().st_size for f in dossier.glob("*.json"))
    print(f"OK : baignade/ {len(sites)} sites sur {len(carte['rows'])}, {len(par_dep)} départements, {poids // 1024} Ko")
    aligner_classements()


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
    want = set(sys.argv[1:]) or {"radon", "casias", "sis", "baignade", "releves", "pesticides"}
    areas = commune_areas() if want & {"casias", "pesticides"} else {}
    failed = []
    for name, fn in [
        ("radon", build_radon),
        ("baignade", build_baignade),
        ("releves", build_releves),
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
