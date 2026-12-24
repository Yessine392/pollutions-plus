#!/usr/bin/env python3
"""Construit public/data/plages.json : les déchets comptés sur les plages françaises.

Source : EMODnet Chemistry, jeux « Beach litter aggregated datasets » (Atlantique, mer du Nord et Manche,
Méditerranée), CC BY 4.0. Ils rassemblent les relevés de la surveillance officielle (directive-cadre
« stratégie pour le milieu marin »), faits en France par le Cedre et ses partenaires : à chaque passage, tout
ce qui dépasse 2,5 cm est ramassé et compté sur les mêmes 100 m de plage, en principe quatre fois par an.

Ne sont gardés que :
  - les relevés de cette surveillance (SurveyType = MSFD_monitoring) : les ramassages citoyens couvrent de
    1 à 2 000 m et ne se comparent pas ;
  - les trois dernières années publiées, jamais avant 2023 : la liste des objets a changé cette année-là, et
    les petits fragments (moins de 2,5 cm) étaient comptés avant.
Paraffine, galettes de pétrole et autres substances (J216 à J218) ne sont pas des déchets solides : écartées.

Aucune plage d'outre-mer dans ces jeux. Bibliothèque standard uniquement (lecture directe du .xlsx).
Lancé chaque mois par .github/workflows/data-plages.yml ; une nouvelle édition paraît chaque année.
"""
import html
import io
import json
import math
import re
import sys
import time
import urllib.error
import urllib.request
import zipfile
from collections import defaultdict
from datetime import date, timedelta
from pathlib import Path
from statistics import median

OUT = Path(__file__).resolve().parent.parent / "public" / "data" / "plages.json"
DEPOT = "https://nodc.ogs.it/repository/aggregated-datasets/litter/EMODnet_beachLitter_{mer}_{an}_unrestricted.zip"
MERS = ("NorthSea", "Atlantic", "Mediterranean")
SOURCE = "EMODnet Chemistry, déchets sur les plages (relevés du Cedre et de ses partenaires), CC BY 4.0"
URL = "https://emodnet.ec.europa.eu/geonetwork/srv/api/records/15ae0162-f5bd-402a-96a4-fcdf92682817"
UA = {"User-Agent": "pollutions-plus-data-build"}
ANNEES, PREMIERE = 3, 2023
SEUIL = 20  # déchets pour 100 m : valeur seuil européenne d'un littoral en bon état (médiane)

# Codes de la liste européenne commune (J1 à J261), regroupés en familles reconnaissables
CATEGORIES = {
    "peche": "42 43 44 45 46 47 49 53 54 57 58 59 60 61 62 92 163 164 182 184 207 232 233 234 235 242",
    "fragment": "79 80",
    "mousse": "82 83 223 239 240 256 257",
    "emballage": "1 3 4 5 25 30 31 36 67 101 224 225 226 227 228 229 230 231 238",
    "bouchon": "21 22 23 24",
    "bouteille": "7 8 9 11 12 13 14 15 16 17",
    "megot": "27",
    "coton": "95",
    "verre": "200 201 202 203 204 205 208 210 219",
    "autre": "",
}
FAMILLE = {f"J{c}": k for k, v in CATEGORIES.items() for c in v.split()}
ECARTES = {"J216", "J217", "J218"}


def get(url, timeout=300, essais=4):
    for k in range(essais):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=timeout) as r:
                return r.read()
        except urllib.error.HTTPError as e:
            if e.code == 404 or k == essais - 1:
                raise
        except OSError:
            if k == essais - 1:
                raise
        time.sleep(5 * (k + 1))


def feuille(classeur, nom):
    """Lignes d'une feuille .xlsx → dict {colonne: texte}, sans charger les 140 Mo de XML en mémoire."""
    lire = lambda f: classeur.read(f).decode("utf-8")  # noqa: E731
    rid = re.search(rf'<sheet [^>]*name="{nom}"[^>]*r:id="(\w+)"', lire("xl/workbook.xml"))
    if not rid:
        raise RuntimeError(f"feuille « {nom} » introuvable")
    lien = next(r for r in re.findall(r"<Relationship [^>]+>", lire("xl/_rels/workbook.xml.rels")) if f'Id="{rid[1]}"' in r)
    cible = re.search(r'Target="/?(?:xl/)?([^"]+)"', lien)[1]
    textes = [html.unescape("".join(re.findall(r"<t[^>]*>([^<]*)</t>", s))) for s in re.findall(r"<si>(.*?)</si>", lire("xl/sharedStrings.xml"), re.S)]
    cellule = re.compile(r'<c r="([A-Z]+)\d+"([^>]*)>(?:<f[^>]*>[^<]*</f>|<f[^>]*/>)?(?:<v>([^<]*)</v>|<is>(?:<r>)?<t[^>]*>([^<]*)</t>)')
    entete = None
    with classeur.open(f"xl/{cible}") as f:
        reste = ""
        for bloc in iter(lambda: f.read(1 << 22), b""):
            # coupure possible au milieu d'un caractère accentué : les textes sont dans sharedStrings, ici tout est ASCII
            lignes = (reste + bloc.decode("utf-8", "replace")).split("</row>")
            reste = lignes.pop()
            for brut in lignes:
                r = {c: (textes[int(v)] if 't="s"' in a else html.unescape(v or t)) for c, a, v, t in cellule.findall(brut)}
                if entete is None:
                    entete = r
                else:
                    yield {entete[c]: v for c, v in r.items() if c in entete}


def jour(s):
    """Date Excel (nombre de jours depuis 1900) ou date déjà écrite."""
    try:
        return date(1899, 12, 30) + timedelta(days=int(float(s)))
    except ValueError:
        return date.fromisoformat(s[:10])


def nombre(s):
    try:
        return float(s)
    except (TypeError, ValueError):
        return None


def releves(classeur):
    """Relevés français de la surveillance officielle : {numéro: relevé}, avec le détail des objets."""
    noms = {b["BeachCode"]: b.get("BeachName", b["BeachCode"]).strip() for b in feuille(classeur, "Beaches") if b.get("Country") == "FR"}
    out = {}
    for s in feuille(classeur, "Surveys"):
        if s.get("BeachCode") not in noms or s.get("SurveyType") != "MSFD_monitoring":
            continue
        d, long = jour(s["SurveyDate"]), nombre(s.get("SurveyLength")) or 100
        lat, lon = nombre(s.get("SurveyStartLatitude")), nombre(s.get("SurveyStartLongitude"))
        if d.year >= PREMIERE and lat and lon and long > 0:
            out[s["SurveyCode"]] = {"plage": s["BeachCode"], "nom": noms[s["BeachCode"]], "date": d, "long": long, "lat": lat, "lon": lon, "objets": defaultdict(float)}
    for o in feuille(classeur, "Litter"):
        r = out.get(o.get("SurveyCode"))
        n = nombre(o.get("NoItems"))
        if r and n and o.get("ItemCode") not in ECARTES:
            r["objets"][FAMILLE.get(o.get("ItemCode"), "autre")] += n
    return out


def arrondi(v):
    return round(v, 1) if v % 1 else int(v)


def resumer(tous):
    """Relevés → une ligne par plage, sur les ANNEES dernières années publiées."""
    fin = max(r["date"].year for r in tous)
    debut = max(PREMIERE, fin - ANNEES + 1)
    plages = defaultdict(list)
    for r in tous:
        if r["date"].year >= debut:
            plages[r["plage"]].append(r)
    rows = []
    for code, l in sorted(plages.items()):
        l.sort(key=lambda r: r["date"])
        totaux = [round(sum(r["objets"].values()) / r["long"] * 100, 1) for r in l]
        par = {k: sum(r["objets"][k] for r in l) for k in CATEGORIES}
        somme = sum(par.values())
        rows.append({
            "code": code,
            "nom": l[-1]["nom"],
            "lat": round(median(r["lat"] for r in l), 5),
            "lon": round(median(r["lon"] for r in l), 5),
            "mediane": arrondi(median(totaux)),
            "min": arrondi(min(totaux)),
            "max": arrondi(max(totaux)),
            "parts": [round(par[k] / somme, 4) if somme else 0 for k in CATEGORIES],
            "releves": [[r["date"].isoformat(), arrondi(t)] for r, t in zip(l, totaux)],
        })
    return rows, [debut, fin]


def commune(lat, lon):
    """Commune du point ou, s'il tombe sur l'eau, la première trouvée autour, jusqu'à 6 km."""
    for km in (0, 0.2, 0.5, 1, 2, 3, 4.5, 6):
        for k in range(12 if km else 1):
            a = k * math.pi / 6
            y, x = lat + math.sin(a) * km / 111.2, lon + math.cos(a) * km / 111.2 / math.cos(math.radians(lat))
            r = json.loads(get(f"https://geo.api.gouv.fr/communes?lat={y:.5f}&lon={x:.5f}&fields=nom,code", 30))
            if r:
                return r[0]["nom"], r[0]["code"]
    return "", ""


def derniere_edition():
    """Le jeu porte l'année de son édition : la plus récente en ligne pour les trois mers."""
    for an in range(date.today().year + 1, 2025, -1):
        try:
            return an, [get(DEPOT.format(mer=m, an=an)) for m in MERS]
        except urllib.error.HTTPError as e:
            if e.code != 404:
                raise
    raise RuntimeError("aucune édition trouvée")


def main():
    an, zips = derniere_edition()
    tous = []
    for mer, z in zip(MERS, zips):
        archive = zipfile.ZipFile(io.BytesIO(z))
        nom = next(n for n in archive.namelist() if n.endswith(".xlsx") and not n.startswith("__MACOSX"))
        r = releves(zipfile.ZipFile(io.BytesIO(archive.read(nom))))
        print(f"{mer} {an} : {len(r)} relevés français depuis {PREMIERE}")
        tous += r.values()
    plages, annees = resumer(tous)
    if len(plages) < 40:
        raise RuntimeError(f"seulement {len(plages)} plages : fichier suspect, rien n'est écrit")
    ancien = {}
    if OUT.exists():
        d = json.loads(OUT.read_text())
        ancien = {(r["lat"], r["lon"]): (r["commune"], r["insee"]) for r in (dict(zip(d["columns"], x)) for x in d["rows"]) if r["insee"]}
    colonnes = ["code", "nom", "commune", "insee", "lat", "lon", "mediane", "min", "max", "parts", "releves"]
    for p in plages:
        p["commune"], p["insee"] = ancien.get((p["lat"], p["lon"])) or commune(p["lat"], p["lon"])
    payload = {
        "source": SOURCE,
        "url": URL,
        "edition": an,
        "annees": annees,
        "updated": date.today().isoformat(),
        "seuil": SEUIL,
        "categories": list(CATEGORIES),
        "columns": colonnes,
        "rows": [[p[c] for c in colonnes] for p in plages],
    }
    OUT.write_text(json.dumps(payload, ensure_ascii=False, separators=(",", ":")))
    print(f"OK : {len(plages)} plages, {sum(len(p['releves']) for p in plages)} relevés {annees} -> {OUT}")
    sans = [p["nom"] for p in plages if not p["insee"]]
    if sans:
        print("sans commune :", ", ".join(sans), file=sys.stderr)


if __name__ == "__main__":
    main()
