#!/usr/bin/env python3
"""Construit public/data/navires.json : ce que les navires rejettent dans l'air au-dessus des eaux françaises
de métropole, maille par maille (0,1 degré, environ 8 km sur 11).

Source : EMEP/CEIP, inventaire européen spatialisé, secteur G (navigation), CC BY 4.0,
https://www.ceip.at/the-emep-grid/gridded-emissions. Chaque fichier donne des tonnes par maille et par an.

Ce sont des ESTIMATIONS tirées du trafic et des carburants, pas des mesures. Deux limites à redire partout :
  - la place des routes ne change pas d'une année à l'autre : les années récentes reprennent la carte de 2019,
    multipliée par un facteur par mer. D'où `annee_routes`, vérifiée ici, et des évolutions par mer seulement ;
  - seules les lignes de mer (ATL, NOS, MED) sont comptées : la navigation nationale est rangée avec les pays.

Les eaux françaises viennent de scripts/navires_eaux.json (voir navires_eaux.py).
Bibliothèque standard uniquement. Lancé par .github/workflows/data-navires.yml.
Un dossier donné en argument sert de cache pour les archives (30 Mo chacune).
"""
import io
import json
import re
import sys
import time
import urllib.request
import zipfile
from datetime import date
from pathlib import Path

RACINE = Path(__file__).resolve().parent.parent
OUT = RACINE / "public" / "data" / "navires.json"
EAUX = RACINE / "scripts" / "navires_eaux.json"
PAGE = "https://www.ceip.at/the-emep-grid/gridded-emissions/"
POLLUANTS = {"nox": ("nox", "NOx"), "sox": ("sox", "SOx"), "pm25": ("pm25", "PM2_5")}
PREMIERE = 2015
ROUTES = 2019
MERS = ("ATL", "NOS", "MED")
UA = {"User-Agent": "Mozilla/5.0 (compatible; data-build)"}
PART_MIN = 0.45  # une maille surtout hors de nos eaux compte dans les totaux mais n'est pas dessinée


def lire(url, essais=4):
    for i in range(essais):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=300) as r:
                return r.read()
        except OSError:
            if i == essais - 1:
                raise
            time.sleep(10 * (i + 1))


def adresses(page, nom):
    """Dernière édition publiée : { année: adresse de l'archive }"""
    html = lire(PAGE + page).decode("utf-8", "replace")
    trouve = {}
    for url, edition, annee in re.findall(rf'(https://webdab01[^"]*/gridding(\d{{4}})/(\d{{4}})/{nom}_\d{{4}}_GRID_\d{{4}}\.zip[^"]*)"', html):
        trouve.setdefault(int(edition), {})[int(annee)] = url
    if not trouve:
        raise SystemExit(f"aucune archive trouvée pour {nom}")
    return max(trouve), trouve[max(trouve)]


def grille(url, cache):
    """{ (x, y): tonnes } pour les navires en mer, et la mer de l'inventaire de chaque maille"""
    f = cache / re.search(r"([^/]+\.zip)", url).group(1) if cache else None
    brut = f.read_bytes() if f and f.exists() else lire(url)
    if f and not f.exists():
        f.write_bytes(brut)
    archive = zipfile.ZipFile(io.BytesIO(brut))
    nom = next(n for n in archive.namelist() if "_G_Shipping_" in n)
    t = {}
    for ligne in io.TextIOWrapper(archive.open(nom), "utf-8"):
        if ligne[:3] not in MERS:
            continue
        c = ligne.split(";")
        lon, lat = float(c[4]), float(c[5])
        if -10.5 < lon < 11 and 40.5 < lat < 52.5:
            cle = (round(lon * 10 - 0.5), round(lat * 10 - 0.5))
            t.setdefault(c[0], {})[cle] = t.get(c[0], {}).get(cle, 0) + float(c[7])
    if set(t) != set(MERS):
        raise SystemExit(f"mers manquantes dans {nom} : {sorted(t)}")
    return t


def memes_routes(a, b):
    """Une grille est-elle l'autre, à un facteur près par mer ?"""
    for m in MERS:
        r = sorted(a[m][k] / v for k, v in b[m].items() if v > 0.05 and k in a[m])
        if r[len(r) * 99 // 100] - r[len(r) // 100] > 0.01 * r[len(r) // 2]:
            return False
    return True


def main():
    cache = Path(sys.argv[1]) if len(sys.argv) > 1 else None
    eaux = json.loads(EAUX.read_text(encoding="utf-8"))
    part = {(x, y): (p, m) for x, y, p, m in eaux["mailles"]}
    liens = {k: adresses(*v) for k, v in POLLUANTS.items()}
    edition = liens["nox"][0]
    annee = min(max(v[1]) for v in liens.values())
    annees = list(range(PREMIERE, annee + 1))

    serie = {k: [[] for _ in range(3)] for k in ("nox", "sox")}
    dernier, reperes = {}, {}
    for k in POLLUANTS:
        for a in annees if k in serie else [annee]:
            g = grille(liens[k][1][a], cache)
            if k == "nox" and a in (ROUTES, annee):
                reperes[a] = g
            tout = {}
            for m in g.values():
                for c, t in m.items():
                    tout[c] = tout.get(c, 0) + t
            if a == annee:
                dernier[k] = tout
            if k in serie:
                for m in range(3):
                    serie[k][m].append(round(sum(t * part[c][0] for c, t in tout.items() if c in part and part[c][1] == m)))
            print(k, a, round(sum(t * part[c][0] for c, t in tout.items() if c in part)), "t")

    def tonnes(k, c):
        t = dernier[k].get(c, 0)
        return round(t, 2 if t < 10 else 1)

    rows = [[*c, p, m, *(tonnes(k, c) for k in POLLUANTS)] for c, (p, m) in sorted(part.items()) if p > PART_MIN]
    sortie = {
        "source": f"EMEP/CEIP {edition}, émissions spatialisées de la navigation (CC BY 4.0) ; eaux françaises d'après Marine Regions (CC BY 4.0)",
        "url": "https://www.ceip.at/the-emep-grid/gridded-emissions",
        "updated": date.today().isoformat(),
        "annee": annee,
        "annee_routes": ROUTES if memes_routes(reperes[annee], reperes[ROUTES]) else annee,
        "annees": annees,
        "mers": ["Manche et mer du Nord", "Atlantique", "Méditerranée"],
        "serie": serie,
        "pm25": round(sum(t * part[c][0] for c, t in dernier["pm25"].items() if c in part)),
        "limite": eaux["limite"],
        "columns": ["x", "y", "part", "mer", *POLLUANTS],
        "rows": rows,
    }
    OUT.write_text(json.dumps(sortie, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
    print(len(rows), "mailles,", OUT.stat().st_size // 1024, "Ko, routes de", sortie["annee_routes"])


if __name__ == "__main__":
    main()
