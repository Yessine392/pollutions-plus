#!/usr/bin/env python3
"""Séries longues, année par année, pour montrer les tendances dans le temps.

Chaque partie collecte des mesures réelles et les résume par année (aucune valeur estimée) :

  eau        eau du robinet par commune, depuis 2016 (Hub'Eau qualité de l'eau potable, ARS)
             nitrates (1340), total pesticides (6276), somme de 20 PFAS (8847, depuis 2022)
  rivieres   rivières par station, nitrates depuis 2000, glyphosate depuis 2008 (Hub'Eau v2)
  nappes     eaux souterraines par point d'eau, nitrates depuis 2000 (Hub'Eau, banque ADES)
  air        stations de mesure, moyennes annuelles NO2, PM10, PM2.5, O3 depuis 2021
             (LCSQA, flux E2 horaire). Les années déjà calculées sont reprises du fichier publié.
  industrie  rejets déclarés par établissement depuis 2003 (registre IREP, Géorisques)
  assemble   réunit les parties dans public/data/tendances/

Usage : python scripts/build_tendances.py eau|rivieres|nappes|air|industrie|assemble
Chaque collecte écrit build/tendances/<partie>.json ; « assemble » lit ce dossier.
Bibliothèque standard uniquement."""
from __future__ import annotations

import concurrent.futures as cf
import csv
import datetime as dt
import io
import json
import math
import os
import re
import statistics
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
import zipfile
from collections import defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "public" / "data"
OUT = DATA / "tendances"
BUILD = Path(os.environ.get("TENDANCES_BUILD", ROOT / "build" / "tendances"))
UA = {"User-Agent": "pollutions-plus-data-build"}
HUBEAU = "https://hubeau.eaufrance.fr/api/"
DEPTS = [f"{i:02d}" for i in range(1, 96) if i != 20] + ["2A", "2B", "971", "972", "973", "974", "976"]
TODAY = dt.date.today()
THREADS = int(os.environ.get("TENDANCES_THREADS", "6"))


def log(*a):
    print(*a, flush=True)


def get_bytes(url, tries=5, timeout=180, pause=3):
    for k in range(tries):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=timeout) as r:
                return r.read()
        except urllib.error.HTTPError as e:
            if e.code == 404:
                return None
            if k == tries - 1:
                raise
        except Exception:  # noqa: BLE001
            if k == tries - 1:
                raise
        time.sleep(pause * (k + 1))
    return None


def get_json(url):
    b = get_bytes(url)
    return json.loads(b) if b else None


def write_part(name, payload):
    BUILD.mkdir(parents=True, exist_ok=True)
    p = BUILD / f"{name}.json"
    p.write_text(json.dumps(payload, ensure_ascii=False, separators=(",", ":")))
    log(f"OK {name} -> {p} ({p.stat().st_size // 1024} Ko)")


def hubeau_all(path, params, dmin_key, dmax_key, start: dt.date, end: dt.date):
    """Toutes les lignes d'une requête Hub'Eau ; coupe la période en deux tant qu'elle dépasse
    la profondeur de pagination (20 000 lignes)."""
    base = {**params, dmin_key: start.isoformat(), dmax_key: end.isoformat(), "size": 5000}
    first = get_json(HUBEAU + path + "?" + urllib.parse.urlencode({**base, "page": 1}))
    if not first:
        return []
    count = first.get("count") or 0
    if count > 20000 and (end - start).days > 6:
        mid = start + (end - start) / 2
        return hubeau_all(path, params, dmin_key, dmax_key, start, mid) + hubeau_all(
            path, params, dmin_key, dmax_key, mid + dt.timedelta(days=1), end
        )
    rows = list(first.get("data") or [])
    page = 2
    while len(rows) < count and (page - 1) * 5000 < 20000:
        j = get_json(HUBEAU + path + "?" + urllib.parse.urlencode({**base, "page": page}))
        batch = (j or {}).get("data") or []
        if not batch:
            break
        rows += batch
        page += 1
    return rows


def year_range(y):
    return dt.date(y, 1, 1), min(dt.date(y, 12, 31), TODAY)


def run_pool(fn, jobs):
    out = []
    with cf.ThreadPoolExecutor(THREADS) as ex:
        futs = {ex.submit(fn, *j): j for j in jobs}
        for i, f in enumerate(cf.as_completed(futs), 1):
            try:
                out.append((futs[f], f.result()))
            except Exception as e:  # noqa: BLE001
                log("échec", futs[f], e)
            if i % 100 == 0:
                log(f"  {i}/{len(jobs)}")
    return out


# ── Eau du robinet ────────────────────────────────────────────────────────────

EAU_PARAMS = {"no3": ("1340", 2016), "pest": ("6276", 2016), "pfas": ("8847", 2022)}
EAU_LIMITS = {"no3": 50, "pest": 0.5, "pfas": 0.1}


def part_eau():
    # stat[key][commune][year] = [n, somme, max, n au-dessus de la limite]
    stat = {k: defaultdict(dict) for k in EAU_PARAMS}
    noms = {}

    def job(key, dept, y):
        code, _ = EAU_PARAMS[key]
        a, b = year_range(y)
        return hubeau_all(
            "v1/qualite_eau_potable/resultats_dis",
            {"code_parametre": code, "code_departement": dept, "fields": "code_commune,nom_commune,resultat_numerique"},
            "date_min_prelevement",
            "date_max_prelevement",
            a,
            b,
        )

    jobs = [(k, d, y) for k, (_, y0) in EAU_PARAMS.items() for d in DEPTS for y in range(y0, TODAY.year + 1)]
    log(f"eau : {len(jobs)} requêtes")
    total = 0
    for (key, _dept, y), rows in run_pool(job, jobs):
        lim = EAU_LIMITS[key]
        for r in rows:
            cc, v = r.get("code_commune"), r.get("resultat_numerique")
            if not cc or v is None or v < 0:
                continue
            noms.setdefault(cc, r.get("nom_commune"))
            s = stat[key][cc].setdefault(str(y), [0, 0.0, 0.0, 0])
            s[0] += 1
            s[1] += v
            s[2] = max(s[2], v)
            s[3] += v > lim
            total += 1
    log(f"eau : {total} analyses")
    write_part("eau", {"noms": noms, "stat": {k: dict(v) for k, v in stat.items()}, "debut": {k: y for k, (_, y) in EAU_PARAMS.items()}})


# ── Rivières ──────────────────────────────────────────────────────────────────

RIV_PARAMS = {"no3": ("1340", 2000, 50), "gly": ("1506", 2008, 0.1)}


def part_rivieres():
    stations = {}
    # stat[key][station][year] = [n, somme, max, n quantifiées au-dessus du repère]
    stat = {k: defaultdict(dict) for k in RIV_PARAMS}

    def job(key, dept, y):
        code = RIV_PARAMS[key][0]
        a, b = year_range(y)
        return hubeau_all(
            "v2/qualite_rivieres/analyse_pc",
            {
                "code_parametre": code,
                "code_departement": dept,
                "fields": "code_station,libelle_station,resultat,code_remarque,longitude,latitude",
            },
            "date_debut_prelevement",
            "date_fin_prelevement",
            a,
            b,
        )

    jobs = [(k, d, y) for k, (_, y0, _) in RIV_PARAMS.items() for d in DEPTS for y in range(y0, TODAY.year + 1)]
    log(f"rivières : {len(jobs)} requêtes")
    total = 0
    for (key, dept, y), rows in run_pool(job, jobs):
        ref = RIV_PARAMS[key][2]
        for r in rows:
            st, v = r.get("code_station"), r.get("resultat")
            if not st or v is None or v < 0:
                continue
            if st not in stations and r.get("longitude") is not None:
                stations[st] = [r.get("libelle_station") or st, round(r["longitude"], 5), round(r["latitude"], 5), dept]
            s = stat[key][st].setdefault(str(y), [0, 0.0, 0.0, 0])
            s[0] += 1
            s[1] += v
            s[2] = max(s[2], v)
            s[3] += str(r.get("code_remarque")) == "1" and v > ref
            total += 1
    log(f"rivières : {total} analyses, {len(stations)} stations")
    write_part("rivieres", {"stations": stations, "stat": {k: dict(v) for k, v in stat.items()}, "debut": {k: v[1] for k, v in RIV_PARAMS.items()}})


# ── Nappes ────────────────────────────────────────────────────────────────────


def part_nappes():
    points = {}
    stat = defaultdict(dict)

    def job(y, m):
        a = dt.date(y, m, 1)
        b = (dt.date(y + (m == 12), m % 12 + 1, 1) - dt.timedelta(days=1))
        if a > TODAY:
            return []
        return hubeau_all(
            "v1/qualite_nappes/analyses",
            {
                "code_param": "1340",
                "fields": "bss_id,nom_commune_actuel,code_insee_actuel,num_departement,longitude,latitude,resultat,code_unite",
            },
            "date_debut_prelevement",
            "date_fin_prelevement",
            a,
            min(b, TODAY),
        )

    jobs = [(y, m) for y in range(2000, TODAY.year + 1) for m in range(1, 13)]
    log(f"nappes : {len(jobs)} requêtes")
    total = 0
    for (y, _m), rows in run_pool(job, jobs):
        for r in rows:
            p, v = r.get("bss_id"), r.get("resultat")
            if not p or v is None or v < 0 or str(r.get("code_unite")) not in ("162", "173"):
                continue
            if p not in points and r.get("longitude") is not None:
                points[p] = [
                    r.get("nom_commune_actuel") or "",
                    round(r["longitude"], 5),
                    round(r["latitude"], 5),
                    r.get("num_departement") or "",
                    r.get("code_insee_actuel") or "",
                ]
            s = stat[p].setdefault(str(y), [0, 0.0, 0.0, 0])
            s[0] += 1
            s[1] += v
            s[2] = max(s[2], v)
            s[3] += v > 50
            total += 1
    log(f"nappes : {total} analyses, {len(points)} points")
    write_part("nappes", {"points": points, "stat": {"no3": dict(stat)}, "debut": {"no3": 2000}})


# ── Air ───────────────────────────────────────────────────────────────────────

LCSQA = "https://files.data.gouv.fr/ineris/lcsqa/concentrations-de-polluants-atmospheriques-reglementes/temps-reel/"
AIR_KEYS = {"NO2": "no2", "PM10": "pm10", "PM2.5": "pm25", "PM2,5": "pm25", "O3": "o3"}
AIR_DEBUT = 2021


def air_day(day: dt.date):
    """Somme et nombre d'heures valides par station et polluant pour un jour."""
    raw = get_bytes(f"{LCSQA}{day.year}/FR_E2_{day.isoformat()}.csv", timeout=300)
    if not raw:
        return {}
    text = raw.decode("utf-8", "replace")
    lines = text.split("\n")
    head = [h.replace('"', "").strip() for h in lines[0].split(";")]
    try:
        i_site, i_pol, i_val, i_ok = head.index("code site"), head.index("Polluant"), head.index("valeur"), head.index("validité")
    except ValueError:
        log("en-tête inattendu", day, head)
        return {}
    i_start = head.index("Date de début") if "Date de début" in head else None
    out = {}
    for line in lines[1:]:
        c = line.split(";")
        if len(c) <= max(i_site, i_pol, i_val, i_ok):
            continue
        key = AIR_KEYS.get(c[i_pol].replace('"', ""))
        if not key or c[i_ok].replace('"', "").strip() == "-1":
            continue
        # le fichier d'un jour peut reprendre des heures de la veille : on ne garde que ce jour
        if i_start is not None and not c[i_start].replace('"', "").replace("/", "-").startswith(day.isoformat()):
            continue
        raw_v = c[i_val].replace('"', "").replace(",", ".").strip()
        try:
            v = float(raw_v)
        except ValueError:
            continue
        if v < 0 or v > 2000:
            continue
        s = out.setdefault((c[i_site].replace('"', ""), key), [0, 0.0])
        s[0] += 1
        s[1] += v
    return out


def part_air():
    prev = {}
    p = OUT / "air.json"
    if p.exists():
        prev = json.loads(p.read_text())
    done = {int(y) for y in prev.get("annees_completes", [])}
    years = [y for y in range(AIR_DEBUT, TODAY.year + 1) if y not in done or y >= TODAY.year - 1]
    log("air : années à calculer", years)
    # acc[(site, key, year)] = [heures, somme]
    acc: dict = {}
    days = []
    for y in years:
        d = dt.date(y, 1, 1)
        while d <= min(dt.date(y, 12, 31), TODAY - dt.timedelta(days=1)):
            days.append(d)
            d += dt.timedelta(days=1)
    log(f"air : {len(days)} fichiers journaliers")
    for (day,), res in run_pool(air_day, [(d,) for d in days]):
        for (site, key), (n, s) in res.items():
            a = acc.setdefault((site, key, day.year), [0, 0.0])
            a[0] += n
            a[1] += s
    # séries existantes reprises, années recalculées remplacées
    series = {site: {k: dict(v) for k, v in pol.items()} for site, pol in prev.get("brut", {}).items()}
    for (site, key, y), (n, s) in acc.items():
        series.setdefault(site, {}).setdefault(key, {})[str(y)] = [n, round(s, 1)]
    complete = sorted({*done, *(y for y in years if y < TODAY.year)})
    write_part("air", {"brut": series, "annees_completes": complete})


# ── Industrie (IREP) ──────────────────────────────────────────────────────────

IREP_DEBUT = 2003
# Plafonds par établissement et par an (kg), bien au-dessus des plus gros émetteurs français connus :
# au-delà, c'est une erreur d'unité ou de saisie dans la déclaration.
PLAFOND_SITE = {"co2": 5e10, "nox": 1e8, "so2": 1e8, "cov": 1e7, "metaux": 1e6}


def part_industrie():
    sys.path.insert(0, str(Path(__file__).resolve().parent))
    from build_industrie import KEYS, coords, norm, num, read_csv  # noqa: PLC0415

    sites = {}
    # stat[site][key][year] = kg
    stat: dict = defaultdict(lambda: defaultdict(dict))
    nsites = {}
    for y in range(IREP_DEBUT, TODAY.year + 1):
        data = get_bytes(f"https://files.georisques.fr/irep/{y}.zip", tries=8, timeout=600, pause=20)
        if not data:
            log("IREP absent :", y)
            continue
        z = zipfile.ZipFile(io.BytesIO(data))
        names = z.namelist()
        try:
            etabs = read_csv(z, next(n for n in names if "etablissement" in n.lower() and n.lower().endswith(".csv")))
            ems = read_csv(z, next(n for n in names if "emission" in n.lower() and n.lower().endswith(".csv")))
        except StopIteration:
            log("IREP : fichiers attendus absents", y, names)
            continue
        for r in etabs:
            ident = r.get("identifiant")
            if not ident:
                continue
            pt = coords(r)
            cp = (r.get("code_postal") or "").strip()
            meta = sites.get(ident, {})
            sites[ident] = {
                "nom": (r.get("nom_etablissement") or meta.get("nom") or "").title()[:80],
                "commune": (r.get("commune") or meta.get("commune") or "").title(),
                "cp": cp or meta.get("cp", ""),
                "pt": pt or meta.get("pt"),
            }
        declarants = set()
        sans_cle = set()  # libellés non reconnus, pour voir dans le journal un polluant renommé
        for r in ems:
            ay = r.get("annee_emission")
            if ay and ay.isdigit() and int(ay) != y:
                continue
            ident = r.get("identifiant")
            q = num(r.get("quantite"))
            if not ident or q is None or q <= 0:
                continue
            if norm(r.get("unite", "kg_an")).startswith("t"):
                q *= 1000
            milieu = norm(r.get("milieu"))
            m = "air" if "air" in milieu else "eau" if "eau" in milieu else "sol" if "sol" in milieu else None
            pol = (r.get("polluant") or "").strip()
            declarants.add(ident)
            if not any(re.search(pat, pol, re.I) for pat, _ in KEYS.values()):
                sans_cle.add(pol)
            for key, (pat, mil) in KEYS.items():
                if (mil is None or mil == m) and re.search(pat, pol, re.I):
                    s = stat[ident][key]
                    s[str(y)] = s.get(str(y), 0) + q
        nsites[str(y)] = len(declarants)
        log(f"IREP {y} : {len(declarants)} établissements déclarants")
        for key in PLAFOND_SITE:
            if not any(str(y) in d.get(key, {}) for d in stat.values()):
                log(f"IREP {y} : aucune valeur pour {key} ; libellés non reconnus : {sorted(p for p in sans_cle if re.search('soufre|SO|azote|carbon|COV|m.tau', p))}")
    out_sites = {k: [v["nom"], v["commune"], v["cp"], *(v["pt"] or (None, None))] for k, v in sites.items() if k in stat}
    write_part(
        "industrie",
        {
            "sites": out_sites,
            "stat": {s: {k: {y: round(q) for y, q in ys.items()} for k, ys in d.items()} for s, d in stat.items()},
            "declarants": nsites,
        },
    )


# ── Assemblage ────────────────────────────────────────────────────────────────


class Locator:
    """Commune (et donc département) la plus proche d'un point, d'après les centres de eau.json."""

    def __init__(self):
        eau = json.loads((DATA / "eau.json").read_text())
        self.grid = defaultdict(list)
        for r in eau["rows"]:
            code, lon, lat = r[0], r[2], r[3]
            self.grid[(int(lon * 5), int(lat * 5))].append((lon, lat, code))

    def commune(self, lon, lat):
        if lon is None or lat is None:
            return None
        gx, gy = int(lon * 5), int(lat * 5)
        best = None
        for dx in (-1, 0, 1):
            for dy in (-1, 0, 1):
                for x, y, code in self.grid.get((gx + dx, gy + dy), ()):
                    d = (x - lon) ** 2 + ((y - lat) * 1.5) ** 2
                    if best is None or d < best[0]:
                        best = (d, code)
        return best[1] if best else None


def dep_of(insee: str) -> str:
    return insee[:3] if insee.startswith("97") else insee[:2]


def dep_of_cp(cp: str) -> str | None:
    cp = (cp or "").strip()
    if len(cp) != 5 or not cp.isdigit():
        return None
    if cp.startswith("97"):
        return cp[:3]
    if cp.startswith("20"):
        return "2A" if int(cp) < 20200 else "2B"
    return cp[:2]


def r1(x, k=1):
    return None if x is None else round(x, k)


def median(xs):
    return statistics.median(xs) if xs else None


def years_of(d0):
    return list(range(d0, TODAY.year + 1))


def perennes(series_by_station: dict, years: list[int], share=0.6):
    """Stations mesurées au moins `share` des années : un réseau stable rend la tendance comparable."""
    need = max(3, math.ceil(share * len(years)))
    return {s for s, ys in series_by_station.items() if sum(str(y) in ys for y in years) >= need}


def pics_isoles(stat: dict) -> list[tuple]:
    """Déclarations IREP d'une seule année qui pèsent sur le total du pays sans rien qui les annonce ni les suive.
    Écartée si elle dépasse 3 % du total national de l'année ET
      - 10 fois la médiane et chacune des deux années déclarées voisines du même site, ou
      - pour un site déclaré moins de quatre fois, 10 fois ses autres années s'il en a, et tout ce que
        déclarent cette année-là les sites suivis. Jamais la dernière année : un nouveau déclarant n'a pas
        encore d'historique, rien ne permet de trancher.
    Renvoie [(site, polluant, année, kg, médiane des autres années ou None)]."""
    out = []
    for k in PLAFOND_SITE:
        total, record = defaultdict(float), defaultdict(float)
        derniere = max((y for d in stat.values() for y in d.get(k, {})), default="")
        for d in stat.values():
            ys = d.get(k, {})
            for y, q in ys.items():
                total[y] += q
                if len(ys) >= 4:
                    record[y] = max(record[y], q)
        for sid, d in stat.items():
            ys = d.get(k, {})
            for y, q in ys.items():
                if q <= 0.03 * total[y]:
                    continue
                autres = [v for yy, v in ys.items() if yy != y and v > 0]
                if len(autres) >= 3:
                    avant = [int(a) for a in ys if int(a) < int(y)]
                    apres = [int(a) for a in ys if int(a) > int(y)]
                    voisines = [ys[str(a)] for a in ([max(avant)] if avant else []) + ([min(apres)] if apres else [])]
                    isole = q > 10 * max([median(autres), *voisines])
                else:
                    isole = y != derniere and 0 < record[y] < q and (not autres or q > 10 * median(autres))
                if isole:
                    out.append((sid, k, int(y), q, round(median(autres)) if autres else None))
    return out


NOTES = {
    "pest": "Le saut de 2021 vient en grande partie de nouvelles recherches : des produits de dégradation du chlorothalonil "
    "et du S-métolachlore, présents depuis longtemps, sont analysés de plus en plus systématiquement depuis.",
    "pfas": "Les premières années, les PFAS n'étaient recherchés que là où une pollution était soupçonnée : elles "
    "surreprésentent les communes touchées. La recherche s'est élargie depuis et elle est obligatoire partout depuis janvier 2026.",
}


def assemble():
    parts = {}
    for name in ("eau", "rivieres", "nappes", "air", "industrie"):
        p = BUILD / f"{name}.json"
        if p.exists():
            parts[name] = json.loads(p.read_text())
        else:
            log("partie absente :", name)
    absentes = sorted({"eau", "rivieres", "nappes", "air", "industrie"} - set(parts))
    if absentes:
        # publier sans une partie effacerait ses courbes du site : on garde le fichier précédent
        raise SystemExit(f"assemblage refusé, collecte en échec : {', '.join(absentes)}")
    terr = json.loads((DATA / "territoires.json").read_text())
    dep_reg = {d: v.get("reg") for d, v in terr["dep"].items()}
    noms_dep = {d: v["nom"] for d, v in terr["dep"].items()}
    noms_reg = {r: v["nom"] for r, v in terr["reg"].items()}
    loc = Locator()
    partiel = TODAY.year if TODAY < dt.date(TODAY.year, 12, 31) else None

    def zones(dep):
        z = ["FR"]
        if dep:
            z.append(f"d{dep}")
            if dep_reg.get(dep):
                z.append(f"r{dep_reg[dep]}")
        return z

    ecartees = []  # déclarations IREP écartées (erreurs de saisie manifestes)
    indic = {}  # clé -> {meta, years, zones: {zone: [valeurs]}, n: {zone: [effectifs]}}
    per_dep = defaultdict(lambda: {"communes": {}, "rivieres": {}, "nappes": {}, "air": {}, "industrie": {}})

    def put(key, meta, years, values_by_zone, n_by_zone):
        if not values_by_zone.get("FR") or not any(v is not None for v in values_by_zone["FR"]):
            log("indicateur sans données, ignoré :", key)
            return
        indic[key] = {
            **meta,
            "annees": years,
            "zones": {z: [r1(v, meta.get("dec", 1)) for v in vals] for z, vals in values_by_zone.items()},
            "n": n_by_zone,
        }

    # Eau du robinet : moyenne des communes, part des communes au-dessus de la limite
    if "eau" in parts:
        e = parts["eau"]
        for key, label, unit, dec in (
            ("no3", "Nitrates dans l'eau du robinet", "mg/L", 1),
            ("pest", "Pesticides dans l'eau du robinet", "µg/L", 3),
            ("pfas", "PFAS dans l'eau du robinet", "µg/L", 3),
        ):
            years = years_of(e["debut"][key])
            means = defaultdict(lambda: defaultdict(list))
            over = defaultdict(lambda: defaultdict(lambda: [0, 0]))
            for cc, ys in e["stat"].get(key, {}).items():
                dep = dep_of(cc)
                rec = per_dep[dep]["communes"].setdefault(cc, {})
                rec[key] = [[r1(ys[str(y)][1] / ys[str(y)][0], dec), r1(ys[str(y)][2], dec)] if str(y) in ys else None for y in years]
                for y in years:
                    s = ys.get(str(y))
                    if not s:
                        continue
                    for z in zones(dep):
                        means[z][y].append(s[1] / s[0])
                        o = over[z][y]
                        o[0] += 1
                        o[1] += s[3] > 0
            zs = sorted(means)
            if key == "no3":
                put(
                    "robinet_no3",
                    {"label": label, "court": "Nitrates (robinet)", "unite": unit, "milieu": "robinet", "repere": 50, "dec": 1,
                     "def": "moyenne, sur les communes analysées, de la concentration moyenne de l'année"},
                    years,
                    {z: [statistics.fmean(means[z][y]) if means[z][y] else None for y in years] for z in zs},
                    {z: [len(means[z][y]) for y in years] for z in zs},
                )
            put(
                f"robinet_{key}_part",
                {"label": f"{label} : communes au-dessus de la limite", "court": f"{label.split(' dans')[0]} (robinet) > limite",
                 "unite": "%", "milieu": "robinet", "dec": 1, "limite": EAU_LIMITS[key],
                 "def": f"part des communes analysées où au moins une analyse a dépassé {str(EAU_LIMITS[key]).replace('.', ',')} {unit}",
                 **({"note": NOTES[key]} if key in NOTES else {})},
                years,
                {z: [100 * over[z][y][1] / over[z][y][0] if over[z][y][0] else None for y in years] for z in zs},
                {z: [over[z][y][0] for y in years] for z in zs},
            )

    # Rivières et nappes : médiane des stations « pérennes »
    def stations_part(name, key, ikey, meta, stations, dep_idx, extra_label):
        p = parts[name]
        years = years_of(p["debut"][key])
        stat = p["stat"].get(key, {})
        keep = perennes(stat, years)
        vals = defaultdict(lambda: defaultdict(list))
        allv = defaultdict(lambda: defaultdict(list))
        over = defaultdict(lambda: defaultdict(lambda: [0, 0]))
        for st, ys in stat.items():
            info = stations.get(st)
            if not info:
                continue
            dep = info[dep_idx] or None
            if not dep:
                cc = loc.commune(info[1], info[2])
                dep = dep_of(cc) if cc else None
            if dep and sum(1 for y in years if str(y) in ys) >= 5:
                rec = per_dep[dep][extra_label].setdefault(st, {"nom": info[0], "lon": info[1], "lat": info[2]})
                dec = 1 if key == "no3" else 3
                rec[key] = [[r1(ys[str(y)][1] / ys[str(y)][0], dec), r1(ys[str(y)][2], dec), ys[str(y)][0]] if str(y) in ys else None for y in years]
            for y in years:
                s = ys.get(str(y))
                if not s:
                    continue
                for z in zones(dep):
                    allv[z][y].append(s[1] / s[0])
                    if st in keep:
                        vals[z][y].append(s[1] / s[0])
                    o = over[z][y]
                    o[0] += s[0]
                    o[1] += s[3]
        zs = sorted(allv)
        if meta.get("part"):
            put(ikey, meta, years, {z: [100 * over[z][y][1] / over[z][y][0] if over[z][y][0] else None for y in years] for z in zs},
                {z: [over[z][y][0] for y in years] for z in zs})
            return
        out, n = {}, {}
        for z in zs:
            # moins de 3 stations pérennes dans la zone : on prend toutes les stations
            stable = sum(1 for y in years if len(vals[z][y]) >= 3) >= len(years) // 2
            src = vals[z] if stable else allv[z]
            out[z] = [median(src[y]) if src[y] else None for y in years]
            n[z] = [len(src[y]) for y in years]
        put(ikey, meta, years, out, n)

    if "rivieres" in parts:
        st = parts["rivieres"]["stations"]
        stations_part("rivieres", "no3", "riv_no3",
                      {"label": "Nitrates dans les rivières", "court": "Nitrates (rivières)", "unite": "mg/L", "milieu": "rivieres", "repere": 50, "dec": 1,
                       "def": "médiane des concentrations moyennes annuelles des stations suivies au moins 6 années sur 10"},
                      st, 3, "rivieres")
        stations_part("rivieres", "gly", "riv_gly_part",
                      {"label": "Glyphosate dans les rivières : analyses au-dessus de 0,1 µg/L", "court": "Glyphosate (rivières) > 0,1 µg/L",
                       "unite": "%", "milieu": "rivieres", "dec": 1, "part": True,
                       "def": "part des analyses où le glyphosate est quantifié au-dessus de 0,1 µg/L"},
                      st, 3, "rivieres")
    if "nappes" in parts:
        stations_part("nappes", "no3", "nap_no3",
                      {"label": "Nitrates dans les nappes souterraines", "court": "Nitrates (nappes)", "unite": "mg/L", "milieu": "nappes", "repere": 50, "dec": 1,
                       "def": "médiane des concentrations moyennes annuelles des points d'eau suivis au moins 6 années sur 10"},
                      parts["nappes"]["points"], 3, "nappes")

    # Air : moyenne des stations dont l'année est couverte à 75 % au moins
    if "air" in parts:
        stations = {r[0]: r for r in json.loads((DATA / "stations.json").read_text())["rows"]}
        brut = parts["air"]["brut"]
        years = years_of(AIR_DEBUT)
        for key, label, court, repere in (
            ("no2", "Dioxyde d'azote dans l'air", "NO₂ (air)", 10),
            ("pm10", "Particules PM10 dans l'air", "PM10 (air)", 15),
            ("pm25", "Particules fines PM2.5 dans l'air", "PM2.5 (air)", 5),
            ("o3", "Ozone dans l'air", "Ozone (air)", None),
        ):
            vals = defaultdict(lambda: defaultdict(list))
            for site, pols in brut.items():
                ys = pols.get(key)
                info = stations.get(site)
                if not ys or not info:
                    continue
                cc = loc.commune(info[4], info[5])
                dep = dep_of(cc) if cc else None
                serie = []
                for y in years:
                    s = ys.get(str(y))
                    hours = (dt.date(y, 12, 31) - dt.date(y, 1, 1)).days * 24 + 24 if y < TODAY.year else (TODAY - dt.date(y, 1, 1)).days * 24
                    ok = s and hours and s[0] >= 0.75 * hours
                    serie.append(r1(s[1] / s[0]) if ok else None)
                    if ok:
                        for z in zones(dep):
                            vals[z][y].append(s[1] / s[0])
                if dep and any(v is not None for v in serie):
                    rec = per_dep[dep]["air"].setdefault(site, {"nom": info[1], "commune": info[2], "zone": info[3], "lon": info[4], "lat": info[5]})
                    rec[key] = serie
            zs = sorted(vals)
            put(
                f"air_{key}",
                {"label": label, "court": court, "unite": "µg/m³", "milieu": "air", "dec": 1, **({"repere": repere, "repere_label": "recommandation OMS"} if repere else {}),
                 "def": "moyenne des moyennes annuelles des stations de mesure dont l'année est couverte à 75 % au moins"},
                years,
                {z: [statistics.fmean(vals[z][y]) if vals[z][y] else None for y in years] for z in zs},
                {z: [len(vals[z][y]) for y in years] for z in zs},
            )
        # fichier cache de l'air (reprise des années complètes au prochain passage)
        OUT.mkdir(parents=True, exist_ok=True)
        (OUT / "air.json").write_text(json.dumps({"source": "LCSQA, flux E2 (mesures horaires des AASQA), Licence Ouverte 2.0",
                                                  "annees_completes": parts["air"]["annees_completes"], "brut": brut}, separators=(",", ":")))

    # Industrie : total déclaré (tonnes) par zone
    if "industrie" in parts:
        ind = parts["industrie"]
        # fiches : seulement les établissements de la carte (dernier millésime), les totaux comptent tout le monde
        actuels = {r[0] for r in json.loads((DATA / "industrie.json").read_text())["rows"]}
        years = [y for y in range(IREP_DEBUT, TODAY.year + 1) if str(y) in ind["declarants"]]
        # Erreurs de saisie à la source : une déclaration 50 fois au-dessus des autres années du même
        # établissement (ou plus de 50 Mt de CO₂ pour un seul site, le double du plus gros émetteur
        # français) fausserait tous les totaux. Elle est écartée des courbes et listée dans le fichier.
        for sid, d in ind["stat"].items():
            for k, ys in d.items():
                for y, q in list(ys.items()):
                    autres = [v for yy, v in ys.items() if yy != y and v > 0]
                    ref = median(autres) if len(autres) >= 3 else None
                    if q > PLAFOND_SITE.get(k, 1e12) or (ref and q > 50 * ref and q > 1e6):
                        nom = (ind["sites"].get(sid) or ["?"])[0]
                        log(f"IREP écarté : {nom} ({sid}) {k} {y} = {q:.0f} kg (médiane des autres années {ref})")
                        ecartees.append([sid, nom, k, int(y), q, None if ref is None else round(ref)])
                        del ys[y]
        for sid, k, y, q, ref in pics_isoles(ind["stat"]):
            nom = (ind["sites"].get(sid) or ["?"])[0]
            log(f"IREP pic écarté : {nom} ({sid}) {k} {y} = {q:.0f} kg (autres années : {ref})")
            ecartees.append([sid, nom, k, y, q, ref])
            del ind["stat"][sid][k][str(y)]
        tot = defaultdict(lambda: defaultdict(lambda: defaultdict(float)))
        cnt = defaultdict(lambda: defaultdict(lambda: defaultdict(set)))
        for sid, d in ind["stat"].items():
            meta = ind["sites"].get(sid)
            if not meta:
                continue
            nom, commune, cp, lon, lat = meta
            cc = loc.commune(lon, lat) if lon is not None else None
            dep = dep_of(cc) if cc else dep_of_cp(cp)
            if dep and sid in actuels:
                per_dep[dep]["industrie"][sid] = {
                    "nom": nom, "commune": commune, "lon": lon, "lat": lat,
                    **{k: [ys.get(str(y)) for y in years] for k, ys in d.items()},
                }
            for k, ys in d.items():
                for y in years:
                    q = ys.get(str(y))
                    if q:
                        for z in zones(dep):
                            tot[k][z][y] += q / 1000
                            cnt[k][z][y].add(sid)
        for key, label, court in (
            ("co2", "CO₂ rejeté par les industriels", "CO₂ (industrie)"),
            ("nox", "Oxydes d'azote rejetés par les industriels", "NOx (industrie)"),
            ("so2", "Oxydes de soufre rejetés par les industriels", "SO₂ (industrie)"),
            # PM10 (une dizaine de déclarants) et ammoniac (élevages ajoutés en 2013) : nombre de
            # déclarants trop changeant pour une tendance, gardés seulement dans les fiches des sites
            ("cov", "Composés organiques volatils rejetés", "COV (industrie)"),
            ("metaux", "Métaux lourds rejetés (air, eau, sol)", "Métaux (industrie)"),
        ):
            zs = sorted(tot[key])
            put(
                f"ind_{key}",
                {"label": label, "court": court, "unite": "t/an", "milieu": "industrie", "dec": 1 if key == "metaux" else 0,
                 "def": "somme des quantités déclarées par les établissements au registre IREP",
                 "note": "Seuls les rejets au-dessus des seuils de déclaration sont déclarés : une baisse peut venir d'une fermeture ou d'un passage sous le seuil."},
                years,
                {z: [tot[key][z][y] if cnt[key][z][y] else None for y in years] for z in zs},
                {z: [len(cnt[key][z][y]) for y in years] for z in zs},
            )

    OUT.mkdir(parents=True, exist_ok=True)
    (OUT / "dep").mkdir(exist_ok=True)
    payload = {
        "source": "Hub'Eau (ARS, agences de l'eau, OFB, BRGM), LCSQA, IREP (Géorisques) ; Licence Ouverte 2.0",
        "updated": dt.datetime.now(dt.timezone.utc).replace(microsecond=0).isoformat(),
        "annee_partielle": partiel,
        "noms": {**{f"d{k}": v for k, v in noms_dep.items()}, **{f"r{k}": v for k, v in noms_reg.items()}, "FR": "France"},
        "indicateurs": indic,
        "ecartees": ecartees,
    }
    (OUT / "france.json").write_text(json.dumps(payload, ensure_ascii=False, separators=(",", ":")))
    log(f"france.json : {len(indic)} indicateurs, {(OUT / 'france.json').stat().st_size // 1024} Ko")
    years_meta = {k: v["annees"] for k, v in indic.items()}
    eau_years = {k: years_of(y) for k, y in parts.get("eau", {}).get("debut", {}).items()}
    riv_years = {k: years_of(y) for k, y in parts.get("rivieres", {}).get("debut", {}).items()}
    for dep, d in per_dep.items():
        if not re.fullmatch(r"\d{2}|2[AB]|97\d", dep):
            continue
        body = {
            "dep": dep,
            "annee_partielle": partiel,
            "annees": {"eau": eau_years, "rivieres": riv_years, "nappes": {"no3": years_of(2000)}, "air": years_of(AIR_DEBUT),
                       "industrie": years_meta.get("ind_co2", [])},
            **d,
        }
        (OUT / "dep" / f"{dep}.json").write_text(json.dumps(body, ensure_ascii=False, separators=(",", ":")))
    log(f"{len(per_dep)} fichiers départementaux")


if __name__ == "__main__":
    what = sys.argv[1] if len(sys.argv) > 1 else ""
    fns = {"eau": part_eau, "rivieres": part_rivieres, "nappes": part_nappes, "air": part_air, "industrie": part_industrie, "assemble": assemble}
    if what not in fns:
        raise SystemExit(__doc__)
    fns[what]()
