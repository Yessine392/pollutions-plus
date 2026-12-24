#!/usr/bin/env python3
"""Cartes de bruit des routes et des voies ferrées, jour (Lden) et nuit (Ln).

Source : Cerema, cartes de bruit stratégiques 2022 (4e échéance) des réseaux routiers et ferroviaires non
concédés, un zip de Shapefile par département sur data.gouv.fr (Licence Ouverte 2.0). Seules les cartes
de type A (zones exposées) servent ; celles de type C (dépassement des valeurs limites) sont écartées.

Non couverts : autoroutes concédées, Métropole du Grand Paris, avions et industries. La couche PEB de la
Géoplateforme (dgac_peb_arrete_wfs) ne donne que les arrêtés, pas les zones de bruit.

Chaque isophone est cumulée (« au moins 55 dB », « au moins 60 dB »…), simplifiée, puis redécoupée en bandes
qui ne se recouvrent pas : ni trou entre deux bandes, ni couleur doublée là où deux routes se croisent.

Dépendances : pip install geopandas pyogrio shapely mapbox-vector-tile
Sorties : public/data/bruit/{route,rail}-{jour,nuit}/{z}/{x}/{y}.pbf (gzip,
couche « bruit », propriété « n » = borne basse en dB), public/data/bruit.json"""
import collections
import concurrent.futures as cf
import datetime as dt
import gzip
import hashlib
import json
import math
import os
import re
import shutil
import sys
import tempfile
import time
import urllib.parse
import urllib.request
import zipfile

import geopandas as gpd
import mapbox_vector_tile
import pyogrio
import shapely

DATA = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "public", "data")
OUT = os.path.join(DATA, "bruit")
JEU = "cartes-de-bruit-strategiques-des-reseaux-routiers-et-ferroviaires-non-concedes-directive-europeenne-2002-49-ce"
API = f"https://www.data.gouv.fr/api/1/datasets/{JEU}/"
VERSION = 2  # à augmenter quand le traitement change : force une nouvelle collecte
NIVEAUX = {"jour": [55, 60, 65, 70, 75], "nuit": [50, 55, 60, 65, 70]}
COUCHES = ["route-jour", "route-nuit", "rail-jour", "rail-nuit"]
MIN_DEPS = 85
ZMIN, ZMAX = 5, 10
EXTENT = 4096
MARGE = 64 / EXTENT
MONDE = 2 * math.pi * 6378137.0


def lire(url, essais=4, timeout=180):
    for i in range(essais):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": "carte-pollutions/1.0"})
            with urllib.request.urlopen(req, timeout=timeout) as r:
                return r.read()
        except Exception as exc:  # noqa: BLE001
            if i == essais - 1:
                raise
            print(f"  nouvel essai ({exc}) : {url[:120]}", flush=True)
            time.sleep(5 * (i + 1))


def lots_metropole():
    """Métropole du Grand Paris : un lot par département, publié par la DRIEAT (Licence Ouverte 2.0). [(titre, url)]"""
    q = urllib.parse.urlencode({"q": "cartes de bruit stratégiques métropole Grand Paris DRIEAT", "page_size": 100})
    q2 = urllib.parse.urlencode({"q": "Lot de données relatives aux cartes de bruit stratégiques", "page_size": 100})
    lots = {}
    for r in (q, q2):
        for d in json.loads(lire(f"https://www.data.gouv.fr/api/1/datasets/?{r}"))["data"]:
            if not re.match(r"lot de donn.es relatives aux cartes de bruit strat.giques", d["title"], re.I):
                continue
            url = next((x["url"] for x in d["resources"] if "atomArchive" in x["url"] and "intranet" not in x["title"].lower()), None)
            if url:
                lots[d["title"]] = url
                print(f"{d['title']} | {d.get('license')} | {(d.get('organization') or {}).get('name')} | {d.get('last_modified', '')[:10]}", flush=True)
    return sorted(lots.items())


def inspecter():
    """Affiche le contenu des lots de la métropole, sans rien écrire."""
    for titre, url in lots_metropole():
        with tempfile.TemporaryDirectory() as tmp:
            z = os.path.join(tmp, "a.zip")
            with open(z, "wb") as f:
                f.write(lire(url))
            print(f"\n== {titre} : {os.path.getsize(z) / 1e6:.1f} Mo", flush=True)
            d = os.path.join(tmp, "d")
            os.makedirs(d)
            ouvrir_zip(z, d)
            for racine, _, fs in sorted(os.walk(d)):
                for nom in sorted(fs):
                    if not nom.lower().endswith((".shp", ".gpkg", ".tab", ".geojson")):
                        if not nom.lower().endswith((".dbf", ".shx", ".prj", ".cpg", ".qix", ".sbn", ".sbx")):
                            print("  autre :", nom)
                        continue
                    try:
                        g = pyogrio.read_dataframe(os.path.join(racine, nom))
                        col = next((c for c in g.columns if c.upper() == "LEGENDE"), None)
                        print(f"  {nom} → {couche_du_fichier(os.path.splitext(nom)[0])} : {len(g)} objets, {g.crs and g.crs.to_string()[:16]}, {list(g.columns)}")
                        print("     ", sorted(set(map(str, g[col])))[:12] if col else g.drop(columns="geometry").head(2).to_dict("records"), flush=True)
                    except Exception as exc:  # noqa: BLE001
                        print(f"  ✗ {nom} : {exc}")


def couche_du_fichier(nom):
    """« N_BRUIT_ZBR_INFRA_R_A_LD_S_076 » → route-jour. None si ce n'est pas une zone exposée (type A)."""
    m = re.search(r"_([RF])_(?:.*_)?([ABCD])_(LD|LDEN|LN)(?:_|$)", nom.upper())
    if not m or m[2] != "A":
        return None
    return ("route" if m[1] == "R" else "rail") + ("-nuit" if m[3] == "LN" else "-jour")


def niveau(texte, indice):
    """Borne basse de la bande, en dB : « Lden 55-60 », « 5559 », « >= 75 »… None si illisible."""
    m = re.search(r"(?<!\d)([5-7][05])(?=\D|$|\d\d(?!\d))", str(texte))
    v = int(m[1]) if m else None
    return v if v in NIVEAUX[indice] else None


def polygones(g):
    """Ne garde que les surfaces d'une géométrie."""
    if g is None or g.is_empty:
        return shapely.MultiPolygon()
    if g.geom_type in ("Polygon", "MultiPolygon"):
        return g
    return shapely.union_all([p for p in shapely.get_parts(g) if p.geom_type in ("Polygon", "MultiPolygon")])


def km2(g):
    """Surface réelle : le Web Mercator agrandit les surfaces de 1/cos² de la latitude."""
    if g.is_empty:
        return 0.0
    y = shapely.centroid(g).y
    lat = 2 * math.atan(math.exp(y / 6378137.0)) - math.pi / 2
    return g.area * math.cos(lat) ** 2 / 1e6


def ouvrir_zip(chemin, dossier):
    """Décompresse, y compris les zips dans le zip, sans suivre les chemins de l'archive."""
    with zipfile.ZipFile(chemin) as z:
        for i, info in enumerate(z.infolist()):
            if info.is_dir():
                continue
            base = os.path.basename(info.filename.replace("\\", "/"))
            sous = os.path.join(dossier, hashlib.md5(os.path.dirname(info.filename).encode()).hexdigest()[:8])
            os.makedirs(sous, exist_ok=True)
            cible = os.path.join(sous, base)
            with z.open(info) as src, open(cible, "wb") as dst:
                shutil.copyfileobj(src, dst)
            if base.lower().endswith(".zip"):
                ouvrir_zip(cible, os.path.join(dossier, f"z{i}"))


def departement(arg):
    """Un département : isophones cumulées par couche et par niveau, en Web Mercator."""
    titre, url = arg
    out, journal = {}, []
    with tempfile.TemporaryDirectory() as tmp:
        z = os.path.join(tmp, "a.zip")
        with open(z, "wb") as f:
            f.write(lire(url))
        d = os.path.join(tmp, "d")
        os.makedirs(d)
        ouvrir_zip(z, d)
        brut = collections.defaultdict(lambda: collections.defaultdict(list))
        for racine, _, fichiers in sorted(os.walk(d)):
            for nom in sorted(fichiers):
                if not nom.lower().endswith((".shp", ".gpkg")):
                    continue
                couche = couche_du_fichier(os.path.splitext(nom)[0])
                journal.append(f"{nom} → {couche or 'écarté'}")
                if not couche:
                    continue
                g = pyogrio.read_dataframe(os.path.join(racine, nom))
                if g.empty:
                    continue
                if g.crs is None:
                    raise ValueError(f"{nom} : projection absente")
                col = next((c for c in g.columns if c.upper() == "LEGENDE"), None)
                if col is None:
                    raise ValueError(f"{nom} : pas de colonne LEGENDE ({list(g.columns)})")
                indice = couche.split("-")[1]
                bornes = g[col].map(lambda t: niveau(t, indice))
                journal.append(f"    {len(g)} objets, {g.crs.to_string()[:20]}, LEGENDE {sorted(set(map(str, g[col])))[:12]}")
                if bornes.isna().any():
                    journal.append(f"    ! {int(bornes.isna().sum())} objets sans niveau lisible : {sorted(set(map(str, g[col][bornes.isna()])))[:8]}")
                geo = shapely.make_valid(g.geometry.to_crs(3857).values)
                for b, s in zip(bornes, geo):
                    if b == b and b is not None and s is not None:
                        brut[couche][int(b)].append(polygones(s))
        for couche, par in brut.items():
            cumul, plus = {}, shapely.MultiPolygon()
            for n in sorted(NIVEAUX[couche.split("-")[1]], reverse=True):
                plus = polygones(shapely.union_all(par.get(n, []) + [plus]))
                cumul[n] = plus
            out[couche] = cumul
    return titre, out, journal


def tuiles_de(z, b):
    t = MONDE / 2**z
    return (
        range(int((b[0] + MONDE / 2) // t), int((b[2] + MONDE / 2) // t) + 1),
        range(int((MONDE / 2 - b[3]) // t), int((MONDE / 2 - b[1]) // t) + 1),
    )


def generaliser(g, z):
    """Forme allégée pour un zoom. De loin, une bande de 200 m ferait moins d'un pixel : elle est élargie
    d'un demi-pixel pour que le tracé des axes reste lisible. À partir du zoom 9, la largeur est la vraie."""
    pixel = MONDE / 2**z / 512
    if z < 9:
        g = shapely.buffer(shapely.simplify(g, pixel / 4), pixel / 2, quad_segs=1)
    g = shapely.make_valid(shapely.simplify(g, pixel / 8 if z == ZMAX else pixel / 3))
    parts = shapely.get_parts(polygones(g))
    return shapely.multipolygons(parts[shapely.area(parts) > pixel * pixel]) if len(parts) else shapely.MultiPolygon()


def morceler(p):
    """Coupe en deux un polygone très troué : MapLibre ignore les trous au-delà de 500 et remplirait la forme."""
    if len(p.interiors) <= 400:
        return [p]
    x0, y0, x1, y1 = p.bounds
    if x1 - x0 > y1 - y0:
        m = (x0 + x1) // 2
        moities = [(x0, y0, m, y1), (m, y0, x1, y1)]
    else:
        m = (y0 + y1) // 2
        moities = [(x0, y0, x1, m), (x0, m, x1, y1)]
    return [r for b in moities for q in shapely.get_parts(polygones(shapely.intersection(p, shapely.box(*b)))) for r in morceler(q)]


def au_pixel(g, x0, y0, t, grille):
    """Géométrie en unités entières de la tuile. set_precision garde des anneaux valides : un simple arrondi
    des sommets croisait un quart des contours, et la carte dessinait des aplats qui n'existent pas."""
    g = shapely.transform(g, lambda c: (c - [x0, y0]) * grille / t)
    g = polygones(shapely.set_precision(g, 1))
    parts = [r for p in shapely.get_parts(g) for r in morceler(p)]
    # les coupes peuvent tomber entre deux unités : second passage, sans effet sur les autres formes
    parts = [r for p in parts for r in shapely.get_parts(polygones(shapely.set_precision(p, 1))) if not r.is_empty]
    return shapely.multipolygons(parts) if parts else shapely.MultiPolygon()


def ecrire_tuile(dossier, z, x, y, objets):
    t = MONDE / 2**z
    x0, y1 = -MONDE / 2 + x * t, MONDE / 2 - y * t
    grille = EXTENT if z >= 9 else 2048
    entiers = [{**o, "geometry": au_pixel(o["geometry"], x0, y1 - t, t, grille)} for o in objets]
    data = mapbox_vector_tile.encode([{"name": "bruit", "features": [o for o in entiers if not o["geometry"].is_empty]}], default_options={"extents": grille})
    data = gzip.compress(data, compresslevel=9, mtime=0)
    os.makedirs(os.path.join(dossier, str(z), str(x)), exist_ok=True)
    with open(os.path.join(dossier, str(z), str(x), f"{y}.pbf"), "wb") as f:
        f.write(data)
    return len(data)


def invalides(fichiers):
    """Part des polygones qui se croisent dans les tuiles écrites, relues comme le ferait la carte."""
    n = faux = 0
    for f in fichiers:
        with open(f, "rb") as h:
            d = mapbox_vector_tile.decode(gzip.decompress(h.read()))
        for o in d.get("bruit", {}).get("features", []):
            v = shapely.is_valid(shapely.get_parts(shapely.from_geojson(json.dumps(o["geometry"]))))
            n += len(v)
            faux += int((~v).sum())
    return n, faux


def tuiler(arg):
    """Une couche à un zoom. formes : {clé: [géométries]} de la bande la plus forte à la plus faible."""
    nom, z, formes = arg
    dossier = os.path.join(OUT, nom)
    par_tuile = collections.defaultdict(lambda: collections.defaultdict(list))
    for cle, geoms in formes:
        for g in geoms:
            # polygone par polygone : l'emprise d'un département couvre bien plus de tuiles que ses routes
            for p in shapely.get_parts(generaliser(g, z)):
                xs, ys = tuiles_de(z, p.bounds)
                for x in xs:
                    for y in ys:
                        par_tuile[(x, y)][cle].append(p)
    t = MONDE / 2**z
    n = octets = 0
    for (x, y), par in sorted(par_tuile.items()):
        x0, y1 = -MONDE / 2 + x * t, MONDE / 2 - y * t
        m = t * MARGE
        cadre = (x0 - m, y1 - t - m, x0 + t + m, y1 + m)
        objets, deja = [], shapely.MultiPolygon()
        for cle, _ in formes:
            morceaux = [polygones(shapely.make_valid(shapely.clip_by_rect(p, *cadre))) for p in par.get(cle, [])]
            morceaux = [p for p in morceaux if not p.is_empty]
            if not morceaux:
                continue
            tout = polygones(shapely.union_all(morceaux))
            bande = polygones(shapely.difference(tout, deja))
            deja = polygones(shapely.union_all([deja, tout]))
            if not bande.is_empty:
                objets.append({"geometry": bande, "properties": {"n": cle}})
        if objets:
            octets += ecrire_tuile(dossier, z, x, y, objets)
            n += 1
    # Tuiles vides sous chaque tuile pleine : sans elles, la carte garderait à l'écran la tuile du zoom
    # précédent, aux bandes élargies, là où il n'y a rien à dessiner.
    return nom, z, n, octets, sorted(par_tuile)


def main():
    jeu = json.loads(lire(API))
    res = sorted({(r["title"], r["url"]) for r in jeu["resources"] if ".zip" in (r["url"] + r["title"]).lower()})
    empreinte = hashlib.sha256(json.dumps([VERSION, res]).encode()).hexdigest()[:16]
    aujourdhui = dt.date.today().isoformat()
    chemin = os.path.join(DATA, "bruit.json")
    if os.path.exists(chemin) and "--force" not in sys.argv:
        ancien = json.load(open(chemin, encoding="utf-8"))
        if ancien.get("empreinte") == empreinte:
            print("Fichiers inchangés à la source : tuiles gardées, date de vérification mise à jour.")
            ancien["updated"] = aujourdhui
            json.dump(ancien, open(chemin, "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
            return
    print(f"{len(res)} fichiers ; licence {jeu.get('license')}", flush=True)

    formes = {c: collections.defaultdict(list) for c in COUCHES}
    deps = {c: [] for c in COUCHES}
    surfaces = {c: collections.Counter() for c in COUCHES}
    echecs = []
    with cf.ProcessPoolExecutor() as pool:
        taches = {pool.submit(departement, r): r[0] for r in res}
        for i, t in enumerate(cf.as_completed(taches)):
            titre = taches[t]
            try:
                _, out, journal = t.result()
            except Exception as exc:  # noqa: BLE001
                echecs.append(titre)
                print(f"✗ {titre} : {exc}", flush=True)
                continue
            if i < 3 or not out or any("!" in j for j in journal):
                print(f"{titre}\n  " + "\n  ".join(journal[:40]), flush=True)
            m = re.search(r"(?<![0-9])0?(2[AB]|\d{2,3})(?![0-9])", re.sub(r"CBS\s*2022", "", titre, flags=re.I))
            for couche, cumul in out.items():
                if m:
                    deps[couche].append(m[1])
                for n, g in cumul.items():
                    if not g.is_empty:
                        formes[couche][n].append(g)
                        surfaces[couche][n] += km2(g)
    print("Départements :", {c: len(v) for c, v in deps.items()}, "échecs :", echecs, flush=True)
    if echecs or len(deps["route-jour"]) < MIN_DEPS or len(deps["route-nuit"]) < MIN_DEPS:
        sys.exit("Collecte incomplète : rien n'est publié.")

    shutil.rmtree(OUT, ignore_errors=True)
    travaux = []
    for z in range(ZMAX, ZMIN - 1, -1):
        for c in COUCHES:
            travaux.append((c, z, [(n, formes[c][n]) for n in sorted(formes[c], reverse=True)]))
    total, enfants = 0, []
    with cf.ProcessPoolExecutor() as pool:
        for nom, z, n, octets, pleines in pool.map(tuiler, travaux):
            total += octets
            if z < ZMAX:
                enfants += [(nom, z + 1, 2 * x + i, 2 * y + j) for x, y in pleines for i in (0, 1) for j in (0, 1)]
            print(f"{nom} z{z} : {n} tuiles, {octets / 1e6:.2f} Mo", flush=True)
    vides = 0
    for nom, z, x, y in enfants:
        if not os.path.exists(os.path.join(OUT, nom, str(z), str(x), f"{y}.pbf")):
            ecrire_tuile(os.path.join(OUT, nom), z, x, y, [])
            vides += 1
    print(f"{vides} tuiles vides")
    # contrôle d'un tirage régulier des tuiles avant de publier
    tout = sorted(os.path.join(r, f) for r, _, fs in os.walk(OUT) for f in fs)
    n, faux = invalides(tout[::7])
    print(f"Relecture : {n} polygones, {faux} invalides")
    if not n or faux / n > 0.001:
        sys.exit("Tuiles aux contours croisés : rien n'est publié.")
    print(f"Total {total / 1e6:.1f} Mo")

    json.dump(
        {
            "source": "Cerema, cartes de bruit stratégiques 2022",
            "updated": aujourdhui,
            "empreinte": empreinte,
            "zmin": ZMIN,
            "zmax": ZMAX,
            "departements": {c: sorted(set(v)) for c, v in deps.items()},
            # surface exposée à AU MOINS ce niveau, en km²
            "km2": {c: {str(n): round(surfaces[c][n], 1) for n in sorted(surfaces[c])} for c in COUCHES},
        },
        open(chemin, "w", encoding="utf-8"),
        ensure_ascii=False,
        separators=(",", ":"),
    )


if __name__ == "__main__":
    inspecter() if "--inspecter" in sys.argv else main()
