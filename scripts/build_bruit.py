#!/usr/bin/env python3
"""Cartes de bruit des routes et des voies ferrées, jour (Lden) et nuit (Ln).

Sources, sur data.gouv.fr (Licence Ouverte 2.0), 4e échéance, 2022 :
- Cerema, réseaux routiers et ferroviaires non concédés : un zip de Shapefile par département ;
- DRIEAT Île-de-France, Métropole du Grand Paris : un lot par département (routes, SNCF, RATP, une partie de l'A4).
Seules les cartes de type A (zones exposées) servent ; celles de type C (dépassement des valeurs limites) sont écartées.

Non couverts : presque toutes les autoroutes concédées, les avions et les industries. La couche PEB de la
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

import numpy as np
import geopandas as gpd
import mapbox_vector_tile
import pyogrio
import shapely

DATA = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "public", "data")
OUT = os.path.join(DATA, "bruit")
JEU = "cartes-de-bruit-strategiques-des-reseaux-routiers-et-ferroviaires-non-concedes-directive-europeenne-2002-49-ce"
API = f"https://www.data.gouv.fr/api/1/datasets/{JEU}/"
VERSION = 3  # à augmenter quand le traitement change : force une nouvelle collecte
NIVEAUX = {"jour": [55, 60, 65, 70, 75], "nuit": [50, 55, 60, 65, 70]}
COUCHES = ["route-jour", "route-nuit", "rail-jour", "rail-nuit"]
MIN_DEPS = 95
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


def couche_du_fichier(nom):
    """« N_BRUIT_ZBR_INFRA_R_A_LD_S_076 » → route-jour. None si ce n'est pas une zone exposée (type A)."""
    m = re.search(r"_([RF])_(?:.*_)?([ABCD])_(LD|LDEN|LN)(?:_|$)", nom.upper())
    if not m or m[2] != "A":
        return None
    return ("route" if m[1] == "R" else "rail") + ("-nuit" if m[3] == "LN" else "-jour")


# Codes du standard CNIG, employés à la place des décibels par un gestionnaire d'autoroute (Sanef)
CODES_CNIG = {"01": 50, "02": 55, "03": 60, "04": 65, "05": 70, "06": 70, "07": 75}


def niveau(texte, indice):
    """Borne basse de la bande, en dB : « 55 », « Lden 55-60 », « 5559 », « >= 75 », code « 02 »… None si illisible."""
    t = str(texte).strip()
    m = re.search(r"(?<!\d)([5-7][05])(?=\D|$|\d\d(?!\d))", t)
    v = CODES_CNIG.get(t) or (int(m[1]) if m else None)
    return v if v in NIVEAUX[indice] else None


def code_departement(nom):
    """« N_BRUIT_ZBR_INFRA_R_A_LD_S_076 » → « 76 »."""
    m = re.search(r"_S_0?(2[AB]|\d{2,3})$", nom.upper())
    return m and m[1]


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
    """Un département : isophones cumulées par couche et par niveau, en Web Mercator, déjà allégées pour
    chaque zoom. Les formes d'origine ne sortent pas d'ici : celles du Grand Paris saturaient la mémoire."""
    titre, url = arg
    out, aires, journal, deps = {}, {}, [], {}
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
                # seule la colonne du niveau est lue : certaines dates, invalides, bloquent la lecture du reste
                chemin = os.path.join(racine, nom)
                champs = list(pyogrio.read_info(chemin)["fields"])
                col = next((c for cherche in ("LEGENDE", "DB_LO") for c in champs if c.upper() == cherche), None)
                if col is None:
                    raise ValueError(f"{nom} : pas de colonne de niveau ({champs})")
                g = pyogrio.read_dataframe(chemin, columns=[col])
                if g.empty:
                    continue
                if g.crs is None:
                    raise ValueError(f"{nom} : projection absente")
                indice = couche.split("-")[1]
                bornes = g[col].map(lambda t: niveau(t, indice))
                journal.append(f"    {len(g)} objets, {g.crs.to_string()[:20]}, {col} {sorted(set(map(str, g[col])))[:12]}")
                if bornes.isna().any():
                    journal.append(f"    ! {int(bornes.isna().sum())} objets sans niveau lisible : {sorted(set(map(str, g[col][bornes.isna()])))[:8]}")
                deps.setdefault(couche, set()).add(code_departement(os.path.splitext(nom)[0]))
                geo = shapely.make_valid(g.geometry.to_crs(3857).values)
                for b, s in zip(bornes, geo):
                    if b == b and b is not None and s is not None:
                        brut[couche][int(b)].append(polygones(s))
        for couche, par in brut.items():
            cumul, plus = {}, shapely.MultiPolygon()
            aires[couche] = {}
            debut = time.time()
            for n in sorted(NIVEAUX[couche.split("-")[1]], reverse=True):
                plus = polygones(shapely.union_all(par.get(n, []) + [plus]))
                if not plus.is_empty:
                    cumul[n] = {z: generaliser(plus, z) for z in range(ZMIN, ZMAX + 1)}
                    aires[couche][n] = km2(plus)
            out[couche] = cumul
            if time.time() - debut > 60:
                print(f"  {titre[-40:]} {couche} : {time.time() - debut:.0f} s", flush=True)
    return titre, out, aires, journal, deps


def tuiles_de(z, b):
    t = MONDE / 2**z
    return (
        range(int((b[0] + MONDE / 2) // t), int((b[2] + MONDE / 2) // t) + 1),
        range(int((MONDE / 2 - b[3]) // t), int((MONDE / 2 - b[1]) // t) + 1),
    )


def decouper(g, marge, cadre=None):
    """Morceaux de 20 000 sommets au plus, qui se chevauchent de `marge`. Simplifier et réparer prend un temps
    quadratique en nombre de trous : Paris d'un seul tenant dépassait le temps et la mémoire du serveur.
    Le chevauchement évite un filet entre deux morceaux ; il disparaît quand la tuile les réunit."""
    if shapely.get_num_coordinates(g) <= 20000:
        return [g]
    x0, y0, x1, y1 = cadre or g.bounds
    if max(x1 - x0, y1 - y0) < 8 * marge:
        return [g]
    if x1 - x0 > y1 - y0:
        m = (x0 + x1) / 2
        moities = [(x0, y0, m, y1), (m, y0, x1, y1)]
    else:
        m = (y0 + y1) / 2
        moities = [(x0, y0, x1, m), (x0, m, x1, y1)]
    out = []
    for c in moities:
        q = polygones(shapely.make_valid(shapely.clip_by_rect(g, c[0] - marge, c[1] - marge, c[2] + marge, c[3] + marge)))
        if not q.is_empty:
            out += decouper(q, marge, c)
    return out


def alleger(g, tolerance, trou=0):
    """Simplifie contour par contour et bouche les trous de moins de `trou` m² (Web Mercator). Le résultat peut se croiser par endroits : le réparer ou l'élargir ensuite."""
    anneaux, de = shapely.get_rings(shapely.get_parts(polygones(g)), return_index=True)
    if not len(anneaux):
        return shapely.MultiPolygon()
    dehors = np.r_[True, de[1:] != de[:-1]]
    garde = dehors | (shapely.area(shapely.polygons(anneaux)) >= trou)
    anneaux, debuts = shapely.simplify(anneaux[garde], tolerance), np.flatnonzero(dehors[garde])
    return shapely.multipolygons([shapely.Polygon(r[0], r[1:]) for r in np.split(anneaux, debuts[1:])])


def elargir(g, rayon):
    """Élargit par petits pas. En une fois, les milliers d'îlots d'une grande ville se recouvrent tous et le
    calcul demande des dizaines de Go ; pas à pas, ils fusionnent au fur et à mesure."""
    fait, pas = 0, rayon / 32
    while fait < rayon:
        pas = min(pas, rayon - fait)
        # un trou de moins de π·r² se referme forcément quand on élargit de r
        g = shapely.buffer(alleger(g, pas / 8, math.pi * (rayon - fait) ** 2), pas, quad_segs=2)
        fait += pas
        pas *= 2
    return g


def generaliser(g, z):
    """Forme allégée pour un zoom, en morceaux à réunir. De loin, une bande de 200 m ferait moins d'un pixel :
    elle est élargie d'un demi-pixel pour que le tracé des axes reste lisible. À partir du zoom 9, la largeur
    est la vraie."""
    pixel = MONDE / 2**z / 512
    parts = []
    for m in decouper(g, 2 * pixel):
        if z < 9:
            m = elargir(m, pixel / 2)
        m = shapely.make_valid(alleger(m, pixel / 8 if z == ZMAX else pixel / 3))
        parts += list(shapely.get_parts(polygones(m)))
    parts = np.array(parts, dtype=object)
    return list(parts[shapely.area(parts) > pixel * pixel]) if len(parts) else []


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
    """Une couche à un zoom. formes : [(clé, [géométries allégées])] de la bande la plus forte à la plus faible."""
    nom, z, formes = arg
    dossier = os.path.join(OUT, nom)
    par_tuile = collections.defaultdict(lambda: collections.defaultdict(list))
    for cle, geoms in formes:
        for g in geoms:
            # polygone par polygone : l'emprise d'un département couvre bien plus de tuiles que ses routes
            for p in g:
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
    res += lots_metropole()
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

    formes = {c: collections.defaultdict(lambda: collections.defaultdict(list)) for c in COUCHES}
    deps = {c: [] for c in COUCHES}
    surfaces = {c: collections.Counter() for c in COUCHES}
    echecs = []
    with cf.ProcessPoolExecutor() as pool:
        taches = {pool.submit(departement, r): r[0] for r in res}
        for i, t in enumerate(cf.as_completed(taches)):
            titre = taches[t]
            try:
                _, out, aires, journal, codes = t.result()
            except Exception as exc:  # noqa: BLE001
                echecs.append(titre)
                print(f"✗ {titre} : {exc}", flush=True)
                continue
            if i < 3 or not out or "Lot" in titre or any("!" in j for j in journal):
                print(f"{titre}\n  " + "\n  ".join(journal[:40]), flush=True)
            for couche, cumul in out.items():
                deps[couche] += [c for c in codes[couche] if c]
                for n, zooms in cumul.items():
                    surfaces[couche][n] += aires[couche][n]
                    for z, g in zooms.items():
                        formes[couche][n][z].append(g)
    print("Départements :", {c: len(v) for c, v in deps.items()}, "échecs :", echecs, flush=True)
    if echecs or any(len(set(deps[c])) < MIN_DEPS or not {"75", "92", "93", "94"} <= set(deps[c]) for c in ("route-jour", "route-nuit")):
        sys.exit("Collecte incomplète : rien n'est publié.")

    shutil.rmtree(OUT, ignore_errors=True)
    travaux = []
    for z in range(ZMAX, ZMIN - 1, -1):
        for c in COUCHES:
            travaux.append((c, z, [(n, formes[c][n][z]) for n in sorted(formes[c], reverse=True)]))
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
            "source": "Cerema et DRIEAT Île-de-France, cartes de bruit stratégiques 2022",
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
    main()
