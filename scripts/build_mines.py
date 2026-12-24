#!/usr/bin/env python3
"""Construit public/data/mines.json : ce que les anciennes mines de métropole ont laissé.

Trois sources, qui ne disent pas la même chose :
  - titres : les titres miniers expirés du cadastre minier (Camino, https://camino.beta.gouv.fr), contours et
    minerais. Un titre donnait le droit d'exploiter : il ne prouve ni que l'on a creusé, ni que le sol est pollué.
  - secteurs : les 45 secteurs de déchets miniers de l'inventaire de l'État (directive 2006/21/CE, article 20),
    classés de C- à E selon le risque possible pour la santé et l'environnement. Publié en PDF, sans
    coordonnées : recopié dans scripts/mines/secteurs.csv, placé sur le titre ou la commune du même nom, donc
    à quelques kilomètres près. Le classement repose sur des dossiers et des visites, pas sur des mesures.
  - uranium : les sites de la base MIMAUSA de l'ASNR (scripts/mines/uranium.json), relevés à la main : le site
    officiel n'offre pas de fichier à télécharger.

Lancé par .github/workflows/data-mines.yml (pip install shapely pyproj). MINES_CAMINO : fichier local de Camino.
"""
import csv
import json
import os
import re
import sys
import time
import unicodedata
import urllib.parse
import urllib.request
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from datetime import date
from pathlib import Path

ICI = Path(__file__).resolve().parent
OUT = ICI.parent / "public" / "data" / "mines.json"
CAMINO = "https://api.camino.beta.gouv.fr/titres?format=geojson"
UA = {"User-Agent": "pollutions-plus-data-build"}

HORS = {"Guyane", "Guadeloupe", "Martinique", "La Réunion", "Mayotte", "Nouvelle-Calédonie", "Saint-Pierre-et-Miquelon"}
TYPES = ("concession", "permis d'exploitation", "autorisation d'exploitation")
DOMAINES = ("minéraux et métaux", "combustibles fossiles", "éléments radioactifs")
# même ordre que MINERAIS dans src/lib/territoire.ts
FAMILLES = ["charbon", "fer", "plomb", "cuivre", "metaux", "fluorine", "sel", "bauxite", "uranium"]
DEPS = dict(
    x.split(":")
    for x in "67:Bas-Rhin 68:Haut-Rhin 03:Allier 63:Puy-de-Dôme 43:Haute-Loire 61:Orne 71:Saône-et-Loire 29:Finistère 35:Ille-et-Vilaine 30:Gard 11:Aude 48:Lozère 87:Haute-Vienne 09:Ariège 81:Tarn 12:Aveyron 65:Hautes-Pyrénées 46:Lot 49:Maine-et-Loire 44:Loire-Atlantique 83:Var 07:Ardèche 69:Rhône".split()
)
CLASSES = ("E", "D", "C+", "C-")
PRECISION = 1e4  # contours en dix-millièmes de degré, une dizaine de mètres
TOLERANCE = 25  # m


def famille(substances, domaine):
    """Minerai principal d'un titre, ou None pour le pétrole et le gaz."""
    s = [x for x in substances if x not in ("substances connexes", "métaux connexes", "métaux précieux")]
    if domaine == "éléments radioactifs" or "uranium" in s[:1]:
        return "uranium"
    if domaine == "combustibles fossiles":
        return "charbon"
    utiles = [x for x in s if x not in ("argent", "or")] or s
    if s and s[0] == "or":
        return "metaux"
    x = utiles[0] if utiles else ""
    if x in ("plomb", "zinc", "argent") or (x == "cuivre" and {"plomb", "zinc"} & set(utiles)):
        return "plomb"
    if x in ("houille", "lignite", "anthracite", "bitume", "schistes bitumineux", "graphite", "tourbe"):
        return "charbon"
    if x in ("fluorine", "barytine"):
        return "fluorine"
    if x in ("cuivre", "fer", "bauxite"):
        return x
    if x.startswith("sel"):
        return "sel"
    return None if "hydrocarbure" in x or "gaz" in x else "metaux"


def plat(s):
    return re.sub("[^a-z0-9]+", "-", unicodedata.normalize("NFD", s.lower()).encode("ascii", "ignore").decode()).strip("-")


def lire(url, essais=5):
    for i in range(essais):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=180) as r:
                return json.load(r)
        except OSError:
            if i == essais - 1:
                raise
            time.sleep(5 * 2**i)


def annee(jma):
    """« 22-05-2018 » → 2018"""
    m = re.search(r"(\d{4})$", jma or "")
    return int(m[1]) if m else None


def retenus(features):
    """Titres expirés de métropole : [(propriétés, géométrie, famille)]."""
    out = []
    for f in features:
        p = f["properties"]
        if p["statut"] != "échu" or p["type"] not in TYPES or p["domaine"] not in DOMAINES or not f["geometry"] or set(p["departements"]) & HORS:
            continue
        k = famille(p["substances"], p["domaine"])
        if k:
            out.append((p, f["geometry"], k))
    return out


def anneaux(g):
    """Géométrie en degrés → polygones d'anneaux en entiers, chaque sommet en écart au précédent."""
    polys = []
    for p in getattr(g, "geoms", [g]):
        if p.geom_type != "Polygon" or p.is_empty:
            continue
        poly = []
        for r in [p.exterior, *p.interiors]:
            pts = []
            for x, y in list(r.coords)[:-1]:
                q = (round(x * PRECISION), round(y * PRECISION))
                if not pts or q != pts[-1]:
                    pts.append(q)
            if len(pts) >= 3:
                poly.append([v for a, b in zip([(0, 0), *pts], pts) for v in (b[0] - a[0], b[1] - a[1])])
            elif r is p.exterior:
                break
        if poly:
            polys.append(poly)
    return polys


def main():
    from pyproj import Transformer
    from shapely.geometry import shape
    from shapely.ops import transform, unary_union

    vers = Transformer.from_crs(4326, 2154, always_xy=True).transform
    retour = Transformer.from_crs(2154, 4326, always_xy=True).transform
    metres = lambda g: transform(lambda x, y, z=None: vers(x, y), shape(g)).buffer(0)

    local = os.environ.get("MINES_CAMINO")
    camino = json.loads(Path(local).read_text()) if local else lire(CAMINO)
    tous = camino["features"]
    dep = [metres(f["geometry"]) for f in json.loads((OUT.parent / "geo/departements.geojson").read_text())["features"] if 40 < shape(f["geometry"]).centroid.y < 52]
    pays = unary_union([d.buffer(250) for d in dep])

    substances, titres, geos, ecartes = [], [], [], Counter()
    for p, g, k in retenus(tous):
        g = metres(g)
        if g.is_empty or not g.intersects(pays):
            ecartes["vide" if g.is_empty else "hors du pays"] += 1
            continue
        contour = anneaux(transform(retour, g.simplify(TOLERANCE)))
        if not contour:
            ecartes["contour trop petit"] += 1
            continue
        for s in p["substances"]:
            if s not in substances:
                substances.append(s)
        geos.append(g)
        titres.append([p["id"], p["nom"], FAMILLES.index(k), [substances.index(s) for s in p["substances"]], annee(p["date_debut"]), annee(p["date_fin"]), round(g.area / 1e6, 2), p["communes"], p["departements"], TYPES.index(p["type"]), contour])
    km2 = unary_union(geos).intersection(pays).area / 1e6
    # du plus grand au plus petit : un petit titre se dessine par-dessus celui qui l'entoure
    titres.sort(key=lambda t: (-t[6], t[0]))

    def commune(nom, d):
        r = lire("https://geo.api.gouv.fr/communes?" + urllib.parse.urlencode({"nom": nom, "codeDepartement": d, "fields": "nom,code,centre", "limit": 1}))
        return (r[0]["nom"], r[0]["code"], *r[0]["centre"]["coordinates"]) if r else None

    def secteur(s):
        genre, _, nom = s["repere"].partition(":")
        if genre == "titre":
            m = [f for f in tous if f["geometry"] and DEPS[s["dep"]] in f["properties"]["departements"] and f["properties"]["domaine"] != "géothermie" and plat(f["properties"]["nom"]).startswith(plat(nom))]
            m.sort(key=lambda f: (famille(f["properties"]["substances"], f["properties"]["domaine"]) != s["famille"], plat(f["properties"]["nom"]) != plat(nom)))
            if not m:
                raise RuntimeError(f"titre introuvable pour le secteur {s['nom']} : {nom}")
            q = metres(m[0]["geometry"]).representative_point()
            lon, lat = retour(q.x, q.y)
            r = lire(f"https://geo.api.gouv.fr/communes?lat={lat:.5f}&lon={lon:.5f}&fields=nom,code")
            nom_c, insee = (r[0]["nom"], r[0]["code"]) if r else (m[0]["properties"]["communes"][0], "")
        else:
            c = commune(nom, s["dep"])
            if not c:
                raise RuntimeError(f"commune introuvable pour le secteur {s['nom']} : {nom}")
            nom_c, insee, lon, lat = c
        return [plat(s["nom"]), s["nom"], round(lon, 4), round(lat, 4), nom_c, insee, s["dep"], s["substances"], FAMILLES.index(s["famille"]), s["classe"], s["stabilite"], int(s["etude"]), s["etat"], genre]

    with (ICI / "mines/secteurs.csv").open(encoding="utf-8") as f:
        lignes = list(csv.DictReader(f, delimiter=";"))
    with ThreadPoolExecutor(6) as ex:
        secteurs = list(ex.map(secteur, lignes))
    uranium = json.loads((ICI / "mines/uranium.json").read_text())

    out = {
        "source": "Camino, cadastre minier (titres) ; ministère chargé de l'écologie (déchets miniers, état 2024) ; ASNR, MIMAUSA (uranium)",
        "updated": date.today().isoformat(),
        "km2": round(km2),
        "part": round(km2 * 1e6 / unary_union(dep).area * 100, 1),
        "substances": substances,
        "titres": {"columns": ["id", "nom", "famille", "substances", "debut", "fin", "km2", "communes", "departements", "type", "contour"], "rows": titres},
        "secteurs": {"etat": 2024, "columns": ["cle", "nom", "lon", "lat", "commune", "insee", "dep", "substances", "famille", "classe", "stabilite", "etude", "etat", "lieu"], "rows": secteurs},
        "uranium": {"releve": uranium["releve"], "types": uranium["types"], "columns": uranium["columns"], "rows": uranium["rows"]},
    }
    OUT.write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")))
    print(len(titres), "titres", dict(Counter(FAMILLES[t[2]] for t in titres)), "écartés", dict(ecartes))
    print(len(secteurs), "secteurs", dict(Counter(s[9] for s in secteurs)), "|", len(uranium["rows"]), "sites d'uranium |", round(km2), "km² |", round(OUT.stat().st_size / 1e6, 2), "Mo")


if __name__ == "__main__":
    sys.exit(main())
