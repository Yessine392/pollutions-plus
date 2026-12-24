#!/usr/bin/env python3
"""Construit public/data/atmo.json : l'indice ATMO officiel de toute la France, par mailles d'environ 12 km.

Source : « Indice de la qualité de l'air quotidien par commune » (Atmo France et les associations régionales
agréées, ODbL), lu dans l'API tabulaire de data.gouv.fr : une ligne par zone et par jour, d'aujourd'hui à
après-demain. Une zone est une commune ou, dans plusieurs régions, une intercommunalité (EPCI) : l'indice
de l'EPCI vaut alors pour toutes ses communes (liste : geo.api.gouv.fr).

La carte n'a pas besoin des 35 000 communes : chaque maille garde, polluant par polluant, la classe de sa
commune médiane. Une journée n'est gardée que si presque toutes les régions l'ont publiée. L'indice exact d'une commune reste demandé à la source quand on ouvre sa fiche (/api/atmo).

Les pages sont triées par identifiant et le compte est vérifié : une collecte incomplète ne remplace rien.

Bibliothèque standard uniquement. Lancé chaque jour par .github/workflows/data-atmo.yml.
"""
import datetime as dt
import json
import math
import statistics
import sys
import time
import urllib.request
from collections import Counter, defaultdict
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from zoneinfo import ZoneInfo

OUT = Path(__file__).resolve().parent.parent / "public" / "data" / "atmo.json"
UA = {"User-Agent": "pollutions-plus-data-build", "Accept": "application/json"}
RESSOURCE = "d2b9e8e6-8b0b-4bb6-9851-b4fa2efc8201"  # même ressource que src/lib/atmo.ts
API = f"https://tabular-api.data.gouv.fr/api/resources/{RESSOURCE}/data/"
GEO = "https://geo.api.gouv.fr/communes?fields=code,centre,codeEpci,codeDepartement&format=json"
DEPS = "https://geo.api.gouv.fr/departements?fields=nom,code"
SOURCE = "Atmo France et associations agréées de surveillance de la qualité de l'air (AASQA), indice ATMO, ODbL"
PAGE = 200
POLLUANTS = ("no2", "o3", "pm10", "pm25", "so2")  # ordre des chiffres dans « mailles »
# Largeur d'une maille, en fraction du monde Mercator : 12 km à la latitude 46,5° N
PAS = 12 / (40075.017 * math.cos(math.radians(46.5)))
MIN_COMMUNES = 25_000  # en dessous, trop de régions manquent pour montrer une carte de France


def lire(url: str, essais: int = 5):
    for i in range(essais):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=60) as r:
                return json.load(r)
        except (OSError, ValueError) as e:
            if i == essais - 1:
                raise
            print(f"  nouvel essai ({e})", file=sys.stderr)
            time.sleep(3 * (i + 1))


def lignes() -> list[dict]:
    """Toutes les lignes de la ressource ; erreur si le compte n'y est pas."""
    page = lambda n: lire(f"{API}?page={n}&page_size={PAGE}&__id__sort=asc")
    premiere = page(1)
    total = premiere["meta"]["total"]
    with ThreadPoolExecutor(3) as ex:
        suite = list(ex.map(page, range(2, math.ceil(total / PAGE) + 1)))
    vues = {r["__id"]: r for p in [premiere, *suite] for r in p["data"]}
    if len(vues) != total:
        raise SystemExit(f"collecte incomplète : {len(vues)} lignes sur {total}")
    return list(vues.values())


def classe(v) -> int:
    """Classe de 1 (bon) à 6 (extrêmement mauvais) ; 0 si absente (0) ou hors échelle (7, événement)."""
    try:
        n = int(v)
    except (TypeError, ValueError):
        return 0
    return n if 1 <= n <= 6 else 0


def par_commune(rows: list[dict], communes: list[dict]) -> dict[str, dict[str, tuple[int, ...]]]:
    """date → code commune → (indice, no2, o3, pm10, pm25, so2). Une ligne communale prime sur celle de l'EPCI."""
    zones: dict[str, dict[str, tuple[int, ...]]] = defaultdict(dict)
    for r in rows:
        c = tuple(classe(r.get(f"code_{p}")) for p in ("qual", *POLLUANTS))
        if c[0]:
            zones[str(r["date_ech"])[:10]][str(r["code_zone"])] = c
    out = {}
    for date, z in zones.items():
        jour = {}
        for c in communes:
            v = z.get(c["code"]) or z.get(c.get("codeEpci") or "")
            if v:
                jour[c["code"]] = v
        out[date] = jour
    return out


def mercator(lon: float, lat: float) -> tuple[float, float]:
    return (lon + 180) / 360, (1 - math.log(math.tan(math.pi / 4 + math.radians(lat) / 2)) / math.pi) / 2


RANG = PAS * math.sqrt(3) / 2  # écart entre deux rangées


def centre(i: int, j: int) -> tuple[float, float]:
    return (i + 0.5 * (j & 1)) * PAS, j * RANG


def maille(x: float, y: float) -> tuple[int, int]:
    """Hexagone (pointe en haut, rangées impaires décalées) qui contient un point : le centre le plus proche."""
    j0 = round(y / RANG)
    cand = [(round(x / PAS - 0.5 * (j & 1)), j) for j in (j0 - 1, j0, j0 + 1)]
    return min(cand, key=lambda c: math.dist(centre(*c), (x, y)))


def voisines(i: int, j: int) -> list[tuple[int, int]]:
    d = j & 1
    return [(i - 1, j), (i + 1, j), (i - 1 + d, j - 1), (i + d, j - 1), (i - 1 + d, j + 1), (i + d, j + 1)]


def repartir(communes: list[dict]) -> dict[tuple[int, int], list[str]]:
    """maille → communes. Une maille sans centre de commune mais entourée de terres prend la commune la plus proche."""
    pts = {c["code"]: mercator(*c["centre"]["coordinates"]) for c in communes if c.get("centre")}
    m: dict[tuple[int, int], list[str]] = defaultdict(list)
    for code, p in pts.items():
        m[maille(*p)].append(code)
    trous = {v for k in m for v in voisines(*k) if v not in m}
    for t in trous:
        autour = [c for v in voisines(*t) for c in m.get(v, []) if v not in trous]
        if sum(v in m and v not in trous for v in voisines(*t)) >= 5:
            m[t] = [min(autour, key=lambda c: math.dist(pts[c], centre(*t)))]
    return dict(m)


def resumer(date: str, jour: dict[str, tuple[int, ...]], mailles, communes: dict[str, dict], deps: dict[str, str]) -> dict:
    """Une journée : comptes par classe et par polluant, départements les plus touchés, classes des mailles."""
    classes = Counter(v[0] for v in jour.values())
    texte = []
    for codes in mailles.values():
        vals = [jour[c] for c in codes if c in jour]
        texte.append("".join(str(statistics.median_high([v[k] for v in vals]) if vals else 0) for k in range(1, 6)))
    pire = max(classes, default=0)
    lieux = []
    if pire >= 3:
        touches = defaultdict(list)
        for c, v in jour.items():
            if v[0] >= 3:
                touches[communes[c]["codeDepartement"]].append(c)
        for dep, cs in touches.items():
            haut = max(jour[c][0] for c in cs)
            cs = [c for c in cs if jour[c][0] == haut]
            resp = Counter(p for c in cs for p, v in zip(POLLUANTS, jour[c][1:]) if v == haut)
            # la commune du milieu, pour planter l'étiquette là où cela se passe
            xs = sorted(cs, key=lambda c: communes[c]["centre"]["coordinates"][0])
            lon, lat = communes[xs[len(xs) // 2]]["centre"]["coordinates"]
            lieux.append({"nom": deps.get(dep, dep), "classe": haut, "communes": len(cs), "polluant": resp.most_common(1)[0][0] if resp else None, "lon": round(lon, 3), "lat": round(lat, 3)})
        lieux.sort(key=lambda x: (-x["classe"], -x["communes"]))
    return {
        "date": date,
        "communes": len(jour),
        "classes": [classes.get(k, 0) for k in range(1, 7)],
        "polluants": {p: sum(v[k] >= 2 for v in jour.values()) for k, p in enumerate(POLLUANTS, 1)},
        "lieux": lieux[:4],
        "mailles": "".join(texte),
    }


def main() -> None:
    # le jour de Paris : la collecte de nuit passe avant minuit UTC, quand il est déjà demain en France
    aujourdhui = dt.datetime.now(ZoneInfo("Europe/Paris")).date().isoformat()
    communes = [c for c in lire(GEO) if c.get("centre")]
    deps = {d["code"]: d["nom"] for d in lire(DEPS)}
    jours = {d: v for d, v in par_commune(lignes(), communes).items() if d >= aujourdhui and len(v) >= MIN_COMMUNES}
    if not jours:
        # le matin, des régions entières manquent encore : la dernière journée complète reste en ligne, datée ;
        # si cela dure, le contrôle de fraîcheur de check_data.py le signale
        print(f"aucune journée à partir du {aujourdhui} ne couvre {MIN_COMMUNES} communes : fichier inchangé")
        return
    mailles = dict(sorted(repartir(communes).items(), key=lambda kv: (kv[0][1], kv[0][0])))
    par_code = {c["code"]: c for c in communes}
    out = {
        "source": SOURCE,
        "updated": aujourdhui,
        "total": len(communes),
        "pas": PAS,
        "cases": [n for k in mailles for n in k],
        "jours": [resumer(d, jours[d], mailles, par_code, deps) for d in sorted(jours)],
    }
    OUT.write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    for j in out["jours"]:
        print(f"{j['date']} : {j['communes']} communes sur {len(communes)}, classes {j['classes']}")
    print(f"{OUT.name} : {len(mailles)} mailles, {OUT.stat().st_size // 1024} Ko")


if __name__ == "__main__":
    main()
