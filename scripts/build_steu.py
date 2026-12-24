#!/usr/bin/env python3
"""Construit public/data/steu.json : les stations d'épuration urbaines et la conformité de leurs rejets.

Source : ministère chargé de l'écologie, portail de l'assainissement collectif (base ERU / ROSEAU),
https://assainissement.developpement-durable.gouv.fr/pages/data/basededonneesteu.php. L'export du
portail (CSV séparé par « | », 169 colonnes) est demandé bassin par bassin pour les deux derniers
millésimes publiés. Dictionnaire : pages/data/dictionnaire_donnees_export.php.

Pour chaque station en service : place, taille (équivalents-habitants, EH), charge reçue, milieu de
rejet, et l'avis annuel de l'État sur deux points :
  - équipement : la station a-t-elle les traitements que la réglementation lui impose ?
  - performance : l'eau rejetée a-t-elle respecté les limites de l'année ?
« Oui », « Non », ou rien quand l'État ne s'est pas prononcé : une case vide n'est jamais comptée
comme conforme. Le portail prévient que les données des stations de moins de 2 000 EH sont bien moins
fiables : elles sont comptées (`petites`), pas publiées une par une.
Depuis 2023 l'indicateur est la conformité réglementaire (toutes les prescriptions) ; avant, la
conformité nationale : les années antérieures ne sont donc pas reprises.

Bibliothèque standard uniquement. Lancé par .github/workflows/data-steu.yml.
"""
import csv
import io
import json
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

OUT = Path(__file__).resolve().parent.parent / "public" / "data" / "steu.json"
SITE = "https://assainissement.developpement-durable.gouv.fr"
SOURCE = "Ministère chargé de l'écologie, portail de l'assainissement collectif (base ERU)"
UA = {"User-Agent": "pollutions-plus-data-build"}
ABERRANT = 10  # charge reçue de plus de dix fois la taille de la station : erreur de saisie, écartée
TAILLE_MIN = 2000  # EH
PREMIERE = 2023  # première année de la conformité réglementaire

csv.field_size_limit(1 << 24)

COLONNES = {
    "code": "Code du STEU",
    "nom": "Nom du STEU",
    "insee": "Code INSEE commune implantation",
    "commune": "Commune implantation",
    "dep": "Numéro département",
    "lat": "Latitude du STEU (WGS84)",
    "lon": "Longitude du STEU (WGS84)",
    "capacite": "Capacité nominale en EH",
    "charge": "Charge maximale entrante (EH)",
    "equip": "Conformité réglementaire équipement STEU",
    "perf": "Conformité globale STEU réglementaire performances",
    "dbo": "Conformité réglementaire STEU perf DBO",
    "dco": "Conformité réglementaire STEU perf DCO",
    "azote": "Conformité réglementaire STEU perf NGL",
    "phosphore": "Conformité réglementaire STEU perf PT",
    "cause": "Cause de non conformité",
    "milieu": "Type du milieu du rejet",
    "cours": "Nom du bassin versant",
    "rlat": "Latitude du rejet (WGS84)",
    "rlon": "Longitude du rejet (WGS84)",
    "collecte": "Conformité collecte réglementaire agglo",
}


def plat(s):
    s = unicodedata.normalize("NFD", (s or "").lstrip("\ufeff")).encode("ascii", "ignore").decode()
    return re.sub(r"[^a-z0-9]+", " ", s.lower()).strip()


def post(chemin, champs, essais=5):
    corps = urllib.parse.urlencode(champs).encode()
    for i in range(essais):
        try:
            with urllib.request.urlopen(urllib.request.Request(SITE + chemin, corps, UA), timeout=150) as r:
                return r.read().decode("utf-8", "replace")
        except Exception as e:
            print(f"{chemin} {champs.get('bassin', '')} {champs['annee']} : {e}", file=sys.stderr)
            if i == essais - 1:
                raise
            time.sleep(3 * (i + 1))


def bassins(annee):
    return [b["nameBassin"] for b in json.loads(post("/controllers/GetBassinHandler.php", {"annee": annee}))]


def export(annee, bassin):
    return post(
        "/controllers/GetDataExportSteuHandler.php",
        {"bassin": bassin, "region": "ALL", "annee": annee, "format": "csv", "tranche": "ALL", "departement": "ALL", "confEquip": "ALL", "confPerf": "ALL"},
    )


def lignes(texte):
    """CSV du portail → dictionnaires. Une colonne attendue absente arrête tout : pas de fichier faux."""
    lecteur = csv.reader(io.StringIO(texte), delimiter="|")
    entete = [plat(c) for c in next(lecteur)]
    place = {}
    for cle, nom in COLONNES.items():
        if plat(nom) not in entete:
            raise RuntimeError(f"colonne « {nom} » introuvable parmi {entete}")
        place[cle] = entete.index(plat(nom))  # quelques noms sont répétés : la première
    etat = next((i for i, c in enumerate(entete) if c.startswith("etat du steu")), None)
    if etat is None:
        raise RuntimeError("colonne « Etat du STEU » introuvable")
    for r in lecteur:
        if len(r) > max(etat, *place.values()):
            yield {**{c: r[i].strip() for c, i in place.items()}, "etat": r[etat].strip()}


def nombre(s):
    try:
        return float((s or "").replace(",", ".").replace(" ", ""))
    except ValueError:
        return None


def avis(s):
    return {"oui": 1, "non": 0}.get(plat(s))


def ranger(brut):
    """Une ligne par station en service ; l'export répète une station par système de collecte."""
    out = {}
    for r in brut:
        if plat(r["etat"]) != "en service" or not r["code"] or r["code"] in out:
            continue
        out[r["code"]] = r
    return out


def collecte(annee):
    noms = bassins(annee)
    with ThreadPoolExecutor(3) as ex:
        textes = list(ex.map(lambda b: export(annee, b), noms))
    brut = []
    for b, t in zip(noms, textes):
        n = list(lignes(t))
        print(annee, b, len(t), "octets", len(n), "lignes")
        if not n:
            raise RuntimeError(f"bassin {b} vide en {annee}")
        brut += n
    return brut


def resume(brut, st):
    print("lignes", len(brut), "en service", len(st), "états", Counter(r["etat"] for r in brut).most_common(8))
    for c in ("equip", "perf", "dbo", "dco", "azote", "phosphore", "collecte", "milieu", "cause"):
        print(c, Counter(r[c] for r in st.values()).most_common(12))
    for nom, a, b in (("< 200", 0, 200), ("200-2000", 200, 2e3), ("2000-10000", 2e3, 1e4), ("10000-100000", 1e4, 1e5), (">= 100000", 1e5, 1e12)):
        g = [r for r in st.values() if a <= (nombre(r["capacite"]) or 0) < b]
        print(nom, len(g), "EH", round(sum(nombre(r["capacite"]) or 0 for r in g)), "perf", Counter(r["perf"] for r in g), "equip", Counter(r["equip"] for r in g))
    print("sans place", sum(nombre(r["lat"]) is None or nombre(r["lon"]) is None for r in st.values()))


def main():
    fin = date.today().year
    for annee in range(fin, PREMIERE - 1, -1):  # dernier millésime publié
        try:
            if bassins(annee):
                break
        except Exception as e:  # année pas encore publiée
            print(annee, e, file=sys.stderr)
    brut = collecte(annee)
    st = ranger(brut)
    resume(brut, st)
    avant = ranger(collecte(annee - 1)) if annee > PREMIERE else {}
    lignes_out, sans_place, petites, ecartes = [], 0, 0, []
    for code, r in sorted(st.items()):
        if (nombre(r["capacite"]) or 0) < TAILLE_MIN:
            petites += 1
            continue
        lat, lon = nombre(r["lat"]), nombre(r["lon"])
        if not lat or not lon:
            sans_place += 1
            continue
        capacite, charge = round(nombre(r["capacite"]) or 0) or None, round(nombre(r["charge"]) or 0) or None
        if capacite and charge and charge > ABERRANT * capacite:
            print("charge écartée :", r["nom"], charge, "pour", capacite)
            ecartes.append([code, charge])
            charge = None
        rl, ro = nombre(r["rlat"]), nombre(r["rlon"])
        rejet = [round(rl, 4), round(ro, 4)] if rl and ro else None
        lignes_out.append(
            [
                code, r["nom"], r["commune"], r["insee"], round(lat, 5), round(lon, 5),
                capacite, charge,
                avis(r["equip"]), avis(r["perf"]), avis(avant[code]["perf"]) if code in avant else None,
                avis(r["dbo"]), avis(r["dco"]), avis(r["azote"]), avis(r["phosphore"]), avis(r["collecte"]),
                r["cause"], r["milieu"], r["cours"], rejet,
            ]
        )
    if len(lignes_out) < 3500 or petites < 12000:
        raise RuntimeError(f"{len(lignes_out)} stations seulement : export incomplet, rien n'est écrit")
    OUT.write_text(
        json.dumps(
            {
                "source": SOURCE, "url": SITE + "/pages/data/basededonneesteu.php", "annee": annee,
                "updated": date.today().isoformat(), "petites": petites, "sans_place": sans_place, "charges_ecartees": ecartes,
                "columns": ["code", "nom", "commune", "insee", "lat", "lon", "capacite", "charge", "equip", "perf", "perf_avant",
                             "dbo", "dco", "azote", "phosphore", "collecte", "cause", "milieu", "cours", "rejet"],
                "rows": lignes_out,
            },
            ensure_ascii=False, separators=(",", ":"),
        ),
        encoding="utf-8",
    )
    print(OUT, len(lignes_out), "stations", OUT.stat().st_size, "octets")


if __name__ == "__main__":
    main()
