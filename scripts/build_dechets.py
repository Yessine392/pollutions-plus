#!/usr/bin/env python3
"""Construit public/data/dechets.json : les décharges (méthane déclaré) et les incinérateurs (CO2 déclaré).

Source : Géorisques, registre des émissions polluantes (IREP), où les grandes installations déclarent leurs
rejets chaque année depuis 2003. Le site propose les données site par site par l'interface de sa page de
recherche (webappReport/ws/irep) ; les fichiers annuels de files.georisques.fr, qui portent aussi les
tonnages de déchets reçus, n'étaient pas joignables en décembre 2026. Le registre des installations classées
donne, pour le même numéro AIOT, une position plus sûre et la liste des activités autorisées.

- Décharge : site qui a publié du méthane dans l'air et dont l'activité est le stockage de déchets
  (secteur 5.(d) du registre européen, ou rubrique 2760 ou 3540 des installations classées).
- Incinérateur : secteur 5.(b), avec un CO2 publié la dernière année. Les stations d'épuration et les
  cimenteries du même secteur sont écartées par leur code d'activité.

Un site ne publie une quantité qu'au-dessus d'un seuil : 100 tonnes de méthane par an. En dessous, il est
marqué 0 (« sous le seuil ») ; null veut dire qu'il n'a rien déclaré cette année-là.

Bibliothèque standard uniquement. Lancé par .github/workflows/data-dechets.yml.
"""
import json
import math
import statistics
import sys
import time
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from datetime import date
from pathlib import Path

DATA = Path(__file__).resolve().parent.parent / "public" / "data"
OUT = DATA / "dechets.json"
IREP = "https://www.georisques.gouv.fr/webappReport/ws/irep/"
ICPE = "https://georisques.gouv.fr/api/v1/installations_classees?page_size=10&codeAIOT="
COMMUNES = "https://geo.api.gouv.fr/communes?fields=code,nom,centre&format=json"
UA = {"User-Agent": "data-build"}
PREMIERE = 2003
SECTEURS = ("5.(a)", "5.(b)", "5.(c)", "5.(d)")  # déchets : dangereux, incinération, élimination, décharges
STOCKAGE = {"2760", "3540"}
PAS_INCINERATEUR = {"36", "37", "23"}  # eau potable, épuration, ciment
SEUIL_CH4 = 100  # tonnes par an
ABERRANT = {"ch4": 8, "co2": 4}  # fois la médiane des autres années
LOIN = 8  # km du centre de la commune : la position publiée est fausse
VOISINS = 2  # km : deux déclarations pour une même décharge, réunies
ANNEES_PERIODE = 5


def lire(url, essais=5):
    for i in range(essais):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=60) as r:
                return json.load(r)
        except Exception as e:
            print(url, e, file=sys.stderr)
            if i == essais - 1:
                raise
            time.sleep(2 * (i + 1))


def nombre(s):
    try:
        return float(s)
    except (TypeError, ValueError):
        return None


# --- positions -----------------------------------------------------------------------------------------------
def conique(x, y, n, c, xs, ys, e, lon0):
    """Projection conique de Lambert à l'envers : mètres → degrés sur son ellipsoïde."""
    r, g = math.hypot(x - xs, y - ys), math.atan2(x - xs, ys - y)
    iso = -math.log(r / c) / n
    lat = 2 * math.atan(math.exp(iso)) - math.pi / 2
    for _ in range(12):
        s = e * math.sin(lat)
        lat = 2 * math.atan(((1 + s) / (1 - s)) ** (e / 2) * math.exp(iso)) - math.pi / 2
    return lon0 + math.degrees(g / n), math.degrees(lat)


def lambert93(x, y):
    return conique(x, y, 0.7256077650, 11754255.426, 700000, 12655612.050, 0.08181919106, 3)


def lambert2(x, y):
    """Lambert II étendu, sur l'ancien système français (NTF) → WGS84."""
    lon, lat = (math.radians(v) for v in conique(x, y, 0.7289686274, 11745793.39, 600000, 8199695.768, 0.08248325676, 2.33722917))
    a, e2 = 6378249.2, 0.08248325676**2
    v = a / math.sqrt(1 - e2 * math.sin(lat) ** 2)
    X = v * math.cos(lat) * math.cos(lon) - 168
    Y = v * math.cos(lat) * math.sin(lon) - 60
    Z = v * (1 - e2) * math.sin(lat) + 320
    a, e2 = 6378137.0, 0.00669438
    p, lat = math.hypot(X, Y), math.atan2(Z, math.hypot(X, Y) * (1 - e2))
    for _ in range(6):
        v = a / math.sqrt(1 - e2 * math.sin(lat) ** 2)
        lat = math.atan2(Z + e2 * v * math.sin(lat), p)
    return math.degrees(math.atan2(Y, X)), math.degrees(lat)


def degres(x, y):
    """Le registre mêle trois systèmes de coordonnées, sans dire lequel."""
    if x is None or y is None or (not x and not y):
        return None
    if abs(x) <= 180 and abs(y) <= 90:
        return x, y
    return lambert93(x, y) if y > 6e6 else lambert2(x, y)


def km(a, b):
    return 111.2 * math.hypot((a[0] - b[0]) * math.cos(math.radians((a[1] + b[1]) / 2)), a[1] - b[1])


def placer(positions, centre):
    """Première position plausible, sinon le centre de la commune : (position, est-ce le centre ?)."""
    for p in positions:
        if p and (centre is None or km(p, centre) <= LOIN):
            return p, 0
    return centre, 1


# --- rejets --------------------------------------------------------------------------------------------------
def rejets_air(emission):
    """Séries publiées dans l'air, en tonnes par an ; 0 : sous le seuil de déclaration."""
    out = {"ch4": {}, "co2": {}, "bio": {}}
    for milieu in emission["datas"]:
        if milieu["libelleRejet"] != "Air":
            continue
        for p in milieu["rejets"]:
            d = p["description"]
            k = "ch4" if "(CH4)" in d else "co2" if "CO2) total" in d else "bio" if "CO2" in d and "d'origine biomasse" in d else None
            if not k:
                continue
            for a in p["datas"]:
                v = nombre(a["quantite"])
                if v:
                    out[k][int(a["annee"])] = v if p["unite"].startswith("t") else v / 1000
                elif "seuil" in str(a["quantite"]):
                    out[k].setdefault(int(a["annee"]), 0)
    return out


def nettoyer(serie, facteur):
    """Retire les années invraisemblables : très loin de toutes les autres, et de leurs voisines aussi."""
    publiees = {a: v for a, v in sorted(serie.items()) if v}
    ans, ecartees = list(publiees), []
    for i, a in enumerate(ans):
        autres = [v for b, v in publiees.items() if b != a]
        voisines = [publiees[b] for b in ans[max(0, i - 1) : i + 2] if b != a]
        if len(autres) > 2 and publiees[a] > facteur * statistics.median(autres) and publiees[a] > 5 * max(voisines):
            ecartees.append((a, publiees[a]))
    for a, _ in ecartees:
        del serie[a]
    return ecartees


def reunir(sites):
    """Une décharge change parfois d'exploitant, donc de numéro : les déclarations voisines sont additionnées."""
    out = []
    for s in sorted(sites, key=lambda s: -sum(s["ch4"].values())):
        m = next((m for m in out if km(m["pos"], s["pos"]) < VOISINS), None)
        if not m:
            out.append({**s, "ch4": dict(s["ch4"]), "reunis": []})
            continue
        for a, v in s["ch4"].items():
            m["ch4"][a] = m["ch4"].get(a, 0) + v
        m["reunis"].append([s["id"], s["nom"]])
    return out


def periodes(annee):
    return [[annee - ANNEES_PERIODE * k + 1, annee - ANNEES_PERIODE * (k - 1)] for k in (4, 3, 2, 1)]


# --- collecte ------------------------------------------------------------------------------------------------
def collecter():
    fin = date.today().year
    demandes = [(a, s) for a in range(PREMIERE, fin + 1) for s in SECTEURS]
    with ThreadPoolExecutor(5) as ex:
        listes = list(ex.map(lambda q: lire(f"{IREP}etablissement/search?start=0&size=2000&annee={q[0]}&codesSecteurEPRTR={urllib.parse.quote(q[1])}"), demandes))
        etabs = {e["idEtab"]: e for r in listes for e in r["datas"]}
        ids = list(etabs)
        print(len(ids), "établissements du secteur des déchets")
        fiches = list(ex.map(lambda i: lire(f"{IREP}etablissement/{i}"), ids))
        emissions = list(ex.map(lambda i: lire(f"{IREP}etablissement/{i}/emission"), ids))
    sites = []
    for i, f, e in zip(ids, fiches, emissions):
        r = rejets_air(e)
        if any(r["ch4"].values()) or (f["codeeprtr"] == "5.(b)" and any(r["co2"].values())):
            sites.append({"id": f["codegidic"], "nom": f["nom"].strip(), "insee": str(etabs[i]["codeCommune"] or ""), "commune": (etabs[i]["nomCommune"] or "").strip(), "secteur": f["codeeprtr"], "ape": f["codeape"] or "", "irep": degres(nombre(f["x"]), nombre(f["y"])), **r})
    with ThreadPoolExecutor(5) as ex:
        for s, r in zip(sites, ex.map(lambda s: lire(ICPE + s["id"])["data"], sites)):
            s["rubriques"] = {str(x.get("numeroRubrique")) for d in r for x in d.get("rubriques") or []}
            s["icpe"] = next(((d["longitude"], d["latitude"]) for d in r if d.get("longitude") and d.get("latitude")), None)
    return sites


def construire(sites, communes):
    centres = {c["code"]: tuple(c["centre"]["coordinates"]) for c in communes if c.get("centre")}
    noms = {c["code"]: c["nom"] for c in communes}
    decharges, fours, ecartees = [], [], []
    par_an = {}
    for s in sites:
        if s["secteur"] == "5.(b)" and s["ape"][:2] not in PAS_INCINERATEUR:
            for a, v in s["co2"].items():
                par_an[a] = par_an.get(a, 0) + (v > 0)
    # la dernière année publiée : celle où les déclarations sont arrivées en nombre
    annee = max(a for a, n in par_an.items() if n >= 0.7 * max(par_an.values()))
    for s in sites:
        s["pos"], s["centre"] = placer([s["icpe"], s["irep"]], centres.get(s["insee"]))
        if not s["pos"]:
            print("sans position :", s["nom"], s["insee"], file=sys.stderr)
            continue
        s["commune"] = noms.get(s["insee"]) or s["commune"]  # code d'arrondissement ou de commune fusionnée
        four = s["secteur"] == "5.(b)" and s["ape"][:2] not in PAS_INCINERATEUR
        if any(s["ch4"].values()) and (s["secteur"] == "5.(d)" or s["rubriques"] & STOCKAGE):
            ecartees += [[s["id"], s["nom"], "ch4", a, round(v)] for a, v in nettoyer(s["ch4"], ABERRANT["ch4"])]
            decharges.append(s)
        elif four:
            ecartees += [[s["id"], s["nom"], "co2", a, round(v)] for a, v in nettoyer(s["co2"], ABERRANT["co2"])]
            if s["co2"].get(annee):
                fours.append(s)
    annees = list(range(PREMIERE, annee + 1))
    p = periodes(annee)
    decharges = [d for d in reunir(decharges) if sum(d["ch4"].get(a, 0) for a in range(p[0][0], annee + 1))]
    fours.sort(key=lambda s: -s["co2"][annee])

    def serie(d):
        return [None if d.get(a) is None else round(d[a]) for a in annees]

    def ligne(s, sorte):
        four = sorte == "i"
        return [s["id"], sorte, s["nom"], s["commune"], s["insee"], round(s["pos"][0], 5), round(s["pos"][1], 5), s["centre"], None if four else serie(s["ch4"]), serie(s["co2"]) if four else None, serie(s["bio"]) if four else None, s.get("reunis") or []]

    metropole = [d for d in decharges if not d["insee"].startswith("97")]
    return {
        "source": "Géorisques, registre des émissions polluantes (IREP)",
        "url": "https://www.georisques.gouv.fr/risques/registre-des-emissions-polluantes",
        "updated": date.today().isoformat(),
        "annee": annee,
        "annees": annees,
        "periodes": p,
        "seuil_ch4": SEUIL_CH4,
        # métropole seulement, comme les images de la carte
        "ch4_france": [round(sum(d["ch4"].get(a, 0) for d in metropole)) for a in annees],
        "ecartees": ecartees,
        "columns": ["id", "sorte", "nom", "commune", "insee", "lon", "lat", "centre_commune", "ch4", "co2", "bio", "reunis"],
        "rows": [ligne(d, "d") for d in decharges] + [ligne(f, "i") for f in fours],
    }


def main():
    d = construire(collecter(), lire(COMMUNES))
    n = {k: sum(r[1] == k for r in d["rows"]) for k in "di"}
    print(d["annee"], n, "écartées", d["ecartees"], "au centre de la commune", sum(r[7] for r in d["rows"]))
    if n["d"] < 220 or n["i"] < 90:
        raise RuntimeError(f"{n} sites seulement : collecte incomplète, rien n'est écrit")
    OUT.write_text(json.dumps(d, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(OUT, OUT.stat().st_size, "octets")


if __name__ == "__main__":
    main()
