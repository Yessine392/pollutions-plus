#!/usr/bin/env python3
"""Construit public/data/air_annuel.json : moyenne annuelle de NO₂, PM10 et PM2,5 de chaque station
de mesure officielle, année par année depuis 2021.

Source : LCSQA / AASQA, flux E2 (« temps réel ») publié chaque jour sur files.data.gouv.fr, un CSV
par jour (~11 Mo) : https://files.data.gouv.fr/ineris/lcsqa/concentrations-de-polluants-atmospheriques-reglementes/temps-reel/AAAA/
Licence Ouverte 2.0. Ce sont les mesures horaires transmises au fil de l'eau : elles peuvent
différer légèrement des bilans validés publiés plus tard par les AASQA. On le dit sur le site.

Méthode : moyenne pondérée par la durée de chaque mesure (horaire, parfois journalière pour les
particules), mesures invalides écartées (validité -1), doublons d'une même heure ignorés.
Une moyenne n'est publiée que si la station couvre au moins 75 % de l'année (règle européenne).
Les coordonnées viennent de stations.json (stations en service) : une station fermée depuis
n'apparaît pas.

Le calcul d'une année télécharge ~4 Go : le script garde les années déjà calculées et ne fait
que les années complètes manquantes. Bibliothèque standard uniquement."""
import csv
import datetime as dt
import io
import json
import os
import sys
import time
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

BASE = "https://files.data.gouv.fr/ineris/lcsqa/concentrations-de-polluants-atmospheriques-reglementes/temps-reel/"
DATA = Path(__file__).resolve().parent.parent / "public" / "data"
OUT = DATA / "air_annuel.json"
UA = {"User-Agent": "pollutions-plus-data-build"}
FIRST = 2021  # premier dossier annuel du flux E2 actuel
POLS = {"NO2": "no2", "PM10": "pm10", "PM2.5": "pm25", "PM2,5": "pm25"}
KEYS = ["no2", "pm10", "pm25"]
COVER = 0.75


def get(url, tries=4):
    for k in range(tries):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=300) as r:
                return r.read()
        except urllib.error.HTTPError as exc:
            if exc.code == 404:
                return None
            if k == tries - 1:
                raise
        except Exception:  # noqa: BLE001
            if k == tries - 1:
                raise
        time.sleep(5 * (k + 1))


def parse_day(text):
    """Agrégats d'un fichier journalier : {(site, polluant): [somme v·h, heures, nom]}."""
    out = {}
    rd = csv.reader(io.StringIO(text), delimiter=";")
    head = [h.strip().strip('"') for h in next(rd, [])]
    try:
        i_deb, i_site, i_pol = head.index("Date de début"), head.index("code site"), head.index("Polluant")
        i_val, i_ok = head.index("valeur"), head.index("validité")
    except ValueError:
        raise RuntimeError(f"en-tête inattendu : {head}")
    i_fin = head.index("Date de fin") if "Date de fin" in head else None  # absente : mesure horaire
    i_unit = head.index("unité de mesure") if "unité de mesure" in head else None
    seen = set()
    for c in rd:
        if len(c) <= max(i_val, i_ok):
            continue
        key = POLS.get(c[i_pol].strip())
        if not key or c[i_ok].strip() == "-1":
            continue
        raw = c[i_val].strip().replace(",", ".")
        if not raw:
            continue
        try:
            v = float(raw)
            d0 = dt.datetime.strptime(c[i_deb].strip()[:19], "%Y/%m/%d %H:%M:%S")
            d1 = dt.datetime.strptime(c[i_fin].strip()[:19], "%Y/%m/%d %H:%M:%S") if i_fin is not None else d0 + dt.timedelta(hours=1)
        except ValueError:
            continue
        if v < 0 or v > 2000:
            continue
        if i_unit is not None and c[i_unit].strip().lower().startswith("mg"):
            v *= 1000
        site = c[i_site].strip()
        k = (site, key, d0)
        if k in seen:
            continue
        seen.add(k)
        h = (d1 - d0).total_seconds() / 3600
        if not 0 < h <= 24:
            continue
        a = out.setdefault((site, key), [0.0, 0.0])
        a[0] += v * h
        a[1] += h
    return out


def year_means(year):
    days = []
    d = dt.date(year, 1, 1)
    while d.year == year:
        days.append(d)
        d += dt.timedelta(days=1)
    tot: dict = {}
    missing = 0
    t0 = time.time()

    def work(day):
        raw = get(f"{BASE}{year}/FR_E2_{day.isoformat()}.csv")
        return parse_day(raw.decode("utf-8", "replace")) if raw else None

    with ThreadPoolExecutor(max_workers=int(os.environ.get("WORKERS", "6"))) as ex:
        for i, res in enumerate(ex.map(work, days)):
            if res is None:
                missing += 1
                continue
            for k, (s, h) in res.items():
                a = tot.setdefault(k, [0.0, 0.0])
                a[0] += s
                a[1] += h
            if (i + 1) % 60 == 0:
                print(f"  {year} : {i + 1}/{len(days)} jours ({time.time() - t0:.0f} s)", flush=True)
    if missing > 30:
        raise RuntimeError(f"{year} : {missing} fichiers journaliers manquants, année ignorée")
    hours = len(days) * 24
    means = {}
    for (site, key), (s, h) in tot.items():
        if h >= COVER * hours:
            means.setdefault(site, {})[key] = round(s / h, 1)
    print(f"{year} : {len(means)} stations avec au moins une moyenne valable ({missing} jours manquants)")
    return means


def main():
    today = dt.date.today()
    last = today.year - 1 if today >= dt.date(today.year, 1, 10) else today.year - 2
    years = list(range(FIRST, last + 1))
    prev = json.loads(OUT.read_text(encoding="utf-8")) if OUT.exists() else None
    done: dict[int, dict] = {}
    if prev:
        for j, y in enumerate(prev.get("annees", [])):
            done[y] = {}
            for r in prev["rows"]:
                vals = {k: r[5 + i][j] for i, k in enumerate(KEYS) if r[5 + i] and r[5 + i][j] is not None}
                if vals:
                    done[y][r[0]] = vals
    todo = [y for y in years if y not in done]
    limit = int(os.environ.get("MAX_YEARS", "0")) or len(todo)
    for y in todo[:limit]:
        try:
            done[y] = year_means(y)
        except Exception as exc:  # noqa: BLE001
            print("échec", y, exc, file=sys.stderr)
    years = sorted(done)
    if not years:
        raise SystemExit("aucune année calculée : fichier non écrit")

    st = json.loads((DATA / "stations.json").read_text(encoding="utf-8"))
    sc = st["columns"]
    meta = {r[sc.index("code")]: r for r in st["rows"]}
    rows = []
    for code in sorted({c for y in years for c in done[y]}):
        m = meta.get(code)
        if not m:
            continue
        series = [[done[y].get(code, {}).get(k) for y in years] for k in KEYS]
        if not any(v is not None for s in series for v in s):
            continue
        rows.append([code, m[sc.index("nom")], m[sc.index("commune")], m[sc.index("lon")], m[sc.index("lat")],
                     *[s if any(v is not None for v in s) else None for s in series]])
    OUT.write_text(json.dumps({
        "source": "LCSQA / AASQA, mesures horaires du flux E2 (Licence Ouverte 2.0), moyennes calculées par Pollutions+",
        "updated": dt.datetime.now(dt.timezone.utc).isoformat(timespec="seconds"),
        "annees": years,
        "couverture_min": COVER,
        "columns": ["code", "nom", "commune", "lon", "lat", *KEYS],
        "rows": rows,
    }, ensure_ascii=False, separators=(",", ":")))
    print(f"OK : {len(rows)} stations, années {years[0]}-{years[-1]} -> {OUT} ({OUT.stat().st_size // 1024} Ko)")


if __name__ == "__main__":
    main()
