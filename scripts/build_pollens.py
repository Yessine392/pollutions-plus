"""Saison des pollens en fleurs (public/data/pollens.json), lue par la vue Air.

Une fleur par point d'une maille en nid d'abeille de 23 km ; un pétale par semaine, du 1er février au
10 octobre. Pour chaque semaine et chaque pollen : le plus haut niveau atteint (maximum horaire, rapporté
au seuil « élevé » de l'indice pollen d'Atmo France) et le nombre de jours passés à ce niveau ou au-dessus.
Source : modèle Copernicus CAMS Europe (0,1°), lu par Open-Meteo (CC BY 4.0, usage non commercial).

    python build_pollens.py            # complète la saison en cours, semaine par semaine
    python build_pollens.py --points   # recalcule la maille (shapely, pyproj) et repart de zéro

Le service limite les appels à la minute et à la journée : ce qui manque (255) est redemandé au passage suivant."""
import base64
import json
import math
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from datetime import date, timedelta
from pathlib import Path

DATA = Path(__file__).resolve().parent.parent / "public/data"
SORTIE = DATA / "pollens.json"
API = "https://air-quality-api.open-meteo.com/v1/air-quality?"
ESPECES = ["alder_pollen", "birch_pollen", "grass_pollen", "olive_pollen", "mugwort_pollen", "ragweed_pollen"]
SEUILS = [100, 100, 50, 200, 50, 50]  # exposition élevée (grains/m³), mêmes valeurs que src/lib/pollutants.ts
SEMAINES = 36
MAILLE = 23.0  # km
BAS, HAUT = 0.05, 100.0  # bornes du codage logarithmique, en multiples du seuil
VIDE = 255  # semaine pas encore lue
PAR_REQUETE = 20
MINUTE = 500  # appels pondérés par minute (limite du service : 600)


def coder(r):
    """Niveau (multiple du seuil) → octet : 0 sous un vingtième du seuil, puis 1 à 254 en échelle logarithmique."""
    if r is None or not r >= BAS:
        return 0
    return 1 + round(min(1.0, math.log(r / BAS) / math.log(HAUT / BAS)) * 253)


def semaine(jours, seuil):
    """Maximums horaires de sept jours → (niveau codé, jours au niveau élevé) ; None si la semaine est incomplète."""
    if len(jours) < 7 or any(j is None for j in jours):
        return None
    return coder(max(jours) / seuil), sum(j >= seuil for j in jours)


def poids(jours):
    """Coût d'un point pour Open-Meteo : six variables sur dix, et une unité par quinzaine."""
    return len(ESPECES) / 10 * max(1.0, jours / 14)


def demander(points, debut, fin):
    q = urllib.parse.urlencode({
        "latitude": ",".join(f"{p[1]:.3f}" for p in points),
        "longitude": ",".join(f"{p[0]:.3f}" for p in points),
        "hourly": ",".join(ESPECES), "domains": "cams_europe", "timezone": "Europe/Paris",
        "start_date": debut.isoformat(), "end_date": fin.isoformat(),
    })
    for essai in range(6):
        try:
            with urllib.request.urlopen(API + q, timeout=120) as r:
                d = json.load(r)
            return d if isinstance(d, list) else [d]
        except urllib.error.HTTPError as e:
            corps = e.read().decode("utf8", "replace")
            if e.code == 429 and "aily" in corps:
                return None  # quota du jour épuisé
            if e.code != 429 and e.code < 500:
                raise RuntimeError(f"Open-Meteo {e.code} : {corps[:200]}") from e
        except OSError:
            pass
        time.sleep(61 if essai < 3 else 180)
    return None


def maximums(heures):
    """Série horaire → maximum de chaque jour (None si plus d'un quart du jour manque)."""
    out = []
    for i in range(0, len(heures), 24):
        v = [x for x in heures[i : i + 24] if x is not None]
        out.append(max(v) if len(v) >= 18 else None)
    return out


def saison(aujourdhui):
    """La saison en cours dès le 1er avril, sinon la dernière complète."""
    return aujourdhui.year if aujourdhui >= date(aujourdhui.year, 4, 1) else aujourdhui.year - 1


def rang(i, j):
    """0 : maille de 92 km (téléphone), 1 : de 46 km (pays), 2 : de 23 km (région). Chacune contient la précédente."""
    r = 2
    while r and j % 2 == 0 and (i - (j // 2) % 2) % 2 == 0:
        i, j, r = (i - (j // 2) % 2) // 2, j // 2, r - 1
    return r


def maille():
    import numpy as np
    from pyproj import Transformer
    from shapely import contains_xy
    from shapely.geometry import shape

    pays = shape(json.loads((DATA / "geo/france.json").read_text())["geometry"])
    vers = Transformer.from_crs(2154, 4326, always_xy=True).transform
    pts = []
    for j in range(64):
        for i in range(-2, 60):
            x, y = 60 + MAILLE * (i + (j % 2) / 2), 6020 + j * MAILLE * math.sqrt(3) / 2
            lon, lat = vers(x * 1e3, y * 1e3)
            if contains_xy(pays, lon, lat):
                pts.append([round(lon, 3), round(lat, 3), rang(i, j)])
    pts.sort(key=lambda p: p[2])
    return pts


def lire():
    d = json.loads(SORTIE.read_text())
    return d, bytearray(base64.b64decode(d["niveaux"])), bytearray(base64.b64decode(d["jours"]))


def ecrire(d, niveaux, jours):
    d["niveaux"], d["jours"] = (base64.b64encode(bytes(v)).decode() for v in (niveaux, jours))
    tmp = SORTIE.with_suffix(".tmp")
    tmp.write_text(json.dumps(d, ensure_ascii=False, separators=(",", ":")))
    tmp.replace(SORTIE)


def neuf(points, annee):
    n = len(points) * len(ESPECES) * SEMAINES
    d = {
        "source": "Copernicus CAMS Europe via Open-Meteo (CC BY 4.0)", "annee": annee, "debut": f"{annee}-02-01",
        "semaines": SEMAINES, "especes": ESPECES, "seuils": SEUILS, "bas": BAS, "haut": HAUT, "points": points,
    }
    return d, bytearray([VIDE]) * n, bytearray(n)


def main():
    annee = saison(date.today())
    if "--points" in sys.argv or not SORTIE.exists():
        d, niveaux, jours = neuf(maille(), annee)
    else:
        d, niveaux, jours = lire()
        if d["annee"] != annee:
            d, niveaux, jours = neuf(d["points"], annee)
    points, ne = d["points"], len(ESPECES)
    debut = date(annee, 2, 1)
    pretes = min(SEMAINES, max(0, (date.today() - debut).days // 7))  # semaines entièrement passées
    manque = {}
    for p in range(len(points)):
        s = [k for k in range(pretes) if niveaux[p * ne * SEMAINES + k] == VIDE]
        if s:
            manque.setdefault((s[0], s[-1]), []).append(p)
    fait, epuise = 0, False
    for (a, b), liste in sorted(manque.items(), key=lambda x: x[1][0]):
        for i in range(0, len(liste), PAR_REQUETE):
            lot = liste[i : i + PAR_REQUETE]
            t0 = time.time()
            rep = demander([points[p] for p in lot], debut + timedelta(7 * a), debut + timedelta(7 * b + 6))
            if rep is None:
                epuise = True
                break
            for p, r in zip(lot, rep, strict=True):
                for e, nom in enumerate(ESPECES):
                    m = maximums(r["hourly"][nom])
                    for k in range(a, b + 1):
                        v = semaine(m[7 * (k - a) : 7 * (k - a) + 7], SEUILS[e])
                        if v:
                            niveaux[(p * ne + e) * SEMAINES + k], jours[(p * ne + e) * SEMAINES + k] = v
            fait += len(lot)
            ecrire(d, niveaux, jours)
            time.sleep(max(0, 60 * len(lot) * poids(7 * (b - a + 1)) / MINUTE - (time.time() - t0)))
        if epuise:
            break
    if fait or not SORTIE.exists():
        d["updated"] = date.today().isoformat()
        ecrire(d, niveaux, jours)
    reste = sum(1 for p in range(len(points)) if any(niveaux[p * ne * SEMAINES + k] == VIDE for k in range(pretes)))
    print(f"{annee} : {len(points)} points, {pretes} semaines, {fait} points lus, {reste} incomplets{' (quota atteint)' if epuise else ''}")


if __name__ == "__main__":
    main()
