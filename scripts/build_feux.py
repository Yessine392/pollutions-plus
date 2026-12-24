#!/usr/bin/env python3
"""Construit public/data/feux.json et public/data/feux/AAAA-MM.json : feux de végétation et fumée, jour par jour, sur un an.

Trois sources, de nature différente, jamais mélangées :
- feux : périmètres brûlés vus par satellite, EFFIS (Copernicus), CC BY 4.0 ;
- fumée CALCULÉE : part des feux dans les PM10 au sol, modèle CAMS Europe (Copernicus), CC BY 4.0, lue dans
  l'archive ouverte d'Open-Meteo. Copernicus précise que cette variable n'est pas validée ;
- particules MESURÉES : PM10 de toutes origines, moyenne du jour des stations, LCSQA/AASQA, Licence Ouverte 2.0.

Les journées sont en temps universel, comme les deux fichiers d'origine. Seuls les jours absents sont téléchargés :
la première collecte prend plusieurs minutes, les suivantes quelques secondes."""
import argparse
import base64
import csv
import datetime as dt
import http.client
import io
import json
import math
import tempfile
import time
import urllib.error
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np

DATA = Path(__file__).resolve().parent.parent / "public" / "data"
OUT, MOIS = DATA / "feux.json", DATA / "feux"
UA = {"User-Agent": "pollutions-plus-data-build"}
EFFIS = "https://api.effis.emergency.copernicus.eu/rest/2/burntareas/current/"
CAMS = "https://openmeteo.s3.amazonaws.com/data/cams_europe/pm10_wildfires/chunk_{}.om"
LCSQA = "https://files.data.gouv.fr/ineris/lcsqa/concentrations-de-polluants-atmospheriques-reglementes/temps-reel/{0:%Y}/FR_E2_{0:%Y-%m-%d}.csv"
SOURCE = (
    "Feux : EFFIS, Copernicus (CC BY 4.0). Fumée calculée : CAMS Europe, Copernicus, via Open-Meteo (CC BY 4.0). "
    "Particules mesurées : LCSQA et AASQA (Licence Ouverte 2.0)."
)

SEUIL_HA = 100  # en dessous, les satellites d'EFFIS manquent une bonne part des feux
JOURS = 365
HEURES = 193  # heures par fichier de l'archive CAMS
# cadre de la fumée dans la grille CAMS (0,1°) : lat = 71,9 - 0,1 × ligne, lon = -25 + 0,1 × colonne
LAT0, LON0, PAS = 52.4, -8.0, 0.1  # centre de la case nord-ouest
NL, NC = 130, 200
MIN_HEURES = 18  # heures mesurées pour qu'une moyenne du jour compte (75 %)
LIMITE = 50  # µg/m³, valeur limite européenne des PM10 en moyenne sur un jour


def ouvrir(url: str, essais=6) -> bytes:
    for k in range(essais):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=180) as r:
                return r.read()
        except urllib.error.HTTPError as e:
            if e.code in (403, 404):
                raise FileNotFoundError(url) from e
            if k == essais - 1:
                raise
        except (OSError, http.client.HTTPException):  # connexion coupée, fichier arrivé incomplet
            if k == essais - 1:
                raise
        time.sleep(2**k)
    raise AssertionError


# --- fumée calculée


def coder(v: np.ndarray) -> np.ndarray:
    """µg/m³ → un octet, échelle logarithmique (pas de 3 %) ; décodé par src/lib/feux.ts."""
    return np.where(v < 0.5, 0, np.clip(np.round(23 * np.log2(1 + np.maximum(v, 0))), 0, 255)).astype("u1")


def moyenne_du_jour(jour: dt.date, bloc) -> np.ndarray | None:
    """Moyenne des 24 h. `bloc(n)` rend les valeurs (lignes, colonnes, heures) du fichier n, ou None."""
    h0 = int(dt.datetime(jour.year, jour.month, jour.day, tzinfo=dt.timezone.utc).timestamp() // 3600)
    morceaux = []
    for n in range(h0 // HEURES, (h0 + 23) // HEURES + 1):
        b = bloc(n)
        if b is None:
            return None
        morceaux.append(b[:, :, max(0, h0 - n * HEURES) : h0 + 24 - n * HEURES])
    a = np.concatenate(morceaux, 2)
    return None if a.shape[2] != 24 or np.isnan(a).any() else a.mean(2)


def lire_bloc(n: int) -> np.ndarray | None:
    import omfiles

    try:
        brut = ouvrir(CAMS.format(n))
    except FileNotFoundError:
        return None
    with tempfile.NamedTemporaryFile(suffix=".om") as f:
        f.write(brut)
        f.flush()
        i, j = round((71.9 - LAT0) / PAS), round((LON0 + 25) / PAS)
        return np.asarray(omfiles.OmFileReader(f.name)[i : i + NL, j : j + NC, :], "f4")


def masque_france() -> np.ndarray:
    """Cases de la grille dont le centre est en métropole ou en Corse."""
    import shapely
    from shapely.geometry import shape

    g = shape(json.loads((DATA / "geo" / "france.json").read_text(encoding="utf-8"))["geometry"])
    lo, la = np.meshgrid(LON0 + PAS * np.arange(NC), LAT0 - PAS * np.arange(NL))
    return shapely.contains_xy(g, lo, la)


# --- particules mesurées


def moyennes_stations(texte: str) -> dict[str, float]:
    """PM10 : moyenne du jour par station, si assez d'heures sont valides."""
    v: dict[str, list[float]] = {}
    for r in csv.DictReader(io.StringIO(texte), delimiter=";"):
        if r["Polluant"] == "PM10" and r["validité"] == "1" and r["valeur"]:
            v.setdefault(r["code site"], []).append(float(r["valeur"]))
    return {k: max(0.0, sum(x) / len(x)) for k, x in v.items() if len(x) >= MIN_HEURES}


def mesures(jour: dt.date) -> dict[str, float]:
    try:
        return moyennes_stations(ouvrir(LCSQA.format(jour)).decode("utf-8-sig"))
    except FileNotFoundError:
        return {}


# --- feux


def contour(g, tol: float) -> list[list[float]]:
    """Anneaux extérieurs simplifiés, en écarts de cent-millièmes de degré (premier sommet absolu)."""
    out = []
    for p in getattr(g, "geoms", [g]):
        if p.geom_type != "Polygon" or p.is_empty:
            continue
        e = np.round(np.asarray(p.simplify(tol).exterior.coords)[:, :2] * 1e5).astype(int)
        if len(e) >= 4:
            out.append(np.r_[e[:1], np.diff(e, axis=0)].ravel().tolist())
    return out


def nom_complet(nom: str, communes: set[str]) -> str:
    """EFFIS écrit « Porge » pour Le Porge : on rend l'article quand le nom seul n'est celui d'aucune commune."""
    if nom not in communes:
        for article in ("Le ", "La ", "Les ", "L'"):
            if article + nom in communes:
                return article + nom
    return nom


def lire_feux(debut: dt.date) -> list[dict]:
    from shapely.geometry import shape

    feux, url = [], f"{EFFIS}?limit=250&country=FR&firedate__gte={debut}"
    decalage = 0
    while True:
        d = json.loads(ouvrir(f"{url}&offset={decalage}"))
        feux += d["results"]
        decalage += 250
        if decalage >= d["count"] or not d["results"]:
            break
    communes = {v[0] for v in json.loads((DATA / "artif-communes.json").read_text(encoding="utf-8"))["v"].values()}
    out = {}
    for r in feux:
        lon, lat = r["centroid"]["coordinates"]
        if r["area_ha"] < SEUIL_HA or lat < 41 or lat > 51.5 or r["firedate"][:10] < str(debut):
            continue
        part = lambda *k: round(sum(float(r[x] or 0) for x in k))
        g = shape(r["shape"]).buffer(0)
        out[r["id"]] = {
            "id": r["id"],
            "date": r["firedate"][:10],
            "commune": nom_complet(r["commune"], communes),
            "dep": r["province"],
            "ha": r["area_ha"],
            # part de la surface brûlée, en % : bois et broussailles, landes et pâtures naturelles, terres agricoles
            "bois": part("broadlea", "conifer", "mixed", "scleroph", "transit"),
            "landes": part("othernatlc"),
            "agri": part("agriareas"),
            "lon": round(lon, 4),
            "lat": round(lat, 4),
            "contour": contour(g, min(0.0012, 0.03 * math.sqrt(r["area_ha"]) / 1000)),
        }
    return sorted(out.values(), key=lambda f: (-f["ha"], f["id"]))


# --- assemblage


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--fin", type=dt.date.fromisoformat, default=dt.datetime.now(dt.timezone.utc).date() - dt.timedelta(days=1))
    fin = ap.parse_args().fin
    debut = fin - dt.timedelta(days=JOURS - 1)
    voulus = [debut + dt.timedelta(days=k) for k in range(JOURS)]

    MOIS.mkdir(parents=True, exist_ok=True)
    mois = {f.stem: json.loads(f.read_text(encoding="utf-8")) for f in MOIS.glob("*.json")}
    # les deux derniers jours sont repris : les stations les complètent encore
    connus = {j: d for m in mois.values() for j, d in m["jours"].items()}
    refaire = {str(fin), str(fin - dt.timedelta(days=1))}
    manquants = [j for j in voulus if str(j) not in connus or str(j) in refaire]
    print(f"{debut} → {fin} : {len(manquants)} jours à lire")

    france = masque_france()
    stations = {r[0]: [r[0], r[1].replace("_", " "), r[4], r[5], r[6]] for r in json.loads((DATA / "stations.json").read_text(encoding="utf-8"))["rows"] if r[5] > 41 and -6 < r[4] < 10}
    blocs: dict[int, np.ndarray | None] = {}

    def bloc(n):
        if n not in blocs:
            blocs.clear() if len(blocs) > 2 else None
            blocs[n] = lire_bloc(n)
        return blocs[n]

    def ecrire(jours: list[str]):
        for m in sorted({j[:7] for j in jours}):
            d = {"jours": {j: connus[j] for j in jours if j.startswith(m)}}
            (MOIS / f"{m}.json").write_text(json.dumps(d, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")

    with ThreadPoolExecutor(6) as pool:
        for k, (j, mes) in enumerate(zip(manquants, pool.map(mesures, manquants))):
            if k and k % 30 == 0:  # une première collecte interrompue reprend où elle en était
                ecrire(sorted(connus))
            c = moyenne_du_jour(j, bloc)
            mes = {k: v for k, v in mes.items() if k in stations}
            if c is None and str(j) in connus:
                continue
            connus[str(j)] = {
                "fumee": None if c is None else base64.b64encode(coder(c).tobytes()).decode(),
                "france": None if c is None else round(float(c[france].mean()), 2),
                "pm10": {k: round(v) for k, v in sorted(mes.items())},
            }
    jours = [str(j) for j in voulus if str(j) in connus]
    while jours and connus[jours[-1]]["fumee"] is None:  # pas encore calculé
        jours.pop()
    feux = [f for f in lire_feux(debut) if f["date"] <= jours[-1]]

    ecrire(jours)
    for f in MOIS.glob("*.json"):
        if f.stem not in {j[:7] for j in jours}:
            f.unlink()

    vues = sorted({k for j in jours for k in connus[j]["pm10"]})
    out = {
        "source": SOURCE,
        "updated": jours[-1],
        "seuil_ha": SEUIL_HA,
        "limite": LIMITE,
        "grille": {"lat0": LAT0, "lon0": LON0, "pas": PAS, "nl": NL, "nc": NC},
        "stations": [stations[k] for k in vues],
        # par jour : fumée calculée moyenne sur la France, stations lues, stations au-dessus de la limite
        "jours": [[j, connus[j]["france"], len(connus[j]["pm10"]), sum(v > LIMITE for v in connus[j]["pm10"].values())] for j in jours],
        "feux": feux,
    }
    OUT.write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"{len(feux)} feux, {len(jours)} jours, {len(vues)} stations, {OUT.stat().st_size // 1024} Ko + {sum(f.stat().st_size for f in MOIS.glob('*.json')) // 1024} Ko")


if __name__ == "__main__":
    main()
