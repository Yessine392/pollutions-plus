#!/usr/bin/env python3
"""Contrôle qualité des fichiers de public/data. Bibliothèque standard uniquement.

Vérifie pour chaque jeu de données :
- la structure (clés et colonnes attendues par le site, fichier JSON lisible) ;
- le volume (plancher absolu, et pas d'effondrement par rapport à la version déjà publiée) ;
- les coordonnées (en France métropolitaine ou dans un territoire d'outre-mer) ;
- les valeurs (jamais négatives, jamais physiquement impossibles ; les valeurs exceptionnelles sont signalées) ;
- les dates (ni dans le futur, ni trop anciennes) et la fraîcheur du fichier.

Usage :
  python scripts/check_data.py                       # contrôle tout, code 1 si erreur
  python scripts/check_data.py --only eau,stations   # contrôle seulement ces fichiers
  python scripts/check_data.py --fix                 # écarte les points hors territoire, date les fichiers
  python scripts/check_data.py --stale-is-error      # un fichier périmé devient une erreur (veille)
  python scripts/check_data.py --report rapport.json # écrit le bilan en JSON

Avec --fix, aucune valeur n'est modifiée : on retire seulement les lignes dont la position est hors
de France (erreur de géolocalisation à la source), on le compte dans le bloc « controle » du fichier,
et on ajoute la date « updated » aux fichiers qui n'en ont pas.
"""
from __future__ import annotations

import argparse
import base64
import datetime as dt
import gzip
import json
import struct
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "public" / "data"

# Emprises (lon min, lat min, lon max, lat max) : métropole et Corse, puis outre-mer
TERRITOIRES = [
    (-5.8, 41.2, 10.0, 51.3),  # métropole et Corse
    (-61.9, 15.8, -60.8, 16.6),  # Guadeloupe
    (-61.3, 14.3, -60.7, 14.95),  # Martinique
    (-54.7, 2.0, -51.5, 6.0),  # Guyane
    (55.1, -21.5, 55.9, -20.8),  # La Réunion
    (44.9, -13.1, 45.4, -12.5),  # Mayotte
    (-56.5, 46.7, -56.0, 47.2),  # Saint-Pierre-et-Miquelon
    (-63.2, 17.8, -62.7, 18.2),  # Saint-Martin, Saint-Barthélemy
    (163.0, -23.0, 169.0, -19.0),  # Nouvelle-Calédonie
    (-155.0, -28.0, -134.0, -7.0),  # Polynésie française
    (-178.5, -14.5, -176.0, -13.0),  # Wallis-et-Futuna
]


def en_france(lon, lat) -> bool:
    if not isinstance(lon, (int, float)) or not isinstance(lat, (int, float)):
        return False
    return any(a <= lon <= c and b <= lat <= d for a, b, c, d in TERRITOIRES)


# Pour chaque mesure : (impossible au-dessus, exceptionnel au-dessus). Une valeur impossible est une
# erreur (unité mal convertie, faute de saisie) ; une valeur exceptionnelle est seulement signalée.
EAU = {"pfas": (1000, 1.0), "no3": (1000, 100), "pest": (1000, 5)}
RIV = {"no3": (1000, 150), "gly": (1000, 10), "ampa": (1000, 10)}
NAP = {"nno3": (1000, 200), "ades": (1000, 1), "npfas": (1000, 2)}

METAUX = ["cu", "pb", "cd", "hg", "as", "zn", "ni", "cr"]

MENSUEL, HEBDO = 45, 14  # âge maximal (jours) avant de considérer un fichier comme périmé

SPECS: dict[str, dict] = {
    "eau": {
        "keys": ["updated", "period", "source", "columns", "rows"],
        "columns": ["code", "nom", "lon", "lat"] + [f"{k}_{s}" for k in EAU for s in ("max", "last", "date", "n")],
        "min_rows": 30000,
        "values": {f"{k}_{s}": EAU[k] for k in EAU for s in ("max", "last")},
        "dates": [f"{k}_date" for k in EAU],
        "date_max_age": 400,
        "max_age": MENSUEL,
        "recent_within": 120,  # la mesure la plus récente doit dater de moins de 120 jours
    },
    "stations": {
        "keys": ["source", "columns", "rows"],
        "columns": ["code", "nom", "commune", "zone", "lon", "lat"],
        "min_rows": 300,
        "max_age": MENSUEL,
    },
    "rivieres": {
        "keys": ["updated", "debut", "source", "columns", "rows"],
        "columns": ["code", "nom", "lon", "lat"] + [f"{k}_{s}" for k in RIV for s in ("max", "moy", "n", "nq", "date")],
        "min_rows": 5000,
        "values": {f"{k}_{s}": RIV[k] for k in RIV for s in ("max", "moy")},
        "dates": [f"{k}_date" for k in RIV],
        "date_max_age": 2600,  # outre-mer, les 24 derniers mois publiés peuvent dater (« periodes »)
        "max_age": MENSUEL,
        "recent_within": 365,  # les analyses de rivières arrivent avec plusieurs mois de retard
    },
    "nappes": {
        "keys": ["updated", "debut", "source", "columns", "rows"],
        "columns": ["code", "nom", "lon", "lat"] + [f"{k}_{s}" for k in NAP for s in ("max", "moy", "n", "nq", "date")] + ["masses"],
        "min_rows": 5000,
        "values": {f"{k}_{s}": NAP[k] for k in NAP for s in ("max", "moy")},
        "dates": [f"{k}_date" for k in NAP],
        "date_max_age": 800,
        "max_age": MENSUEL,
        "recent_within": 365,
    },
    "industrie": {
        "keys": ["source", "annee", "unites", "columns", "rows"],
        "columns": ["id", "nom", "commune", "activite", "lon", "lat", "co2", "nox", "so2", "pm10", "nh3", "cov", "metaux", "pfas",
                    "nair", "neau", "nstation", "metaux_station", "pfas_station", "top"],
        "min_rows": 1500,
        "values": {k: (1e12, None) for k in ("co2", "nox", "so2", "pm10", "nh3", "cov", "metaux", "pfas")},
        "max_age": MENSUEL,
    },
    "sols": {
        "keys": ["source", "columns", "rows"],
        "columns": ["code", "nom", "commune", "statut", "lon", "lat", "polluants", "extrait"],
        "min_rows": 8000,
        "max_age": MENSUEL,
    },
    "datacenters": {
        "keys": ["source", "columns", "rows"],
        "columns": ["nom", "operateur", "lon", "lat", "osm"],
        "min_rows": 100,
        "max_age": MENSUEL,
    },
    "no2_sat": {"keys": ["source", "updated", "debut", "fin", "unite", "lats", "lons", "values"], "max_age": HEBDO},
    # trois passages par jour, mais une journée n'est publiée qu'une fois presque toutes les régions présentes
    "ammoniac": {"keys": ["source", "url", "updated", "annee", "pas", "bat", "champs", "km2", "departements", "mailles"], "max_age": MENSUEL},
    "azote": {
        "keys": ["source", "url", "updated", "rapport", "annee", "bois", "seuils", "dessus", "dessusDebut", "milieux", "debut", "serie", "stations", "departements", "mailles"],
        "max_age": MENSUEL,
    },
    # relancé à la main une fois par an (scripts/build_lyon.py)
    "lyon": {"keys": ["source", "updated", "annee", "centre", "emprise", "pas", "immeubles", "chiffres", "stations", "secteurs", "rues"], "max_age": 400},
    "voisins": {"keys": ["source", "updated", "annee", "baignade", "ecart", "pays", "niveaux", "villes"], "max_age": MENSUEL},
    "voisins-fin": {"keys": ["source", "updated", "annee", "niveaux"], "max_age": MENSUEL},
    "atmo": {"keys": ["source", "updated", "total", "pas", "cases", "jours"], "max_age": 2},
    # PhytAtmo, base annuelle relue chaque mois (le fichier est redaté à chaque lecture)
    "pesticides-air": {"keys": ["source", "updated", "annees", "substances", "prelevements", "tete", "lindane", "lieux"], "max_age": MENSUEL},
    "feux": {"keys": ["source", "updated", "seuil_ha", "limite", "grille", "stations", "jours", "feux"], "max_age": 4},
    # rien de nouveau hors saison (d'octobre à février) : la fraîcheur est vérifiée semaine par semaine plus bas
    "pollens": {"keys": ["source", "updated", "annee", "debut", "semaines", "especes", "seuils", "points", "niveaux", "jours"], "max_age": 400},
    "territoires": {"keys": ["dep"], "max_age": MENSUEL},
    "rivieres_mois": {"keys": ["months", "refs", "fr", "dep"], "max_age": MENSUEL},
    "rubans": {"keys": ["source", "fleuves", "troncons"], "max_age": MENSUEL},
    "parcs": {"keys": ["source", "parcs"], "max_age": MENSUEL},
    # tuiles dans public/data/bruit, vérifiées chaque mois mais recalculées seulement si la source change
    "bruit": {"keys": ["source", "updated", "empreinte", "zmin", "zmax", "departements", "km2"], "max_age": MENSUEL},
    # Vue Territoire (scripts/build_territoire.py). Pour une couche dont la première collecte n'a pas encore
    # tourné, ajouter « "nouveau": True » (fichier absent = avertissement), à retirer ensuite.
    "baignade": {
        "keys": ["source", "updated", "columns", "rows"],
        "columns": ["nom", "commune", "insee", "eau", "qualite", "lon", "lat"],
        "min_rows": 2500,
        "values": {"qualite": (4, None)},
        "max_age": MENSUEL,
    },
    "sis": {
        "keys": ["source", "updated", "columns", "rows"],
        "columns": ["code", "nom", "commune", "insee", "lon", "lat"],
        "min_rows": 3000,
        "max_age": MENSUEL,
    },
    "pesticides": {
        "keys": ["source", "annee", "updated", "columns", "rows"],
        "columns": ["cp", "kg_km2", "kg", "kg_cmr", "kg_glyphosate", "km2", "communes"],
        "min_rows": 3000,
        "values": {"kg_km2": (1e6, 20000), "kg": (1e8, None), "kg_cmr": (1e8, None), "kg_glyphosate": (1e8, None)},
        "max_age": MENSUEL,
    },
    "casias": {"keys": ["source", "updated", "total", "v"], "max_age": MENSUEL},
    # Outre-mer et nouvelles couches (scripts/build_chlordecone.py, build_nitrates.py)
    "chlordecone": {
        "keys": ["source", "updated", "debut", "limite", "annees", "columns", "rows", "robinet"],
        "columns": ["code", "nom", "milieu", "lon", "lat", "max", "moy", "n", "nq", "over", "date", "dernier", "max_annuel"],
        "min_rows": 40,
        # des captages de Martinique dépassent 30 µg/L : exceptionnel au-delà de 100
        "values": {"max": (10000, 100), "moy": (10000, 100)},
        "dates": ["date"],
        "date_max_age": 2600,
        "max_age": MENSUEL,
    },
    "nitrates_zv": {"keys": ["type", "source", "updated", "km2", "features"], "max_age": MENSUEL},
    "radon": {"keys": ["source", "updated", "v"], "max_age": MENSUEL},
    # Toutes les communes et leurs anciens codes (scripts/build_communes.py)
    "communes": {"keys": ["source", "updated", "v", "anciens"], "max_age": MENSUEL},
    # Artificialisation des sols (scripts/build_artif.py) : millésimes annuels, collecte mensuelle
    "artif": {"keys": ["source", "updated", "periode", "columns", "france", "v"], "max_age": MENSUEL},
    "artif-communes": {"keys": ["source", "updated", "annees", "columns", "france", "dep", "v"], "max_age": MENSUEL},
    # Pollution lumineuse (scripts/build_lumiere.py) : Cerema, mise à jour annuelle, collecte mensuelle
    "lumiere": {"keys": ["source", "updated", "annees", "columns", "france", "v"], "max_age": MENSUEL},
    "lumiere-communes": {"keys": ["source", "updated", "annees", "columns", "france", "v"], "max_age": MENSUEL},
    # Seveso (scripts/build_seveso.py) : sites Géorisques et accidents ARIA liés
    "seveso": {
        "keys": ["source", "updated", "total", "haut", "bas", "columns", "rows"],
        "columns": ["nom", "commune", "insee", "seuil", "lon", "lat", "naf", "ied", "etat", "aiot", "accidents", "dernier", "precis"],
        "min_rows": 800,
        "max_age": MENSUEL,
    },
    "accidents": {
        "keys": ["source", "updated", "fiche", "licence", "columns", "rows"],
        "columns": ["aria", "date", "lon", "lat", "insee", "commune", "aiot", "cite", "gravite", "humain", "environnement", "matieres", "titre", "activite", "evenements", "fiche"],
        "min_rows": 300,
        "values": {"gravite": (6, None), "humain": (6, None), "environnement": (6, None), "matieres": (6, None)},
        "max_age": MENSUEL,
    },
    # Plastique (scripts/build_plastique.py) : sites Géorisques du plastique et accidents ARIA qui citent un plastique
    "plastique": {
        "keys": ["source", "updated", "total", "categories", "columns", "rows", "accidents"],
        "columns": ["nom", "commune", "insee", "cat", "cats", "q", "regime", "seveso", "ied", "lon", "lat", "aiot", "accidents", "precis"],
        "min_rows": 3000,
        "max_age": MENSUEL,
    },
    # Contrôle sanitaire complet (scripts/build_sise.py) : conformité par commune et TFA
    "sise": {
        "keys": ["source", "updated", "period", "tfa_repere", "columns", "france", "rows"],
        "columns": ["code", "nom", "lon", "lat", "n", "nc_bact", "nc_pc", "derniere", "derniere_nc", "tfa_max", "tfa_last", "tfa_date", "tfa_n", "params_nc", "derog"],
        "min_rows": 20000,
        # TFA : 13 µg/L mesurés à Moussac (Gard) en 2025 ; exceptionnel au-delà de 30
        "values": {"tfa_max": (10000, 30), "tfa_last": (10000, 30)},
        "dates": ["derniere", "tfa_date"],
        "date_max_age": 450,
        "max_age": MENSUEL,
        "recent_within": 120,
    },
    # Contaminants des coquillages (scripts/build_rocch.py) : Ifremer, un fichier par année
    "rocch": {
        "keys": ["source", "updated", "annees", "seuils", "columns", "rows"],
        "columns": ["code", "nom", "lon", "lat", "espece", "date", "mesures"],
        "min_rows": 50,
        "dates": ["date"],
        "date_max_age": 1100,
        "max_age": MENSUEL,
    },
    # Déchets des plages (scripts/build_plages.py) : déchets pour 100 m, relevés trimestriels
    "plages": {
        "keys": ["source", "url", "edition", "annees", "updated", "seuil", "categories", "columns", "rows"],
        "columns": ["code", "nom", "commune", "insee", "lat", "lon", "mediane", "min", "max", "parts", "releves"],
        "min_rows": 50,
        "values": {"mediane": (100000, 5000), "max": (200000, 20000)},
        "max_age": MENSUEL,
    },
    # Gaz à effet de serre (scripts/build_ges.py) : une édition de l'inventaire tous les deux ou trois ans
    "ges": {"keys": ["source", "updated", "annee", "ballon", "diametre", "dep", "epci"], "max_age": 900},
    # Métaux des sols (scripts/build_metaux.py) : campagne unique 2000-2009, rien n'y est jamais « périmé »
    "metaux": {
        "keys": ["source", "url", "updated", "campagne", "unite", "columns", "rows"],
        "columns": ["id", "nom", "lon", "lat", "col", "lig"] + [f"{m}_{k}" for m in METAUX for k in ("surf", "seuil", "prof")],
        "min_rows": 2000,
        # maxima de la campagne : chrome 3 098 et nickel 1 565 mg/kg sur les roches vertes de Corse et des Alpes
        "values": {f"{m}_{k}": (100000, None) for m in METAUX for k in ("surf", "seuil", "prof")},
        "max_age": 800,
    },
    # Stations d'épuration (scripts/build_steu.py) : avis annuel de l'État, 2 000 équivalents-habitants et plus
    "steu": {
        "keys": ["source", "url", "annee", "updated", "petites", "columns", "rows"],
        "columns": ["code", "nom", "commune", "insee", "lat", "lon", "capacite", "charge", "equip", "perf", "perf_avant", "dbo", "dco", "azote", "phosphore", "collecte", "cause", "milieu", "cours", "rejet"],
        "min_rows": 3500,
        # la plus grande, Seine aval à Achères, tourne autour de six millions d'équivalents-habitants
        "values": {"capacite": (2e7, 9e6), "charge": (2e7, 9e6)},
        "max_age": MENSUEL,
    },
    # Navires (scripts/build_navires.py, collecte annuelle) : tonnes par maille de 0,1°, estimées
    "navires": {
        "keys": ["source", "url", "updated", "annee", "annee_routes", "annees", "mers", "serie", "pm25", "limite", "columns", "rows"],
        "columns": ["x", "y", "part", "mer", "nox", "sox", "pm25"],
        "min_rows": 3900,
        # la maille la plus chargée, dans le détroit du Pas de Calais, dépasse 1 000 t de NOx par an
        "values": {"part": (1, None), "nox": (20000, 5000), "sox": (20000, 2000), "pm25": (5000, 500)},
        "max_age": 400,
    },
    # Médicaments dans les rivières (scripts/build_medicaments.py) : huit molécules, trois ans et plus
    "medicaments": {
        "keys": ["source", "updated", "debut", "fin", "molecules", "norme", "columns", "rows"],
        "columns": ["code", "nom", "lon", "lat", "n8", "total", "parts", "conc", "mesures", "date", "diclofenac_an"],
        "min_rows": 3000,
        # total des huit moyennes, µg/L ; au-delà de 20, une rivière qui n'est presque que de l'eau usée
        "values": {"n8": (8, None), "total": (1000, 20)},
        "dates": ["date"],
        "date_max_age": 1500,
        "max_age": MENSUEL,
    },
    # Décharges et incinérateurs (scripts/build_dechets.py) : rejets déclarés au registre IREP
    "dechets": {
        "keys": ["source", "url", "annee", "annees", "periodes", "updated", "seuil_ch4", "ch4_france", "columns", "rows"],
        "columns": ["id", "sorte", "nom", "commune", "insee", "lon", "lat", "centre_commune", "ch4", "co2", "bio", "reunis"],
        "min_rows": 320,
        "max_age": MENSUEL,
    },
    # Rejets d'usines directement dans l'eau (scripts/build_rejets_eau.py) : refait avec industrie.json
    "rejets_eau": {
        "keys": ["source", "annee", "seuil_t", "total_t", "papier", "columns", "rows", "tuyaux", "updated"],
        "columns": ["id", "nom", "commune", "activite", "lon", "lat", "t", "riviere", "mer", "cumul", "mgl"],
        "min_rows": 25,
        "values": {"t": (15000, None), "cumul": (30000, None)},
        "max_age": MENSUEL,
    },
    # Anciennes mines (scripts/build_mines.py) : titres expirés, déchets miniers classés, sites d'uranium
    "mines": {"keys": ["source", "updated", "km2", "part", "substances", "titres", "secteurs", "uranium"], "max_age": MENSUEL},
    # Niveau de vie, air et sites Seveso par commune (scripts/build_niveau_vie.py) : un millésime Insee par an
    "niveau_vie": {
        "keys": ["source", "url", "updated", "annee", "annees_air", "sites", "sans_niveau", "population", "bornes", "columns", "rows", "villes"],
        "columns": ["insee", "nom", "lon", "lat", "pop", "niveau", "no2", "seveso", "ville"],
        "min_rows": 30000,
        "values": {"pop": (6e5, None), "niveau": (90000, 65000), "no2": (80, 40), "seveso": (400, 200)},
        "max_age": 130,
    },
    # Algues vertes (scripts/build_algues.py) : secteurs de la Cour des comptes et grille de 25 m de la DREAL Bretagne
    "algues": {
        "keys": ["source", "url", "updated", "periode", "serie", "columns", "rows"],
        "columns": ["code", "nom", "milieu", "dep", "lat", "lon", "ha", "depuis", "large", "no3_2010", "no3_2015", "no3_2020", "no3_2024"],
        "min_rows": 19,
        "values": {"ha": (2000, 600), "no3_2010": (200, 100), "no3_2015": (200, 100), "no3_2020": (200, 100), "no3_2024": (200, 100)},
        "max_age": MENSUEL,
    },
    "algues_grille": {"keys": ["source", "url", "updated", "inventaires", "pas", "total", "traces", "di", "dj", "parts"], "max_age": MENSUEL},
    # Balises de radioactivité (scripts/build_radio.py) : un fichier par semaine
    "radio": {
        "keys": ["source", "url", "updated", "debut", "fin", "pas_h", "columns", "rows"],
        "columns": ["code", "nom", "commune", "insee", "lat", "lon", "alt", "med", "min", "max", "n", "valides", "ciel", "serie"],
        "min_rows": 380,
        # l'aiguille du Midi, à 3 842 m, tourne autour de 250 nSv/h
        "values": {"med": (1e5, 400), "max": (1e6, 1000)},
        "max_age": HEBDO,
    },
    # Séries longues (scripts/build_tendances.py)
    "tendances/france": {"keys": ["source", "updated", "noms", "indicateurs"], "max_age": MENSUEL},
    # Réseau hydrographique (scripts/build_reseau.py, collecte annuelle) : tracé stable, jamais « périmé »
    "geo/reseau": {"keys": ["source", "updated", "colonnes", "troncons"], "max_age": 800},
}

# Indicateurs de tendance attendus : (plafond physique, nombre minimal de zones renseignées)
TENDANCES = {
    "robinet_no3": (1000, 90), "robinet_no3_part": (100, 90), "robinet_pest_part": (100, 90), "robinet_pfas_part": (100, 30),
    "riv_no3": (1000, 80), "riv_gly_part": (100, 60), "nap_no3": (1000, 80),
    "air_no2": (500, 60), "air_pm10": (500, 60), "air_pm25": (500, 40), "air_o3": (500, 40),
    "ind_co2": (1e9, 80), "ind_nox": (1e8, 80),
}

GEO = {"geo/communes.geojson": 30000, "geo/departements.geojson": 96, "geo/regions.geojson": 13, "geo/parcs.geojson": 40}


class Bilan:
    def __init__(self, name: str):
        self.name = name
        self.errors: list[str] = []
        self.warnings: list[str] = []
        self.info: dict = {}

    def err(self, msg: str):
        self.errors.append(msg)

    def warn(self, msg: str):
        self.warnings.append(msg)

    def arret(self, msg: str):
        """La collecte tourne mais ne ramène plus rien de neuf : simple avertissement ici, signalé par la veille."""
        self.warn(msg)
        self.info.setdefault("a_l_arret", []).append(msg)

    def as_dict(self):
        return {"ok": not self.errors, "errors": self.errors, "warnings": self.warnings, **self.info}


def today() -> dt.date:
    return dt.datetime.now(dt.timezone.utc).date()


def parse_date(s) -> dt.date | None:
    if not isinstance(s, str) or len(s) < 10:
        return None
    try:
        return dt.date.fromisoformat(s[:10])
    except ValueError:
        return None


def git(*args) -> str | None:
    try:
        out = subprocess.run(["git", *args], cwd=ROOT, capture_output=True, text=True, timeout=60)
    except (OSError, subprocess.TimeoutExpired):
        return None
    return out.stdout if out.returncode == 0 else None


def published_rows(rel: str) -> int | None:
    """Nombre de lignes de la version déjà publiée (dernier commit), si elle existe."""
    raw = git("show", f"HEAD:public/data/{rel}")
    if not raw:
        return None
    try:
        d = json.loads(raw)
    except json.JSONDecodeError:
        return None
    rows = d.get("rows") if isinstance(d, dict) else None
    return len(rows) if isinstance(rows, list) else None


def file_date(rel: str) -> str:
    """Date à inscrire dans un fichier sans « updated » : maintenant s'il vient d'être reconstruit,
    sinon la date du dernier commit qui l'a modifié."""
    changed = git("status", "--porcelain", "--", f"public/data/{rel}")
    if changed is None or changed.strip():
        return dt.datetime.now(dt.timezone.utc).replace(microsecond=0).isoformat()
    last = (git("log", "-1", "--format=%cI", "--", f"public/data/{rel}") or "").strip()
    return last or dt.datetime.now(dt.timezone.utc).replace(microsecond=0).isoformat()


def check_table(d: dict, spec: dict, b: Bilan, fix: bool, rel: str) -> bool:
    """Contrôle d'un fichier { columns, rows }. Renvoie True si le fichier a été modifié."""
    cols = d.get("columns")
    rows = d.get("rows")
    if not isinstance(cols, list) or not isinstance(rows, list):
        b.err("colonnes ou lignes absentes")
        return False
    missing = [c for c in spec.get("columns", []) if c not in cols]
    if missing:
        b.err(f"colonnes manquantes : {', '.join(missing)}")
        return False
    bad_len = sum(1 for r in rows if not isinstance(r, list) or len(r) != len(cols))
    if bad_len:
        b.err(f"{bad_len} lignes n'ont pas {len(cols)} colonnes")
        return False

    incomplet = d.get("incomplet")
    if isinstance(incomplet, list) and incomplet:
        b.warn(f"collecte incomplète sur {len(incomplet)} lot(s) (plafond de l'API atteint) : "
               + "; ".join(f"{x.get('parametre')} {x.get('departement')} {x.get('jour')}" for x in incomplet[:3] if isinstance(x, dict)))

    changed = False
    if "lon" in cols:
        i, j = cols.index("lon"), cols.index("lat")
        dehors = [r for r in rows if not en_france(r[i], r[j])]
        if dehors:
            exemples = "; ".join(f"{r[1]} ({r[i]}, {r[j]})" for r in dehors[:3])
            if fix:
                rows[:] = [r for r in rows if en_france(r[i], r[j])]
                ctl = d.setdefault("controle", {})
                ctl["hors_territoire"] = ctl.get("hors_territoire", 0) + len(dehors)
                changed = True
                b.warn(f"{len(dehors)} lignes écartées, position hors de France : {exemples}")
            else:
                b.err(f"{len(dehors)} lignes positionnées hors de France (lancer avec --fix) : {exemples}")

    b.info["rows"] = len(rows)
    floor = spec.get("min_rows", 1)
    if len(rows) < floor:
        b.err(f"{len(rows)} lignes seulement (plancher {floor})")
    before = published_rows(rel)
    if before and len(rows) < 0.7 * before:
        b.err(f"{len(rows)} lignes contre {before} dans la version publiée : effondrement suspect de la collecte")

    seen = set()
    dup = 0
    for r in rows:
        if r[0] in seen:
            dup += 1
        seen.add(r[0])
    if dup and cols[0] in ("code", "id"):
        b.warn(f"{dup} identifiants en double")

    for col, (impossible, exceptionnel) in spec.get("values", {}).items():
        k = cols.index(col)
        vals = [(r[k], r) for r in rows if r[k] is not None]
        non_num = [v for v, _ in vals if not isinstance(v, (int, float)) or isinstance(v, bool)]
        if non_num:
            b.err(f"{col} : {len(non_num)} valeurs non numériques")
            continue
        neg = [v for v, _ in vals if v < 0]
        if neg:
            b.err(f"{col} : {len(neg)} valeurs négatives")
        imp = [(v, r) for v, r in vals if v > impossible]
        if imp:
            b.err(f"{col} : {len(imp)} valeurs impossibles (> {impossible}), ex. {imp[0][1][1]} = {imp[0][0]}")
        if exceptionnel is not None:
            exc = sorted(((v, r) for v, r in vals if exceptionnel < v <= impossible), key=lambda x: -x[0])
            if exc:
                top = ", ".join(f"{r[1]} {v}" for v, r in exc[:3])
                b.warn(f"{col} : {len(exc)} valeurs exceptionnelles (> {exceptionnel}) à vérifier, dont {top}")

    newest = None
    for col in spec.get("dates", []):
        k = cols.index(col)
        future = 0
        old = 0
        unreadable = 0
        for r in rows:
            if r[k] in (None, ""):
                continue
            day = parse_date(r[k])
            if day is None:
                unreadable += 1
                continue
            if day > today() + dt.timedelta(days=1):
                future += 1
            if (today() - day).days > spec.get("date_max_age", 10000):
                old += 1
            newest = day if newest is None or day > newest else newest
        if unreadable:
            b.err(f"{col} : {unreadable} dates illisibles")
        if future:
            b.err(f"{col} : {future} dates dans le futur")
        if old:
            b.warn(f"{col} : {old} dates hors de la période annoncée")
    if newest:
        b.info["derniere_mesure"] = newest.isoformat()
        lag = (today() - newest).days
        if spec.get("recent_within") and lag > spec["recent_within"]:
            b.arret(f"mesure la plus récente vieille de {lag} jours : la source ne se met peut-être plus à jour")
    return changed


def check_no2(d: dict, b: Bilan):
    lats, lons, vals = d.get("lats", []), d.get("lons", []), d.get("values", [])
    if len(vals) != len(lats) * len(lons):
        b.err(f"grille incohérente : {len(vals)} valeurs pour {len(lats)} × {len(lons)} mailles")
        return
    ok = [v for v in vals if isinstance(v, (int, float)) and v >= 0]
    if any(isinstance(v, (int, float)) and v < -1 for v in vals):
        b.err("valeurs négatives autres que -1 (maille sans mesure)")
    if any(v > 5000 for v in ok):
        b.err("valeurs impossibles (> 5000 µmol/m²)")
    share = len(ok) / max(len(vals), 1)
    b.info["rows"] = len(ok)
    if share < 0.2:
        b.err(f"seulement {share:.0%} des mailles renseignées")
    for zone, z in d.get("outremer", {}).items():
        if len(z["values"]) != len(z["lats"]) * len(z["lons"]) or any(v < -1 or v > 5000 for v in z["values"]):
            b.err(f"grille d'outre-mer incohérente : {zone}")
    fin = parse_date(d.get("fin"))
    if fin:
        b.info["derniere_mesure"] = fin.isoformat()
        if (today() - fin).days > 30:
            b.arret(f"dernière orbite vieille de {(today() - fin).days} jours : la source ne se met peut-être plus à jour")


def check_niveau_vie(d: dict, b: Bilan):
    """Cinq groupes d'habitants de même taille, et presque personne laissé de côté."""
    bornes, rows = d.get("bornes", []), d.get("rows", [])
    if len(bornes) != 4 or bornes != sorted(bornes):
        return b.err(f"bornes des groupes de niveau de vie inattendues : {bornes}")
    i, j = d["columns"].index("pop"), d["columns"].index("niveau")
    pop = [0] * 5
    for r in rows:
        pop[sum(r[j] > x for x in bornes)] += r[i]
    total = sum(pop)
    if any(abs(p / total - 0.2) > 0.01 for p in pop):
        b.err(f"groupes de niveau de vie inégaux : {pop}")
    if len(d.get("villes", [])) != 3:
        b.err("Paris, Lyon et Marseille entiers attendus")
    if not 6e7 < total + d.get("sans_niveau", 0) < 7e7 or d.get("sans_niveau", 0) > 0.02 * total:
        b.err(f"{total} habitants, {d.get('sans_niveau')} sans niveau de vie : collecte incomplète")


def check_other(name: str, d: dict, b: Bilan):
    if name == "territoires":
        n = len(d.get("dep", {}))
        b.info["rows"] = n
        if n < 96:
            b.err(f"{n} départements seulement")
    elif name == "rivieres_mois":
        m = d.get("months", [])
        b.info["rows"] = len(m)
        if len(m) < 6:
            b.err(f"{len(m)} mois seulement")
        if m:
            b.info["derniere_mesure"] = f"{m[-1]}-01"
    elif name == "rubans":
        b.info["rows"] = len(d.get("troncons", []))
        if len(d.get("fleuves", [])) < 20:
            b.err(f"{len(d.get('fleuves', []))} cours d'eau seulement")
    elif name == "communes":
        v = d.get("v", {})
        b.info["rows"] = len(v)
        if len(v) < 34000:
            b.err(f"{len(v)} communes seulement")
        if any(new not in v for new in d.get("anciens", {}).values()):
            b.err("ancien code dirigé vers une commune absente de la liste")
    elif name in ("casias", "radon"):
        v = d.get("v", {})
        b.info["rows"] = len(v)
        if len(v) < (15000 if name == "casias" else 30000):
            b.err(f"{len(v)} communes seulement")
        if name == "radon" and any(x not in (1, 2, 3) for x in v.values()):
            b.err("classe de potentiel radon hors de 1, 2, 3")
        if name == "casias" and any(not (isinstance(x, list) and len(x) == 3 and 0 <= x[1] <= x[0]) for x in v.values()):
            b.err("comptes incohérents (sites en activité > sites recensés)")
        if name == "casias":
            # chaque département a au moins une centaine d'anciens sites : en dessous, la collecte est incomplète
            par_dep: dict[str, int] = {}
            for code, x in v.items():
                dep = code[:3] if code.startswith("97") else code[:2]
                par_dep[dep] = par_dep.get(dep, 0) + x[0]
            deps = [f"{i:02d}" for i in range(1, 96) if i != 20] + ["2A", "2B"]
            vides = [x for x in deps if par_dep.get(x, 0) < 100]
            if vides:
                b.err(f"moins de 100 anciens sites dans {len(vides)} départements ({', '.join(vides[:8])}) : collecte incomplète")
    elif name in ("artif", "artif-communes"):
        v = d.get("v", {})
        b.info["rows"] = len(v)
        if len(v) < 30000:
            b.err(f"{len(v)} communes seulement")
        fr = d.get("france", {})
        years = (d.get("periode") or [0, 0])[1] - (d.get("periode") or [0, 0])[0] if name == "artif" else len(d.get("annees", []))
        # la France consomme de l'ordre de 20 000 à 30 000 ha par an
        if years and not 5000 * years <= (fr.get("ha") or 0) <= 60000 * years:
            b.err(f"total national incohérent : {fr.get('ha')} ha sur {years} ans")
        if name == "artif":
            bad = [c for c, x in v.items() if any(p is not None and not 0 <= p <= 100 for p in x[1:4])]
            if bad:
                b.err(f"pourcentages hors de 0-100 : {bad[:3]}")
            if (fr.get("ocs") or 0) and not 3 <= fr["ocs"] <= 20:
                b.warn(f"part artificialisée nationale inattendue : {fr['ocs']} %")
    elif name in ("lumiere", "lumiere-communes"):
        v = d.get("v", {})
        b.info["rows"] = len(v)
        if len(v) < 30000:
            b.err(f"{len(v)} communes seulement")
        if len(d.get("annees", [])) < 5:
            b.err("moins de cinq années de radiance")
        evol = (d.get("france") or {}).get("evol")
        # la lumière émise baisse avec les extinctions (≈ -50 % de 2014 à 2025) : un saut ailleurs est suspect
        if evol is None or not -90 <= evol <= 50:
            b.warn(f"évolution nationale de la lumière inattendue : {evol} %")
        if name == "lumiere":
            bad = [c for c, x in v.items() if not (isinstance(x, list) and len(x) == 3 and x[2] in range(6) and (x[0] is None or x[0] >= 0))]
            if bad:
                b.err(f"lignes incohérentes : {bad[:3]}")
    elif name == "nitrates_zv":
        feats = d.get("features", [])
        b.info["rows"] = len(feats)
        if len(feats) < 5:
            b.err(f"{len(feats)} zones seulement")
        km2 = d.get("km2", 0)
        if not 100000 <= km2 <= 450000:
            b.err(f"surface incohérente : {km2} km² (la métropole en compte 544 000)")
    elif name == "mines":
        t, s, u = (d.get(k, {}).get("rows", []) for k in ("titres", "secteurs", "uranium"))
        b.info["rows"] = len(t)
        if not 2500 <= len(t) <= 4000:
            b.err(f"{len(t)} titres miniers (2 912 en décembre 2026)")
        if len(s) != 45 or len(u) != 254:
            b.err(f"{len(s)} secteurs et {len(u)} sites d'uranium au lieu de 45 et 254")
        if not 15000 <= d.get("km2", 0) <= 25000:
            b.err(f"surface incohérente : {d.get('km2')} km²")
        hors = [x[1] for x in s + u if not en_france(x[2], x[3])]
        hors += [x[1] for x in t if not en_france(x[10][0][0][0] / 1e4, x[10][0][0][1] / 1e4)]
        if hors:
            b.err(f"hors de France : {hors[:3]}")
    elif name == "geo/reseau":
        tr = d.get("troncons", [])
        b.info["rows"] = len(tr)
        if len(tr) < 3000:
            b.err(f"{len(tr)} tronçons seulement")
        bad = [t for t in tr[:5000] if not (isinstance(t, list) and len(t) == 5 and isinstance(t[4], list) and len(t[4]) >= 4)]
        if bad:
            b.err(f"{len(bad)} tronçons mal formés")
        else:
            x, y = tr[0][4][0] / 1e4, tr[0][4][1] / 1e4
            if not en_france(x, y):
                b.err(f"premier tronçon hors de France ({x}, {y})")
    elif name == "tendances/france":
        ind = d.get("indicateurs", {})
        b.info["rows"] = len(ind)
        for key, (plafond, zmin) in TENDANCES.items():
            x = ind.get(key)
            if not x:
                b.warn(f"indicateur absent : {key} (collecte en échec ?)")
                continue
            zones = x.get("zones", {})
            years = x.get("annees", [])
            if "FR" not in zones:
                b.err(f"{key} : pas de série nationale")
            if len(zones) < zmin:
                b.err(f"{key} : {len(zones)} zones seulement (plancher {zmin})")
            for z, vals in zones.items():
                if len(vals) != len(years):
                    b.err(f"{key} {z} : {len(vals)} valeurs pour {len(years)} années")
                    break
                bad = [v for v in vals if v is not None and not (0 <= v <= plafond)]
                if bad:
                    b.err(f"{key} {z} : valeurs impossibles {bad[:3]}")
                    break
            if years and sum(v is not None for v in zones.get("FR", [])) < min(4, len(years)):
                b.err(f"{key} : série nationale trop courte")
    elif name == "atmo":
        n = len(d["cases"]) // 2
        b.info["rows"] = n
        if n < 4000:
            b.err(f"{n} mailles seulement (la France en compte environ 4 600)")
        if not d["jours"]:
            b.err("aucune journée")
        for j in d["jours"]:
            m = j.get("mailles", "")
            if len(m) != 5 * n or set(m) - set("0123456"):
                b.err(f"{j.get('date')} : {len(m)} classes pour {n} mailles, ou classe inconnue")
            if j.get("communes", 0) < 25000 or sum(j.get("classes", [])) != j.get("communes"):
                b.err(f"{j.get('date')} : {j.get('communes')} communes, ou comptes incohérents")
    elif name == "lyon":
        b.info["rows"] = d["immeubles"]
        if d["immeubles"] < 40_000:
            b.err(f"{d['immeubles']} immeubles, attendu environ 50 000")
        o, s, e, n = d["emprise"]
        for quoi in ("stations", "secteurs"):
            dehors = [x["nom"] for x in d[quoi] if not (o <= x["x"] <= e and s <= x["y"] <= n)]
            if dehors or not d[quoi]:
                b.err(f"{quoi} : liste vide ou points hors du cadre {dehors[:3]}")
        if not 5 <= d["chiffres"]["no2_min"] <= 30:
            b.err(f"minimum de NO2 à {d['chiffres']['no2_min']} µg/m³")
        # la ville elle-même : en-tête de huit nombres, sept blocs aux tailles annoncées
        brut = gzip.decompress((DATA / "lyon" / "ville.bin").read_bytes())
        tete = struct.unpack_from("<8I", brut)
        cases = {k: round((e - o) / p) * round((n - s) / p) for k, p in d["pas"].items()}
        attendu = [cases["sol"] * 2, cases["champ"], cases["champ"], *[cases["masque"]] * 3]
        if list(tete[:6]) != attendu or 32 + sum(tete[:7]) != len(brut) or tete[7] != d["immeubles"]:
            b.err("ville.bin ne correspond pas à lyon.json : relancer scripts/build_lyon.py")
    elif name in ("voisins", "voisins-fin"):
        niveaux = d["niveaux"]
        nb = [sum(len(l[3]) for l in n["lignes"]) for n in niveaux]
        b.info["rows"] = sum(nb)
        mini = (600, 2400) if name == "voisins" else (9500, 38000)
        if len(nb) != 2 or any(n < m for n, m in zip(nb, mini)):
            b.err(f"{nb} filtres, attendu au moins {mini}")
        for n in niveaux:
            for _, _, pays, vals in n["lignes"]:
                if len(vals) != len(pays) - pays.count(".") or set(pays) - set("01234567."):
                    b.err("ligne de filtres incohérente")
                    break
            if any(not 20 <= v <= 500 for li in n["lignes"] for v in li[3]):
                b.err("particules fines hors de 2 à 50 µg/m³")
        if name == "voisins":
            p = {x["id"]: x for x in d["pays"]}
            if list(p) != ["FR", "UK", "BE", "LU", "DE", "CH", "IT", "ES"]:
                b.err(f"pays inattendus : {list(p)}")
            for x in d["pays"]:
                if not 3 <= x["moy"] <= 30 or (x["med"] is not None and not 3 <= x["med"] <= 30):
                    b.err(f"{x['nom']} : moyenne {x['moy']}, stations {x['med']}")
                if any(e and not 0 <= e[0] <= e[1] for e in (x["mer"], x["lac"])):
                    b.err(f"{x['nom']} : plus d'eaux excellentes que d'eaux")
                if x["id"] != "UK" and (x["med"] is None or not x["lac"]):
                    b.err(f"{x['nom']} : stations ou baignade absentes")
    elif name == "ammoniac":
        m, deps = d["mailles"], d["departements"]
        b.info["rows"] = len(m) // 6
        if len(m) % 6 or len(m) // 6 < 6500:
            b.err(f"{len(m)} nombres : il en faut six par maille, et la métropole compte environ 6 800 mailles")
        if len(deps) != 96:
            b.err(f"{len(deps)} départements au lieu de 96")
        if m and (min(m[5::6]) < 0 or max(m[5::6]) >= len(deps)):
            b.err("rang de département inconnu")
        # l'inventaire national tourne autour de 550 000 t et baisse lentement
        total = d["bat"] + d["champs"]
        if not 350_000 <= total <= 750_000:
            b.err(f"{total} t au total, attendu entre 350 000 et 750 000")
        for quoi, somme in (("mailles", (sum(m[3::6]) + sum(m[4::6])) / 1000), ("départements", sum(x["bat"] + x["champs"] for x in deps))):
            if abs(somme - total) > 0.01 * total:
                b.err(f"la somme des {quoi} ({somme:.0f} t) s'écarte du total ({total} t)")
        if any(v < 0 for k in (2, 3, 4) for v in m[k::6]):
            b.err("valeur négative")
        if not 500_000 <= d["km2"] <= 600_000:
            b.err(f"{d['km2']} km² de terre")
    elif name == "azote":
        m, deps = d["mailles"], d["departements"]
        b.info["rows"] = len(m) // 9
        if len(m) % 9 or len(m) // 9 < 6200:
            b.err(f"{len(m)} nombres : il en faut neuf par maille, et environ 6 500 mailles ont des feuillus")
        if len(deps) != 96:
            b.err(f"{len(deps)} départements au lieu de 96")
        if m and (min(m[8::9]) < 0 or max(m[8::9]) >= len(deps)):
            b.err("rang de département inconnu")
        if any(v < 0 for k in range(2, 8) for v in m[k::9]):
            b.err("valeur négative")
        poids = sum(m[2::9])
        moy = sum(w * (x + y) for w, x, y in zip(m[2::9], m[3::9], m[4::9])) / poids / 10 if poids else 0
        if not 5 <= moy <= 25:
            b.err(f"{moy:.1f} kg d'azote par hectare en moyenne, attendu entre 5 et 25")
        if abs(moy - d["milieux"][0]) > 0.03 * moy:
            b.err(f"la moyenne des mailles ({moy:.1f} kg) s'écarte de celle du pays ({d['milieux'][0]} kg)")
        if abs(sum(x["bois"] for x in deps) - d["bois"]) > 0.03 * d["bois"]:
            b.err("la somme des bois des départements s'écarte du total")
        ans = d["annee"] - d["debut"] + 1
        if any(len(d["serie"][k]) != ans or min(d["serie"][k]) <= 0 for k in ("nh", "no", "so")):
            b.err(f"série incomplète : {ans} années attendues")
    elif name == "pesticides-air":
        lieux = d["lieux"]
        b.info["rows"] = len(lieux)
        if len(lieux) < 40:
            b.err(f"{len(lieux)} lieux seulement")
        if len({l["cle"] for l in lieux}) != len(lieux):
            b.err("deux lieux portent la même clé")
        for l in lieux:
            if not en_france(l["lon"], l["lat"]):
                b.err(f"{l['nom']} : position hors de France")
            if len(l["mois"]) != 12 or len(l["sem"]) != 52 or sum(m is not None for m in l["mois"]) < 9:
                b.err(f"{l['nom']} : mois ou semaines manquants")
            v = [x for m in l["mois"] + l["sem"] if m for x in m]
            # le plus fort prélèvement connu approche 300 ng/m³
            if any(not 0 <= x <= 3000 for x in v):
                b.err(f"{l['nom']} : concentration impossible ({max(v)} ng/m³)")
    elif name == "feux":
        check_feux(d, b)
    elif name == "pollens":
        pts, ne, ns = d["points"], len(d["especes"]), d["semaines"]
        niveaux, jours = (base64.b64decode(d[k]) for k in ("niveaux", "jours"))
        n = len(pts)
        b.info["rows"] = n
        if n < 1000:
            b.err(f"{n} fleurs seulement (1 201 attendues)")
        if len(niveaux) != n * ne * ns or len(jours) != n * ne * ns:
            b.err("tableaux incohérents avec le nombre de points")
            return
        if any(not en_france(p[0], p[1]) for p in pts):
            b.err("des points hors de France")
        if max(jours) > 7:
            b.err("plus de sept jours dans une semaine")
        # semaines entièrement passées depuis plus de trois semaines : elles doivent être lues presque partout
        dues = min(ns, max(0, (today() - parse_date(d["debut"])).days // 7 - 3))
        trous = sum(niveaux[p * ne * ns + s] == 255 for p in range(n) for s in range(dues))
        if trous > 0.02 * n * dues:
            b.warn(f"{trous / (n * dues):.0%} des semaines passées restent à lire")
        if dues == ns and max(v for v in niveaux if v != 255) < 60:
            b.err("aucun pollen sur toute une saison")
    elif name == "bruit":
        b.info["rows"] = len(d["departements"].get("route-jour", []))
        for couche in ("route-jour", "route-nuit"):
            if len(d["departements"].get(couche, [])) < 85:
                b.err(f"{couche} : {len(d['departements'].get(couche, []))} départements seulement")
            absents = {"75", "92", "93", "94"} - set(d["departements"].get(couche, []))
            if absents:
                b.err(f"{couche} : {', '.join(sorted(absents))} absents")
        for couche, par in d["km2"].items():
            v = [par[n] for n in sorted(par, key=int)]
            if not v or v[0] <= 0 or any(b2 > a for a, b2 in zip(v, v[1:])):
                b.err(f"{couche} : surfaces absentes ou qui augmentent avec le niveau ({v})")
        for couche in ("route-jour", "route-nuit", "rail-jour", "rail-nuit"):
            for z in range(d["zmin"], d["zmax"] + 1):
                if not any((DATA / "bruit" / couche / str(z)).glob("*/*.pbf")):
                    b.err(f"{couche} : aucune tuile au zoom {z}")
    elif name == "parcs":
        b.info["rows"] = len(d.get("parcs", []))
        if len(d.get("parcs", [])) < 40:
            b.err(f"{len(d.get('parcs', []))} parcs seulement")


def check_feux(d: dict, b: Bilan):
    """L'année de feux, puis les fichiers mensuels (fumée calculée et moyennes des stations)."""
    feux, jours, g = d["feux"], d["jours"], d["grille"]
    b.info["rows"] = len(feux)
    if len(feux) < 20:
        b.err(f"{len(feux)} feux seulement sur douze mois")
    for f in feux:
        if not (41 <= f["lat"] <= 51.5 and -5.5 <= f["lon"] <= 10) or not f["contour"] or not d["seuil_ha"] <= f["ha"] <= 100000:
            b.err(f"feu {f['id']} ({f['commune']}) : position, contour ou surface impossible")
    dates = [j[0] for j in jours]
    if len(dates) < 360 or dates != sorted(set(dates)) or dates[-1] != d["updated"]:
        b.err(f"{len(dates)} jours, ou jours en désordre")
    codes = {s[0] for s in d["stations"]}
    trous = 0
    for mois in sorted({j[:7] for j in dates}):
        p = DATA / "feux" / f"{mois}.json"
        if not p.exists():
            b.err(f"feux/{mois}.json absent")
            continue
        lus = json.loads(p.read_text(encoding="utf-8"))["jours"]
        for date in (x for x in dates if x.startswith(mois)):
            j = lus.get(date)
            if j is None:
                b.err(f"{date} : jour absent de feux/{mois}.json")
                continue
            if j["fumee"] is not None and len(base64.b64decode(j["fumee"])) != g["nl"] * g["nc"]:
                b.err(f"{date} : grille de fumée incomplète")
            if any(not 0 <= v <= 2000 for v in j["pm10"].values()) or not set(j["pm10"]) <= codes:
                b.err(f"{date} : moyenne impossible ou station inconnue")
            trous += j["fumee"] is None or len(j["pm10"]) < 150
    b.info["jours_incomplets"] = trous
    if trous > 20:
        b.warn(f"{trous} jours sans fumée calculée ou avec moins de 150 stations")


def check_dataset(name: str, fix: bool, stale_is_error: bool) -> Bilan:
    spec = SPECS[name]
    rel = f"{name}.json"
    path = DATA / rel
    b = Bilan(name)
    if not path.exists():
        # couche ajoutée récemment : le fichier n'existe qu'après la première collecte
        (b.warn if spec.get("nouveau") else b.err)("fichier absent")
        return b
    try:
        d = json.loads(path.read_text(encoding="utf-8"))
    except (json.JSONDecodeError, UnicodeDecodeError) as exc:
        b.err(f"JSON illisible : {exc}")
        return b
    if not isinstance(d, dict):
        b.err("le fichier n'est pas un objet JSON")
        return b
    missing = [k for k in spec["keys"] if k not in d]
    if missing:
        b.err(f"clés manquantes : {', '.join(missing)}")
        return b

    changed = False
    if "columns" in d and "v" not in d:  # artif, lumiere : colonnes décrites, valeurs par commune dans v
        changed = check_table(d, spec, b, fix, rel)
        if name == "niveau_vie":
            check_niveau_vie(d, b)
    elif name == "no2_sat":
        check_no2(d, b)
    else:
        check_other(name, d, b)

    if "updated" not in d and fix:
        d["updated"] = file_date(rel)
        changed = True
    if changed:
        d.setdefault("controle", {})["date"] = dt.datetime.now(dt.timezone.utc).replace(microsecond=0).isoformat()
        path.write_text(json.dumps(d, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")

    updated = parse_date(d.get("updated"))
    b.info["updated"] = d.get("updated")
    b.info["source"] = d.get("source")
    if updated is None:
        b.warn("pas de date de mise à jour (lancer avec --fix)")
    else:
        age = (today() - updated).days
        b.info["age_jours"] = age
        if updated > today() + dt.timedelta(days=1):
            b.err(f"date de mise à jour dans le futur : {d.get('updated')}")
        elif age > spec["max_age"]:
            msg = f"fichier vieux de {age} jours (attendu : moins de {spec['max_age']}) : la collecte a sans doute échoué"
            (b.err if stale_is_error else b.warn)(msg)
    return b


def check_geo(rel: str, minimum: int) -> Bilan:
    b = Bilan(rel)
    path = DATA / rel
    if not path.exists():
        b.err("fichier absent")
        return b
    try:
        d = json.loads(path.read_text(encoding="utf-8"))
    except (json.JSONDecodeError, UnicodeDecodeError) as exc:
        b.err(f"GeoJSON illisible : {exc}")
        return b
    feats = d.get("features") if isinstance(d, dict) else None
    if d.get("type") != "FeatureCollection" or not isinstance(feats, list):
        b.err("ce n'est pas une FeatureCollection")
        return b
    b.info["rows"] = len(feats)
    if len(feats) < minimum:
        b.err(f"{len(feats)} contours seulement (plancher {minimum})")
    sans = sum(1 for f in feats if not (f.get("geometry") or {}).get("coordinates"))
    if sans:
        b.warn(f"{sans} contours sans géométrie")
    return b


RELEVES = "baignade-releves"  # un fichier par département dans public/data/baignade


def check_releves(stale_is_error: bool) -> Bilan:
    b = Bilan(RELEVES)
    fichiers = sorted((DATA / "baignade").glob("*.json"))
    if not fichiers:
        b.warn("fichiers absents (première collecte à venir)")
        return b
    sites = releves = eleves = 0
    dates = []
    for f in fichiers:
        try:
            d = json.loads(f.read_text(encoding="utf-8"))
            dates.append(parse_date(d["updated"]))
            for cle, s in d["sites"].items():
                sites += 1
                if any(q not in range(5) for q in s["q"].values()):
                    b.err(f"{f.name} {cle} : classement inconnu")
                for jour, ent, esch, statut in [x for saison in s["p"].values() for x in saison]:
                    releves += 1
                    j = parse_date(jour)
                    if j is None or j > today() or statut not in range(4):
                        b.err(f"{f.name} {cle} : prélèvement illisible ({jour}, {statut})")
                    # les laboratoires comptent rarement au-delà de quelques dizaines de milliers de germes
                    eleves += max(abs(ent), abs(esch)) > 100_000
        except (KeyError, TypeError, ValueError, AttributeError) as exc:
            b.err(f"{f.name} illisible : {exc!r}")
    b.info["rows"] = sites
    if sites < 2500:
        b.err(f"{sites} sites seulement (plancher 2500)")
    if releves < 20 * sites:
        b.err(f"{releves} prélèvements seulement pour {sites} sites")
    if eleves:
        b.warn(f"{eleves} prélèvements au-dessus de 100 000 germes")
    dates = [x for x in dates if x]
    if dates:
        b.info["updated"] = min(dates).isoformat()
        age = (today() - min(dates)).days
        if age > MENSUEL:
            (b.err if stale_is_error else b.warn)(f"relevés vieux de {age} jours")
    return b


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--only", help="noms de fichiers séparés par des virgules (sans .json)")
    ap.add_argument("--fix", action="store_true")
    ap.add_argument("--stale-is-error", action="store_true")
    ap.add_argument("--report")
    a = ap.parse_args(argv)

    names = list(SPECS)
    geo = list(GEO)
    if a.only:
        wanted = [x.strip() for x in a.only.split(",") if x.strip()]
        unknown = [x for x in wanted if x not in SPECS and x not in GEO and x != RELEVES]
        if unknown:
            print("inconnu :", ", ".join(unknown), file=sys.stderr)
            return 2
        names = [x for x in names if x in wanted]
        geo = [x for x in geo if x in wanted]
    releves = not a.only or RELEVES in wanted

    bilans = [check_dataset(n, a.fix, a.stale_is_error) for n in names] + [check_geo(g, GEO[g]) for g in geo] + ([check_releves(a.stale_is_error)] if releves else [])
    n_err = 0
    for b in bilans:
        state = "ERREUR" if b.errors else ("attention" if b.warnings else "ok")
        extra = f" · {b.info['rows']} lignes" if "rows" in b.info else ""
        extra += f" · mis à jour {str(b.info.get('updated'))[:10]}" if b.info.get("updated") else ""
        print(f"[{state}] {b.name}{extra}")
        for e in b.errors:
            print(f"    ✗ {e}")
        for w in b.warnings:
            print(f"    ! {w}")
        n_err += len(b.errors)
    if a.report:
        Path(a.report).write_text(
            json.dumps(
                {"date": dt.datetime.now(dt.timezone.utc).replace(microsecond=0).isoformat(), "datasets": {b.name: b.as_dict() for b in bilans}},
                ensure_ascii=False,
                indent=1,
            ),
            encoding="utf-8",
        )
    print(f"\n{len(bilans)} fichiers contrôlés, {n_err} erreur(s).")
    return 1 if n_err else 0


if __name__ == "__main__":
    sys.exit(main())
