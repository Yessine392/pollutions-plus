#!/usr/bin/env python3
"""Construit public/data/niveau_vie.json : niveau de vie, air et sites Seveso, commune par commune.

Pour chaque commune de métropole (Paris, Lyon et Marseille par arrondissement) :
  - niveau de vie médian par personne et par an (Insee, Filosofi, Licence Ouverte) ;
  - NO₂ de fond, moyenne des trois dernières années (Ineris via l'Ecolab, Licence Ouverte) ;
  - distance de la mairie au site Seveso le plus proche (Géorisques, public/data/seveso.json) ;
  - population et place de la mairie (geo.api.gouv.fr), ville ou campagne (grille de densité de l'Insee).

Les communes trop petites pour que l'Insee publie leur niveau de vie sont comptées (`sans_niveau`), pas
devinées. Le NO₂ n'est publié que pour Paris, Lyon et Marseille entiers : leurs arrondissements portent la
valeur de la ville. Avant 2022 la série de NO₂ change de méthode : ne pas remonter plus loin.
Les cinq groupes de niveau de vie comptent chacun un cinquième des habitants, pas des communes.

Bibliothèque standard uniquement. Lancé par .github/workflows/data-niveau-vie.yml.
"""
import csv
import io
import json
import math
import re
import tempfile
import time
import urllib.request
import zipfile
from collections import defaultdict
from datetime import datetime, timezone
from pathlib import Path
from xml.etree import ElementTree

DATA = Path(__file__).resolve().parent.parent / "public" / "data"
OUT = DATA / "niveau_vie.json"
UA = {"User-Agent": "pollutions-plus-data-build"}
ANNEE = 2023  # dernier millésime de Filosofi
FILOSOFI = f"https://api.insee.fr/melodi/file/DS_FILOSOFI_CC/DS_FILOSOFI_CC_{ANNEE}_CSV_FR"
AIR = "https://www.data.gouv.fr/api/1/datasets/concentration-de-polluants-dans-lair/"
DENSITE = "https://www.insee.fr/fr/statistiques/fichier/6439600/grille_densite_7_niveaux_2024.xlsx"
COMMUNES = "https://geo.api.gouv.fr/communes?fields=code,nom,population,centre,mairie,type&type=commune-actuelle,arrondissement-municipal"
COLONNES = ["insee", "nom", "lon", "lat", "pop", "niveau", "no2", "seveso", "ville"]
# ville entière → début du code de ses arrondissements
VILLES = {"75056": "751", "69123": "6938", "13055": "132"}


def lire(url, essais=4):
    """Télécharge dans un fichier temporaire (l'air pèse plus de 100 Mo)."""
    for i in range(essais):
        f = tempfile.TemporaryFile()
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=300) as r:
                while bloc := r.read(1 << 20):
                    f.write(bloc)
            f.seek(0)
            return f
        except OSError as e:
            print(url, e)
            if i == essais - 1:
                raise
            time.sleep(5 * (i + 1))


def niveaux(texte):
    """Médiane du niveau de vie par commune ou arrondissement ; une valeur secrète est vide, donc absente."""
    out = {}
    for r in csv.DictReader(texte, delimiter=";"):
        if r["FILOSOFI_MEASURE"] == "MED_SL" and r["GEO_OBJECT"] in ("COM", "ARM") and r["OBS_VALUE"]:
            out[r["GEO"]] = round(float(r["OBS_VALUE"]))
    return out


def no2(texte, annees=3):
    """Moyenne du NO₂ sur les dernières années du fichier."""
    v = defaultdict(dict)
    for r in csv.DictReader(texte):
        if r["polluant"] == "NO2" and r["valeur"]:
            v[r["date_mesure"][:4]][r["geocode_commune"]] = float(r["valeur"])
    gardees = sorted(v)[-annees:]
    if len(gardees) < annees or int(gardees[0]) < 2022:
        raise RuntimeError(f"années de NO₂ inattendues : {sorted(v)}")
    codes = set.intersection(*(set(v[a]) for a in gardees))
    return {c: sum(v[a][c] for a in gardees) / annees for c in codes}, [int(gardees[0]), int(gardees[-1])]


def densite(fichier):
    """Grille communale de densité : code → 1 (grand centre urbain) à 7 (rural très dispersé)."""
    ns = {"m": "http://schemas.openxmlformats.org/spreadsheetml/2006/main"}
    z = zipfile.ZipFile(fichier)
    textes = ["".join(t.text or "" for t in s.iter(f"{{{ns['m']}}}t")) for s in ElementTree.fromstring(z.read("xl/sharedStrings.xml"))]
    out, places = {}, None
    for ligne in ElementTree.fromstring(z.read("xl/worksheets/sheet1.xml")).iter(f"{{{ns['m']}}}row"):
        cases = {}
        for c in ligne:
            v = c.find("m:v", ns)
            if v is not None:
                cases[re.sub(r"\d", "", c.get("r"))] = textes[int(v.text)] if c.get("t") == "s" else v.text
        if places is None:
            noms = {v: k for k, v in cases.items()}
            if "CODGEO" in noms and "DENS" in noms:
                places = noms["CODGEO"], noms["DENS"]
        elif places[0] in cases and places[1] in cases:
            out[cases[places[0]]] = int(float(cases[places[1]]))
    if not out:
        raise RuntimeError("grille de densité illisible")
    return out


def km(lon1, lat1, lon2, lat2):
    a = math.sin(math.radians(lat2 - lat1) / 2) ** 2 + math.cos(math.radians(lat1)) * math.cos(math.radians(lat2)) * math.sin(math.radians(lon2 - lon1) / 2) ** 2
    return 12742 * math.asin(math.sqrt(a))


class Proches:
    """Point le plus proche, par cases d'un demi-degré."""

    def __init__(self, points):
        self.cases = defaultdict(list)
        for x, y in points:
            self.cases[math.floor(x * 2), math.floor(y * 2)].append((x, y))

    def distance(self, lon, lat):
        i, j = math.floor(lon * 2), math.floor(lat * 2)
        mieux = math.inf
        for n in range(20):
            # au-delà de n cases, rien n'est plus près que (n - 1) demi-degrés de longitude
            if mieux < (n - 1) * 0.5 * 111 * math.cos(math.radians(lat + n / 2)):
                break
            for a in range(-n, n + 1):
                for b in range(-n, n + 1):
                    if max(abs(a), abs(b)) == n:
                        for p in self.cases.get((i + a, j + b), ()):
                            mieux = min(mieux, km(lon, lat, *p))
        return mieux


def quintiles(paires):
    """Bornes qui partagent les habitants, rangés par niveau de vie de leur commune, en cinq groupes égaux."""
    paires = sorted(paires)
    total = sum(p for _, p in paires)
    bornes, cumul = [], 0
    for v, p in paires:
        cumul += p
        while len(bornes) < 4 and cumul >= total * (len(bornes) + 1) / 5:
            bornes.append(v)
    return bornes


def ranger(communes, niveau, air, dens, sites):
    """Lignes du fichier : (arrondissements et communes), (Paris, Lyon et Marseille entiers), habitants sans niveau de vie."""
    proches = Proches(sites)
    lignes, villes, sans, total = [], [], 0, 0
    for c in communes:
        code, pop = c["code"], c.get("population") or 0
        lieu = c.get("mairie") or c.get("centre")
        if not lieu or lieu["coordinates"][1] < 41 or not pop:
            continue
        ville = next((v for v, debut in VILLES.items() if c["type"] == "arrondissement-municipal" and code.startswith(debut)), code)
        entiere = code in VILLES
        if not entiere:
            total += pop
        if code not in niveau:
            sans += pop
            continue
        lon, lat = lieu["coordinates"]
        ligne = [
            code, c["nom"], round(lon, 4), round(lat, 4), pop, niveau[code],
            round(air[ville], 2) if ville in air else None,
            round(proches.distance(lon, lat), 2),
            1 if dens.get(ville, 7) <= 4 else 0,
        ]
        (villes if entiere else lignes).append(ligne)
    return lignes, villes, sans, total


def main():
    z = zipfile.ZipFile(lire(FILOSOFI))
    nom = next(n for n in z.namelist() if n.endswith("_data.csv"))
    niveau = niveaux(io.TextIOWrapper(z.open(nom), "utf-8-sig"))
    ressources = json.load(lire(AIR))["resources"]
    url = max((r for r in ressources if r["format"] == "csv" and r["url"].endswith("dans-l-air-commune.csv")), key=lambda r: r["last_modified"])["url"]
    air, annees = no2(io.TextIOWrapper(lire(url), "utf-8-sig"))
    dens = densite(lire(DENSITE))
    communes = json.load(lire(COMMUNES))
    seveso = json.loads((DATA / "seveso.json").read_text())
    i, j = seveso["columns"].index("lon"), seveso["columns"].index("lat")
    sites = [(r[i], r[j]) for r in seveso["rows"] if r[j] and r[j] > 41]
    lignes, villes, sans, total = ranger(communes, niveau, air, dens, sites)
    print(len(niveau), "niveaux,", len(air), "communes pour l'air,", len(sites), "sites ;", len(lignes), "lignes,", sans, "habitants sans niveau sur", total)
    if len(lignes) < 30000 or len(villes) != 3 or sum(r[6] is None for r in lignes) > 100:
        raise RuntimeError("sources incomplètes, rien n'est écrit")
    OUT.write_text(
        json.dumps(
            {
                "source": f"Insee, Filosofi {ANNEE} ; Ineris et Ecolab, NO₂ de fond {annees[0]}-{annees[1]} ; Géorisques, sites Seveso ; Insee, grille de densité",
                "url": "https://www.insee.fr/fr/metadonnees/source/serie/s1172",
                "updated": datetime.now(timezone.utc).isoformat(timespec="seconds"),
                "annee": ANNEE,
                "annees_air": annees,
                "sites": len(sites),
                "sans_niveau": sans,
                "population": total,
                "bornes": quintiles((r[5], r[4]) for r in lignes),
                "columns": COLONNES,
                "rows": lignes,
                "villes": villes,
            },
            ensure_ascii=False,
            separators=(",", ":"),
        )
    )
    print(OUT.stat().st_size, "octets")


if __name__ == "__main__":
    main()
