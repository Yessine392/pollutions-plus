#!/usr/bin/env python3
"""Construit public/data/ondes.json : l'exposition aux ondes radio mesurée sur le terrain.

Source : Agence nationale des fréquences (ANFR), Cartoradio (https://www.cartoradio.fr). Des laboratoires
accrédités mesurent, à la demande de particuliers, de communes ou de l'agence, la somme des champs émis par les
antennes (téléphonie, radio, télévision, réseaux…) à un endroit, en volts par mètre (V/m).

L'interface du site donne la place des mesures comprises entre deux niveaux entiers, sans leur valeur : on la
demande donc par tranches de 1 V/m, ce qui suffit à la carte. La fiche d'une mesure donne sa valeur exacte et
l'avis du laboratoire, mais aussi une adresse, parfois celle d'un logement : elle n'est lue qu'à partir de
DETAIL V/m, et seuls le niveau et l'avis en sont gardés. Aucune adresse, aucun numéro de mesure n'est écrit, et
les places sont regroupées par cases de 0,01 degré (environ un kilomètre).

Si une tranche manque ou si le compte ne tombe pas juste, le script s'arrête au lieu de publier un fichier faux.

Bibliothèque standard uniquement. Lancé chaque mois par .github/workflows/data-ondes.yml.
"""
import json
import sys
import time
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from datetime import date, timedelta
from pathlib import Path

OUT = Path(__file__).resolve().parent.parent / "public" / "data" / "ondes.json"
UA = {"User-Agent": "pollutions-plus-data-build"}
API = "https://www.cartoradio.fr/api/v1/mesures"
PAGE = "https://www.cartoradio.fr"
VILLES = "https://geo.api.gouv.fr/communes?fields=nom,centre,population&format=json"
SOURCE = "Agence nationale des fréquences (ANFR), Cartoradio"
JOURS = 1826  # cinq ans
PLAFOND = 200  # au-dessus de toutes les limites légales (87 V/m)
DETAIL = 9  # V/m : au-delà, la valeur exacte et l'avis du laboratoire
HABITANTS = 5000  # villes qui servent à nommer un secteur
# ouest, sud, est, nord
ZONES = {
    "metropole": (-5.5, 41.2, 9.8, 51.3),
    "antilles": (-61.9, 14.3, -60.7, 16.6),
    "guyane": (-54.7, 2.0, -51.5, 6.0),
    "reunion": (55.1, -21.5, 55.9, -20.8),
    "mayotte": (44.9, -13.1, 45.4, -12.5),
}


def lire(url):
    for essai in range(4):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=60) as r:
                return json.load(r)
        except (OSError, ValueError) as e:
            if essai == 3:
                raise RuntimeError(f"lecture impossible : {url}") from e
            time.sleep(3 * (essai + 1))


def tranche(zone, bas, haut):
    """Places des mesures entre deux niveaux entiers : {numéro: (lon, lat)}."""
    q = {"stationsRadioelec": "true", "objetsCom": "false", "anciennete": JOURS, "valeurLimiteMin": bas, "valeurLimiteMax": haut, "format": "geojson", "bbox": ",".join(map(str, ZONES[zone]))}
    d = lire(f"{API}?&{urllib.parse.urlencode(q, safe=',')}")
    if d.get("type") != "FeatureCollection":
        raise RuntimeError(f"{zone}, {bas} à {haut} V/m : réponse inattendue")
    # sans résultat, l'interface oublie la liste au lieu de la rendre vide
    return {f["id"]: tuple(f["geometry"]["coordinates"][:2]) for f in d.get("features") or []}


def niveaux(zone, lire_tranche=tranche):
    """{numéro: (lon, lat, tranche)} ; une valeur pile entre deux tranches sort dans les deux, on garde la haute."""
    toutes = lire_tranche(zone, 0, PLAFOND)
    vues = {}
    for v in range(PLAFOND):
        for i, (lon, lat) in lire_tranche(zone, v, v + 1).items():
            vues[i] = (lon, lat, v)
        # la tranche suivante peut encore reprendre une valeur pile sur la limite
        if len(vues) >= len(toutes) and not any(x[2] == v for x in vues.values()):
            break
    if vues.keys() != toutes.keys():
        raise RuntimeError(f"{zone} : {len(vues)} mesures par tranches pour {len(toutes)} annoncées")
    return vues


def fiche(numero):
    """Niveau exact et avis (True : conforme) d'une mesure ; le reste de la fiche, adresse comprise, est ignoré."""
    d = lire(f"{API}/{numero}")["data"]
    avis = {"true": True, "false": False}.get(str(d["conformite"]).lower())
    return float(d["mesureglobale"]), avis


def cases(mesures):
    """Regroupe [(lon, lat, niveau, avis)] : [lon, lat, mesures, dont 1 V/m et plus, plus forte, dont non conformes]."""
    c = {}
    for lon, lat, v, avis in mesures:
        r = c.setdefault((round(lon, 2), round(lat, 2)), [0, 0, 0, 0])
        r[0] += 1
        r[1] += v >= 1
        r[2] = max(r[2], v)
        r[3] += avis is False
    return [[*k, *r] for k, r in sorted(c.items())]


def main():
    mesures, detail = [], 0
    for zone in ZONES:
        vues = niveaux(zone)
        fortes = [i for i, x in vues.items() if x[2] >= DETAIL]
        # trois demandes à la fois au plus : c'est un petit service public
        with ThreadPoolExecutor(3) as groupe:
            lues = dict(zip(fortes, groupe.map(fiche, fortes)))
        for i, (lon, lat, v) in vues.items():
            exact, avis = lues.get(i, (v, None))
            if not v <= exact <= v + 1:
                raise RuntimeError(f"une mesure de la tranche {v} vaut {exact} V/m")
            mesures.append((lon, lat, round(exact, 2) if i in lues else v, avis))
        detail += len(lues)
        print(f"{zone} : {len(vues)} mesures")
    villes = sorted(([c["nom"], *(round(x, 3) for x in c["centre"]["coordinates"]), c["population"]] for c in lire(VILLES) if (c.get("population") or 0) >= HABITANTS), key=lambda v: -v[3])
    rows = cases(mesures)
    fin = date.today()
    d = {
        "source": SOURCE,
        "url": PAGE,
        "updated": fin.isoformat(),
        "debut": (fin - timedelta(days=JOURS)).isoformat(),
        "detail": DETAIL,
        "n": len(mesures),
        "sous1": sum(m[2] < 1 for m in mesures),
        "sous6": sum(m[2] < 6 for m in mesures),
        "detaillees": detail,
        "non_conformes": sum(m[3] is False for m in mesures),
        "villes": villes,
        "columns": ["lon", "lat", "n", "n1", "max", "nc"],
        "rows": rows,
    }
    OUT.write_text(json.dumps(d, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print({k: v for k, v in d.items() if k not in ("villes", "rows")}, len(villes), "villes", len(rows), "cases", OUT.stat().st_size, "octets")


if __name__ == "__main__":
    sys.exit(main())
