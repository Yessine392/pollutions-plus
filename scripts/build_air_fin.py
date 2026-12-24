"""Prévision de l'air tous les 10 km, heure par heure, pour les cartes, les villes et les fiches de lieu.

La route /api/air interroge 486 points espacés de 78 km à chaque visite : assez pour une vue d'ensemble, trop
grossier de près. Ce script lit le même modèle (Copernicus CAMS Europe, CC BY 4.0) à sa maille d'origine, 0,1°,
en France et sur 28 km autour, d'hier à dans quatre jours. Demander 8 000 points à l'API d'Open-Meteo dépasserait sa
limite d'appels : on prend les fichiers qu'Open-Meteo dépose en accès libre (https://registry.opendata.aws/open-meteo),
ceux que son API lit elle-même. La collecte est faite par .github/workflows/data-air-fin.yml et posée sur la branche
« air-fin » (données seulement, jamais déployée, un seul commit remplacé à chaque passage). Le site la lit par
/api/air/fin et /api/air/lieu ; si elle manque, il garde la grille large.

    pip install omfiles
    python build_air_fin.py dossier_de_sortie

Un fichier par polluant : une valeur par octet, v = (octet / 254)² × max, heure après heure ; 255 : pas de donnée."""
import base64
import json
import math
import sys
import tempfile
import time
import urllib.request
from datetime import datetime, timedelta, timezone
from pathlib import Path
from zoneinfo import ZoneInfo

GEO = Path(__file__).resolve().parent.parent / "public/data/geo/france.json"
DEPOT = "https://openmeteo.s3.amazonaws.com/data/cams_europe/"
PARIS = ZoneInfo("Europe/Paris")
PAS = 0.1
# centres des mailles du modèle
LATS = [round(41.05 + PAS * j, 2) for j in range(104)]
LONS = [round(-5.55 + PAS * i, 2) for i in range(156)]
# première ligne (la plus au nord) et première colonne des fichiers d'Open-Meteo
NORD, OUEST = 71.95, -24.95
# plafond du codage, en µg/m³ ; une collecte moins haute prend son propre maximum, pour des paliers plus fins
MAXI = {"pm2_5": 400, "pm10": 800, "nitrogen_dioxide": 400, "ozone": 400}
# km autour du pays : une valeur se lit sur les quatre points de chaque côté, donc jusqu'à deux mailles hors de France
MARGE = 28
JOURS = 5


def coder(v, maxi):
    if v is None or math.isnan(v):
        return 255
    return min(254, max(0, round(math.sqrt(max(0.0, v) / maxi) * 254)))


def cellules():
    """Rangs (ligne × 156 + colonne) des points en France ou à moins de MARGE du contour."""
    anneaux = [a for p in json.loads(GEO.read_text())["geometry"]["coordinates"] for a in p]
    nx = len(LONS)
    out = set()
    # en France : règle pair-impair, ligne par ligne
    for j, lat in enumerate(LATS):
        croise = sorted(
            (x2 - x1) * (lat - y1) / (y2 - y1) + x1
            for a in anneaux for (x1, y1), (x2, y2) in zip(a, a[1:], strict=False) if (y1 > lat) != (y2 > lat)
        )
        for o, e in zip(croise[::2], croise[1::2], strict=True):
            out.update(j * nx + i for i, lon in enumerate(LONS) if o <= lon < e)
    # autour : les points proches de chaque sommet du contour
    for a in anneaux:
        for x, y in a:
            dy = MARGE / 110.57
            dx = MARGE / (111.32 * math.cos(math.radians(abs(y) + dy)))
            for j in range(max(0, math.ceil((y - dy - LATS[0]) / PAS)), min(len(LATS), math.floor((y + dy - LATS[0]) / PAS) + 1)):
                kx = 111.32 * math.cos(math.radians(LATS[j]))
                for i in range(max(0, math.ceil((x - dx - LONS[0]) / PAS)), min(nx, math.floor((x + dx - LONS[0]) / PAS) + 1)):
                    if ((x - LONS[i]) * kx) ** 2 + ((y - LATS[j]) * 110.57) ** 2 < MARGE**2:
                        out.add(j * nx + i)
    return sorted(out)


def telecharger(chemin, vers=None):
    for essai in range(4):
        try:
            with urllib.request.urlopen(DEPOT + chemin, timeout=120) as r:
                corps = r.read()
            if vers:
                vers.write_bytes(corps)
            return corps
        except OSError as e:
            erreur = e
            time.sleep(10 * (essai + 1))
    sys.exit(f"{chemin} : {erreur}. La grille précédente reste en place.")


def periode(maintenant, fin):
    """Heures UTC (en secondes) d'hier minuit, heure de Paris, à la fin de la prévision, cinq jours au plus."""
    hier = (maintenant.astimezone(PARIS) - timedelta(days=1)).replace(hour=0, minute=0, second=0, microsecond=0)
    debut = int(hier.timestamp())
    return range(debut, min(debut + JOURS * 86400, fin), 3600)


def lire(polluant, heures, duree):
    """Valeurs [ligne][colonne][heure] sur LATS × LONS. Chaque fichier d'Open-Meteo porte « duree » heures."""
    import numpy as np
    from omfiles import OmFileReader

    j = round((NORD - LATS[-1]) / PAS)
    i = round((LONS[0] - OUEST) / PAS)
    h0, h1 = heures[0] // 3600, heures[-1] // 3600 + 1
    morceaux = []
    with tempfile.TemporaryDirectory() as t:
        for n in range(h0 // duree, (h1 - 1) // duree + 1):
            f = Path(t) / f"{n}.om"
            telecharger(f"{polluant}/chunk_{n}.om", f)
            r = OmFileReader(str(f))
            if tuple(r.shape) != (420, 700, duree):
                sys.exit(f"{polluant} : le modèle a changé de grille ({r.shape}), rien n'est publié")
            a, b = max(h0, n * duree) - n * duree, min(h1, (n + 1) * duree) - n * duree
            morceaux.append(r[j : j + len(LATS), i : i + len(LONS), a:b])
            r.close()
    return np.concatenate(morceaux, axis=2)[::-1]  # du sud au nord


def main():
    sortie = Path(sys.argv[1])
    sortie.mkdir(parents=True, exist_ok=True)
    meta = json.loads(telecharger("static/meta.json"))
    maintenant = datetime.now(timezone.utc)
    heures = periode(maintenant, meta["data_end_time"])
    if not heures or heures[-1] < maintenant.timestamp() + 86400:
        sys.exit("La prévision s'arrête dans moins de 24 heures : la grille précédente reste en place.")
    cel = cellules()
    nx = len(LONS)
    locales = [datetime.fromtimestamp(h, PARIS).strftime("%Y-%m-%dT%H:%M") for h in heures]
    maj = maintenant.isoformat(timespec="seconds")
    fichiers = {}
    for k, plafond in MAXI.items():
        v = lire(k, heures, meta["chunk_time_length"])
        series = [v[c // nx][c % nx].tolist() for c in cel]
        haut = max((x for s in series for x in s if x is not None and not math.isnan(x)), default=0)
        maxi = min(plafond, max(1, math.ceil(haut)))
        oct_ = bytes(coder(s[t], maxi) for t in range(len(heures)) for s in series)
        manque = oct_.count(255) / len(oct_)
        if manque > 0.05 or haut < 1:
            sys.exit(f"{k} : {manque:.0%} de valeurs manquantes, rien n'est publié")
        fichiers[k] = {
            "source": "Copernicus CAMS Europe via Open-Meteo (CC BY 4.0)", "maj": maj, "max": maxi, "heures": locales,
            "lat0": LATS[0], "dlat": PAS, "ny": len(LATS), "lon0": LONS[0], "dlon": PAS, "nx": nx,
            "cellules": cel, "v": base64.b64encode(oct_).decode(),
        }
        print(f"{k} : {len(cel)} points, {len(heures)} heures, {manque:.1%} de trous, maximum {haut:.0f}")
    # les quatre ensemble ou aucun : la carte et les fiches lisent la même prévision
    for k, d in fichiers.items():
        (sortie / f"{k}.json").write_text(json.dumps(d, separators=(",", ":")))


if __name__ == "__main__":
    main()
