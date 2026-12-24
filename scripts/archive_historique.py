#!/usr/bin/env python3
"""Archive au jour le jour des données que les sources ouvertes ne gardent pas (ou pas longtemps).

Le résultat vit sur la branche `historique` du dépôt (jamais déployée) ; le workflow en recopie les séries
de l'air dans archive/ sur main, lu par le site. Rien n'y est estimé : ce sont des moyennes de mesures réelles.

  air        stations officielles (LCSQA, flux E2 horaire « temps réel ») : moyenne journalière
             par station et polluant (NO2, PM10, PM2.5, O3) et maximum horaire d'ozone.
             Les fichiers sources sont remplacés au fil des validations : on fige ce qui était publié.
  cams       prévisions/analyses Copernicus CAMS Europe (via Open-Meteo) sur la grille de la carte :
             moyenne journalière par point et polluant. Rattrapage progressif d'un an (quota Open-Meteo).
  instantanes  une copie par mois des fichiers publiés par le site (eau du robinet, rivières, nappes,
             industrie, sols, baignade…) : l'état des données tel qu'il était ce mois-là.
  index      inventaire (index.json) lu par la page /historique.
  tout       air + cams + instantanes + index

Usage : python scripts/archive_historique.py <partie> [--jours N]
Variables : HISTORIQUE_DIR (copie de travail de la branche, défaut build/historique),
            HISTORIQUE_JOURS (profondeur du rattrapage, défaut 366).
Bibliothèque standard uniquement."""
from __future__ import annotations

import concurrent.futures as cf
import datetime as dt
import gzip
import json
import os
import statistics
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "public" / "data"
ARCH = Path(os.environ.get("HISTORIQUE_DIR", ROOT / "build" / "historique"))
JOURS = int(os.environ.get("HISTORIQUE_JOURS", "366"))
UA = {"User-Agent": "pollutions-plus-archive"}
TODAY = dt.date.today()
HIER = TODAY - dt.timedelta(days=1)

LCSQA = "https://files.data.gouv.fr/ineris/lcsqa/concentrations-de-polluants-atmospheriques-reglementes/temps-reel/"
AIR_KEYS = {"NO2": "no2", "PM10": "pm10", "PM2.5": "pm25", "PM2,5": "pm25", "O3": "o3"}
AIR_POLS = ["no2", "pm10", "pm25", "o3", "o3max"]
# Une moyenne journalière n'est retenue qu'avec au moins 18 heures valides sur 24 (75 %, règle européenne).
MIN_HEURES = 18

CAMS_VARS = {"pm2_5": "pm25", "pm10": "pm10", "nitrogen_dioxide": "no2", "ozone": "o3"}
# Grille de src/lib/grid.ts
GRID = {"latMin": 40.4, "latMax": 52.3, "lonMin": -7.2, "lonMax": 11.0, "step": 0.7}
LATS = [round(GRID["latMin"] + i * GRID["step"], 2) for i in range(round((GRID["latMax"] - GRID["latMin"]) / GRID["step"]) + 1)]
LONS = [round(GRID["lonMin"] + i * GRID["step"], 2) for i in range(round((GRID["lonMax"] - GRID["lonMin"]) / GRID["step"]) + 1)]
# Open-Meteo : 10 000 appels/jour, 5 000/heure, 600/minute ; une requête de plus de 14 jours compte
# pour (jours/14) appels par lieu. On rattrape au plus CAMS_LOT jours par passage.
CAMS_LOT = int(os.environ.get("HISTORIQUE_CAMS_LOT", "100"))
CAMS_POINTS = 12
# Un ou quelques jours : une requête compte un appel par lieu, quel que soit le nombre de lieux. De plus gros paquets
# évitent d'attendre une minute à chacun des 41 petits quand l'adresse partagée de GitHub est déjà limitée.
CAMS_POINTS_JOUR = 120

INSTANTANES = [
    "eau", "stations", "rivieres", "rivieres_mois", "nappes", "industrie", "sols", "sis", "casias",
    "baignade", "pesticides", "radon", "no2_sat", "chlordecone", "nitrates_zv", "parcs", "datacenters",
    "artif", "territoires",
]


def log(*a):
    print(*a, flush=True)


def get_bytes(url, tries=5, timeout=240):
    for k in range(tries):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=timeout) as r:
                return r.read()
        except urllib.error.HTTPError as e:
            if e.code == 404:
                return None
            if e.code == 429:
                time.sleep(65)
                continue
            if k == tries - 1:
                raise
        except Exception:
            if k == tries - 1:
                raise
        time.sleep(3 * (k + 1))
    return None


def jdump(path: Path, obj):
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(path.suffix + ".tmp")
    tmp.write_text(json.dumps(obj, ensure_ascii=False, separators=(",", ":")))
    tmp.replace(path)


def jload(path: Path, default=None):
    try:
        return json.loads(path.read_text())
    except (FileNotFoundError, json.JSONDecodeError):
        return default


def r1(x):
    return None if x is None else round(x, 1)


def days_between(a: dt.date, b: dt.date):
    d = a
    while d <= b:
        yield d
        d += dt.timedelta(days=1)


# ── Séries journalières alignées ──────────────────────────────────────────────
# Une série = {"debut": "AAAA-MM-JJ", "v": [valeur ou null, un par jour]}


def serie_set(serie: dict | None, day: dt.date, value):
    if serie is None or not serie.get("debut"):
        serie = {"debut": day.isoformat(), "v": []}
    debut = dt.date.fromisoformat(serie["debut"])
    v = serie["v"]
    if day < debut:
        v[:0] = [None] * (debut - day).days
        debut = day
        serie["debut"] = day.isoformat()
    i = (day - debut).days
    if i >= len(v):
        v.extend([None] * (i + 1 - len(v)))
    v[i] = value
    return serie


def serie_get(serie: dict | None, day: dt.date):
    if not serie:
        return None
    i = (day - dt.date.fromisoformat(serie["debut"])).days
    return serie["v"][i] if 0 <= i < len(serie["v"]) else None


# ── Air : stations LCSQA ──────────────────────────────────────────────────────


def lcsqa_day(day: dt.date) -> dict:
    """{(site, polluant): [heures, somme, max]} pour un jour, depuis le fichier E2 publié."""
    raw = get_bytes(f"{LCSQA}{day.year}/FR_E2_{day.isoformat()}.csv", timeout=300)
    if not raw:
        return {}
    return parse_lcsqa(raw.decode("utf-8", "replace"), day)


def parse_lcsqa(text: str, day: dt.date) -> dict:
    lines = text.split("\n")
    head = [h.replace('"', "").strip() for h in lines[0].split(";")]
    try:
        i_site, i_pol, i_val, i_ok = head.index("code site"), head.index("Polluant"), head.index("valeur"), head.index("validité")
    except ValueError:
        log("en-tête inattendu", day, head)
        return {}
    i_start = head.index("Date de début") if "Date de début" in head else None
    out: dict = {}
    for line in lines[1:]:
        c = line.split(";")
        if len(c) <= max(i_site, i_pol, i_val, i_ok):
            continue
        key = AIR_KEYS.get(c[i_pol].replace('"', "").strip())
        if not key or c[i_ok].replace('"', "").strip() == "-1":
            continue
        # le fichier d'un jour peut reprendre des heures de la veille : on ne garde que ce jour
        if i_start is not None and not c[i_start].replace('"', "").replace("/", "-").startswith(day.isoformat()):
            continue
        try:
            v = float(c[i_val].replace('"', "").replace(",", ".").strip())
        except ValueError:
            continue
        if v < 0 or v > 2000:
            continue
        s = out.setdefault((c[i_site].replace('"', "").strip(), key), [0, 0.0, 0.0])
        s[0] += 1
        s[1] += v
        s[2] = max(s[2], v)
    return out


def part_air(jours: int):
    base = ARCH / "air" / "stations"
    etat = jload(ARCH / "air" / "etat.json", {})
    faits = set(etat.get("jours", []))
    debut = HIER - dt.timedelta(days=jours - 1)
    # les deux derniers jours sont toujours repris : le fichier de la veille se complète encore le matin
    todo = [d for d in days_between(debut, HIER) if d.isoformat() not in faits or d >= HIER - dt.timedelta(days=1)]
    log(f"air : {len(todo)} jours à archiver")
    if not todo:
        return
    cache: dict[str, dict] = {}

    def station(code):
        if code not in cache:
            cache[code] = jload(base / f"{code}.json", None) or {"code": code}
        return cache[code]

    with cf.ThreadPoolExecutor(8) as ex:
        futs = {ex.submit(lcsqa_day, d): d for d in todo}
        for f in cf.as_completed(futs):
            day = futs[f]
            try:
                res = f.result()
            except Exception as e:  # un jour manquant n'arrête pas l'archive
                log("air : échec", day, e)
                continue
            if not res:
                log("air : pas de fichier", day)
                continue
            for (site, key), (n, s, mx) in res.items():
                st = station(site)
                if n >= MIN_HEURES:
                    st[key] = serie_set(st.get(key), day, r1(s / n))
                if key == "o3" and n >= MIN_HEURES:
                    st["o3max"] = serie_set(st.get("o3max"), day, r1(mx))
            faits.add(day.isoformat())
    for code, st in cache.items():
        jdump(base / f"{code}.json", st)
    jdump(ARCH / "air" / "etat.json", {"jours": sorted(faits)})
    air_resume()


def air_resume():
    """Médiane journalière nationale et par département, depuis toutes les stations archivées."""
    base = ARCH / "air" / "stations"
    meta = {r[0]: r for r in (jload(DATA / "stations.json", {}) or {}).get("rows", [])}
    loc = None
    try:
        sys.path.insert(0, str(ROOT / "scripts"))
        from build_tendances import Locator  # noqa: E402

        loc = Locator()
    except Exception as e:
        log("air : départements indisponibles", e)
    stations = {p.stem: jload(p, {}) for p in sorted(base.glob("*.json"))}
    if not stations:
        return
    deb = min(dt.date.fromisoformat(s[k]["debut"]) for s in stations.values() for k in AIR_POLS if k in s)
    fin = max(
        dt.date.fromisoformat(s[k]["debut"]) + dt.timedelta(days=len(s[k]["v"]) - 1)
        for s in stations.values()
        for k in AIR_POLS
        if k in s
    )
    dep_of = {}
    liste = []
    for code, s in stations.items():
        m = meta.get(code)
        dep = None
        if m and loc:
            insee = loc.commune(m[4], m[5])
            if insee:
                dep = insee[:3] if insee.startswith("97") else insee[:2]
        dep_of[code] = dep
        nb = {k: sum(1 for x in s[k]["v"] if x is not None) for k in AIR_POLS if k in s}
        liste.append([code, m[1] if m else code, m[2] if m else "", dep, m[3] if m else "", nb])
    n_days = (fin - deb).days + 1
    zones: dict = {}
    for k in AIR_POLS:
        par_zone: dict = {}
        for i in range(n_days):
            day = deb + dt.timedelta(days=i)
            vals: dict = {}
            for code, s in stations.items():
                x = serie_get(s.get(k), day)
                if x is None:
                    continue
                vals.setdefault("FR", []).append(x)
                if dep_of.get(code):
                    vals.setdefault(dep_of[code], []).append(x)
            for z, xs in vals.items():
                zz = par_zone.setdefault(z, {"med": [None] * n_days, "n": [0] * n_days})
                zz["med"][i] = r1(statistics.median(xs))
                zz["n"][i] = len(xs)
        for z, zz in par_zone.items():
            zones.setdefault(z, {})[k] = zz
    resume = {
        "source": "LCSQA / AASQA, flux E2 horaire (Licence Ouverte 2.0), moyennes journalières archivées par Pollutions+",
        "debut": deb.isoformat(),
        "fin": fin.isoformat(),
        "regle": f"moyenne journalière retenue si au moins {MIN_HEURES} heures valides",
        "stations": sorted(liste),
    }
    jdump(ARCH / "air" / "stations.json", resume)
    jdump(ARCH / "air" / "zones" / "FR.json", {"debut": deb.isoformat(), **zones.get("FR", {})})
    for z, d in zones.items():
        if z != "FR":
            jdump(ARCH / "air" / "zones" / f"{z}.json", {"debut": deb.isoformat(), **d})
    log(f"air : {len(stations)} stations, {deb} → {fin}")


# ── Air : grille CAMS ─────────────────────────────────────────────────────────


def cams_fetch(points, d0: dt.date, d1: dt.date):
    params = urllib.parse.urlencode({
        "latitude": ",".join(str(p[0]) for p in points),
        "longitude": ",".join(str(p[1]) for p in points),
        "hourly": ",".join(CAMS_VARS),
        "domains": "cams_europe",
        "timezone": "Europe/Paris",
        "start_date": d0.isoformat(),
        "end_date": d1.isoformat(),
    })
    raw = get_bytes(f"https://air-quality-api.open-meteo.com/v1/air-quality?{params}", timeout=300)
    if raw is None:
        raise RuntimeError("Open-Meteo : réponse vide")
    j = json.loads(raw)
    return j if isinstance(j, list) else [j]


def part_cams(jours: int):
    etat = jload(ARCH / "air" / "cams" / "etat.json", {})
    faits = set(etat.get("jours", []))
    debut = HIER - dt.timedelta(days=jours - 1)
    # du plus récent au plus ancien : hier d'abord, puis le rattrapage par lots
    manquants = sorted((d for d in days_between(debut, HIER) if d.isoformat() not in faits), reverse=True)
    if not manquants:
        log("cams : rien à faire")
        return
    lot = sorted(manquants[:CAMS_LOT])
    d0, d1 = lot[0], lot[-1]
    log(f"cams : {d0} → {d1} ({len(lot)} jours manquants sur {len(manquants)})")
    points = [(la, lo) for la in LATS for lo in LONS]
    # par point, par jour : liste d'heures
    acc = {v: [dict() for _ in points] for v in CAMS_VARS}
    poids = max(1.0, ((d1 - d0).days + 1) / 14)  # Open-Meteo compte au moins un appel par lieu
    paquet = CAMS_POINTS_JOUR if poids == 1.0 else CAMS_POINTS
    pause = paquet * poids / 8  # ~480 appels/minute au plus
    for i in range(0, len(points), paquet):
        chunk = points[i : i + paquet]
        t0 = time.time()
        res = cams_fetch(chunk, d0, d1)
        for j, r in enumerate(res):
            h = r.get("hourly", {})
            for v in CAMS_VARS:
                for t, x in zip(h.get("time", []), h.get(v, [])):
                    if x is not None:
                        acc[v][i + j].setdefault(t[:10], []).append(x)
        time.sleep(max(0.0, pause - (time.time() - t0)))
    lot_set = {d.isoformat() for d in lot}
    par_annee: dict = {}
    for v, key in CAMS_VARS.items():
        for d in lot:
            iso = d.isoformat()
            row = []
            ok = 0
            for p in acc[v]:
                hs = p.get(iso, [])
                if len(hs) >= MIN_HEURES:
                    row.append(round(sum(hs) / len(hs), 1))
                    ok += 1
                else:
                    row.append(None)
            if ok < len(points) * 0.5:
                lot_set.discard(iso)  # jour incomplet chez Open-Meteo : on le retentera
                continue
            par_annee.setdefault((d.year, key), {})[iso] = row
    for (y, key), jours_y in par_annee.items():
        p = ARCH / "air" / "cams" / str(y) / f"{key}.json"
        f = jload(p, None) or {"lats": LATS, "lons": LONS, "jours": {}}
        f["jours"].update(jours_y)
        f["jours"] = dict(sorted(f["jours"].items()))
        f["source"] = "Copernicus CAMS Europe via Open-Meteo (CC BY 4.0), moyennes journalières archivées par Pollutions+"
        jdump(p, f)
    faits |= lot_set
    jdump(ARCH / "air" / "cams" / "etat.json", {"jours": sorted(faits)})
    log(f"cams : {len(lot_set)} jours archivés")


# ── Instantanés mensuels ──────────────────────────────────────────────────────


def part_instantanes(force=False):
    mois = TODAY.strftime("%Y-%m")
    dest = ARCH / "instantanes" / mois
    n = 0
    for name in INSTANTANES:
        src = DATA / f"{name}.json"
        out = dest / f"{name}.json.gz"
        if not src.exists() or (out.exists() and not force):
            continue
        out.parent.mkdir(parents=True, exist_ok=True)
        out.write_bytes(gzip.compress(src.read_bytes(), compresslevel=9, mtime=0))
        n += 1
    log(f"instantanés {mois} : {n} fichiers")


# ── Inventaire ────────────────────────────────────────────────────────────────


def part_index():
    inv: dict = {"maj": dt.datetime.now(dt.timezone.utc).isoformat(timespec="seconds"), "jeux": []}
    st = jload(ARCH / "air" / "stations.json", None)
    if st:
        inv["jeux"].append({
            "id": "air-stations", "titre": "Air mesuré par les stations officielles",
            "detail": "Moyenne journalière NO₂, PM10, PM2.5, ozone (et maximum horaire d'ozone) par station",
            "source": st["source"], "debut": st["debut"], "fin": st["fin"], "n": len(st["stations"]),
            "unite": "stations", "chemin": "air/stations/",
        })
    cams_jours = sorted(jload(ARCH / "air" / "cams" / "etat.json", {}).get("jours", []))
    if cams_jours:
        inv["jeux"].append({
            "id": "air-cams", "titre": "Air modélisé partout en France (Copernicus CAMS)",
            "detail": f"Moyenne journalière PM2.5, PM10, NO₂, ozone sur une grille de {len(LATS) * len(LONS)} points (0,7°)",
            "source": "Copernicus CAMS Europe via Open-Meteo (CC BY 4.0)", "debut": cams_jours[0], "fin": cams_jours[-1],
            "n": len(cams_jours), "unite": "jours", "chemin": "air/cams/",
        })
    mois = sorted(p.name for p in (ARCH / "instantanes").glob("*") if p.is_dir())
    if mois:
        fichiers = {m: sorted(f.name.removesuffix(".json.gz") for f in (ARCH / "instantanes" / m).glob("*.json.gz")) for m in mois}
        inv["jeux"].append({
            "id": "instantanes", "titre": "Copies mensuelles des données de la carte",
            "detail": "Eau du robinet, rivières, nappes, industrie, sols pollués, baignade… telles que publiées ce mois-là",
            "source": "Hub'Eau, Géorisques, LCSQA, ARS (voir chaque fichier)", "debut": mois[0], "fin": mois[-1],
            "n": len(mois), "unite": "mois", "chemin": "instantanes/", "mois": fichiers,
        })
    jdump(ARCH / "index.json", inv)
    log("index :", [(j["id"], j["debut"], j["fin"]) for j in inv["jeux"]])


def main():
    args = sys.argv[1:]
    if not args:
        print(__doc__)
        sys.exit(1)
    jours = JOURS
    if "--jours" in args:
        jours = int(args[args.index("--jours") + 1])
    partie = args[0]
    ARCH.mkdir(parents=True, exist_ok=True)
    erreurs = []
    for nom, fn in [
        ("air", lambda: part_air(jours)),
        ("cams", lambda: part_cams(jours)),
        ("instantanes", lambda: part_instantanes("--force" in args)),
        ("index", part_index),
    ]:
        if partie in (nom, "tout"):
            try:
                fn()
            except Exception as e:  # une source en panne ne bloque pas les autres
                log(f"{nom} : ERREUR {e!r}")
                erreurs.append(nom)
    if erreurs:
        log("parties en échec :", erreurs)
        if partie != "tout" or len(erreurs) >= 3:
            sys.exit(1)


if __name__ == "__main__":
    main()
