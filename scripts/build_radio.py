#!/usr/bin/env python3
"""Construit public/data/radio.json : la radioactivité gamma ambiante mesurée par les balises Téléray.

Source : ASNR, réseau national d'alerte Téléray, jeu « Mesures de la radioactivité gamma ambiante »
(data.gouv.fr, Licence Ouverte 2.0). Un CSV par semaine, du lundi au dimanche : une mesure toutes les dix
minutes et par balise, en nanosieverts par heure (nSv/h), avec son statut de validation.

Pour chaque balise en France : médiane, plus bas et plus haut des mesures valides de la semaine, et une
médiane par tranche de trois heures. S'y ajoute `ciel`, la part estimée des rayons cosmiques : l'ASNR donne 30 à
40 nSv/h au niveau de la mer et 80 à 2 000 m (doc.teleray.asnr.fr), prolongés ici par une exponentielle de
l'altitude (IGN, RGE ALTI). `ciel` est vide quand la balise ne se compare pas aux autres :
- numéro 6000 et plus : une autre série de sondes, surtout sur les sites nucléaires, plus basses que leurs
  voisines. L'ASNR écrit que ses sondes à spectrométrie ne captent pas les rayons cosmiques ; le type de chaque
  balise n'est pas publié, le numéro est notre seul indice ;
- médiane sous 30 nSv/h : moins que les seuls rayons cosmiques.

Altitude et commune ne sont demandées (IGN, geo.api.gouv.fr) que pour une balise nouvelle ou déplacée.
Bibliothèque standard uniquement. Lancé chaque semaine par .github/workflows/data-radio.yml."""
import csv
import io
import json
import math
import re
import sys
import time
import urllib.parse
import urllib.request
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor
from datetime import date, datetime, timezone
from pathlib import Path
from statistics import median

OUT = Path(__file__).resolve().parent.parent / "public" / "data" / "radio.json"
UA = {"User-Agent": "pollutions-plus-data-build"}
JEU = "https://www.data.gouv.fr/api/1/datasets/6a68a0403419b8952afd95bc/"
PAGE = "https://www.data.gouv.fr/datasets/6a68a0403419b8952afd95bc"
SOURCE = "ASNR, réseau Téléray, mesures de la radioactivité gamma ambiante, Licence Ouverte 2.0"
COLONNES = ["code", "nom", "commune", "insee", "lat", "lon", "alt", "med", "min", "max", "n", "valides", "ciel", "serie"]
AUTRE_SERIE = 6000
CIEL_MER, CIEL_2000, PLANCHER = 35, 80, 30  # nSv/h
MIN_VALIDES = 250  # sur un millier : environ deux jours
PAS_H = 3


def lire(url, essais=4):
    for k in range(essais):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=120) as r:
                return r.read()
        except Exception as e:  # réseau : on insiste, puis on s'arrête sans rien écrire
            if k == essais - 1:
                raise
            print("nouvel essai", url, e, file=sys.stderr)
            time.sleep(3 * (k + 1))


def ciel(alt, med):
    """Part cosmique estimée, jamais plus que la mesure."""
    return round(min(CIEL_MER * math.exp(math.log(CIEL_2000 / CIEL_MER) * max(alt, 0) / 2000), med), 1)


def comparable(code, med):
    return int(code) < AUTRE_SERIE and med is not None and med >= PLANCHER


def balises(texte, debut):
    """CSV de la semaine → {code: nom, place, mesures valides, nombre total, série}."""
    lecteur = csv.DictReader(io.StringIO(texte))
    attendues = {"irsnId", "publicName", "validation", "doseRateRaw", "measurementDate", "Longitude", "Latitude"}
    if not attendues <= set(lecteur.fieldnames or []):
        raise RuntimeError(f"colonnes inattendues : {lecteur.fieldnames}")
    t0 = datetime(debut.year, debut.month, debut.day, tzinfo=timezone.utc)
    out = {}
    for r in lecteur:
        b = out.setdefault(r["irsnId"], {"nom": r["publicName"], "n": 0, "v": [], "tranches": defaultdict(list)})
        b["lon"], b["lat"] = float(r["Longitude"]), float(r["Latitude"])
        b["n"] += 1
        if r["validation"] != "valide" or not r["doseRateRaw"]:
            continue
        v = float(r["doseRateRaw"])
        b["v"].append(v)
        heures = (datetime.fromisoformat(r["measurementDate"].replace("Z", "+00:00")) - t0).total_seconds() / 3600
        if 0 <= heures < 168:
            b["tranches"][int(heures // PAS_H)].append(v)
    return out


def lieu(lat, lon):
    """Commune et altitude ; None hors de France."""
    q = urllib.parse.urlencode({"lat": lat, "lon": lon, "fields": "nom,code"})
    c = json.loads(lire(f"https://geo.api.gouv.fr/communes?{q}"))
    if not c:
        return None
    q = urllib.parse.urlencode({"lat": lat, "lon": lon, "resource": "ign_rge_alti_wld", "zonly": "true"})
    z = json.loads(lire(f"https://data.geopf.fr/altimetrie/1.0/calcul/alti/rest/elevation.json?{q}"))["elevations"][0]
    return c[0]["nom"], c[0]["code"], round(z) if z > -1000 else None


def semaine():
    """Dernier fichier hebdomadaire du jeu : (adresse, premier jour, dernier jour)."""
    out = []
    for r in json.loads(lire(JEU))["resources"]:
        m = re.search(r"(\d{4}-\d\d-\d\d)_au_(\d{4}-\d\d-\d\d)", r["title"])
        if m and r["format"] == "csv":
            out.append((m[2], m[1], r["url"]))
    if not out:
        raise RuntimeError("aucun fichier hebdomadaire dans le jeu Téléray")
    fin, debut, url = max(out)
    return url, date.fromisoformat(debut), date.fromisoformat(fin)


def main():
    url, debut, fin = semaine()
    connus = {}
    if OUT.exists():
        d = json.loads(OUT.read_text(encoding="utf-8"))
        for r in d["rows"]:
            g = dict(zip(d["columns"], r))
            connus[g["code"], g["lat"], g["lon"]] = (g["commune"], g["insee"], g["alt"])
    rows, ailleurs = [], []
    liste = sorted(balises(lire(url).decode("utf-8-sig"), debut).items(), key=lambda t: int(t[0]))
    with ThreadPoolExecutor(4) as ex:
        lieux = list(ex.map(lambda t: connus.get((t[0], t[1]["lat"], t[1]["lon"])) or lieu(t[1]["lat"], t[1]["lon"]), liste))
    for (code, b), p in zip(liste, lieux):
        if not p:
            ailleurs.append(b["nom"])
            continue
        commune, insee, alt = p
        v = b["v"] if len(b["v"]) >= MIN_VALIDES else []
        med = round(median(v), 1) if v else None
        c = ciel(alt, med) if alt is not None and comparable(code, med) else None
        serie = [round(median(t)) if v and (t := b["tranches"].get(k)) else None for k in range(168 // PAS_H)]
        rows.append([code, b["nom"], commune, insee, b["lat"], b["lon"], alt, med, min(v, default=None), max(v, default=None), b["n"], len(b["v"]), c, serie])
    if len(rows) < 380:
        raise RuntimeError(f"{len(rows)} balises seulement : fichier incomplet, rien n'est écrit")
    print("hors de France :", ailleurs)
    print("non comparables :", [(r[0], r[1], r[7]) for r in rows if r[12] is None])
    OUT.write_text(
        json.dumps(
            {"source": SOURCE, "url": PAGE, "updated": date.today().isoformat(), "debut": debut.isoformat(), "fin": fin.isoformat(), "pas_h": PAS_H, "columns": COLONNES, "rows": rows},
            ensure_ascii=False, separators=(",", ":"),
        ),
        encoding="utf-8",
    )
    print(OUT, len(rows), "balises", OUT.stat().st_size, "octets")


if __name__ == "__main__":
    main()
