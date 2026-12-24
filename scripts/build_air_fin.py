"""Prévision de l'air tous les 20 km, heure par heure, pour les cartes de l'ozone, des particules et du NO₂.

La route /api/air interroge 486 points espacés de 78 km à chaque visite : assez pour une vue d'ensemble, trop
grossier de près. Ce script lit le même modèle (Copernicus CAMS Europe, via Open-Meteo, CC BY 4.0, usage non
commercial) sur une maille de 0,2° par 0,25°, en France et sur 28 km autour, d'hier à dans quatre jours.
Une grille aussi fine dépasse la limite d'appels par minute du service : elle est donc collectée d'avance, par
.github/workflows/data-air-fin.yml, et posée sur la branche « air-fin » (données seulement, jamais déployée,
un seul commit remplacé à chaque passage). Le site la lit par /api/air/fin ; si elle manque, il garde la grille large.

    python build_air_fin.py dossier_de_sortie

Un fichier par polluant : une valeur par octet, v = (octet / 254)² × max, heure après heure ; 255 : pas de donnée."""
import base64
import json
import math
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

GEO = Path(__file__).resolve().parent.parent / "public/data/geo/france.json"
API = "https://air-quality-api.open-meteo.com/v1/air-quality?"
LATS = [round(41.2 + 0.2 * j, 2) for j in range(52)]
LONS = [round(-5.5 + 0.25 * i, 2) for i in range(63)]
MAXI = {"pm2_5": 400, "pm10": 800, "nitrogen_dioxide": 400, "ozone": 400}
MARGE = 28  # km autour du pays
PAR_REQUETE = 50
MINUTE = 500  # points par minute (limite du service : 600)


def coder(v, maxi):
    if v is None:
        return 255
    return min(254, max(0, round(math.sqrt(max(0.0, v) / maxi) * 254)))


def dedans(x, y, anneaux):
    """Règle pair-impair sur tous les anneaux du pays."""
    c = False
    for a in anneaux:
        for (x1, y1), (x2, y2) in zip(a, a[1:], strict=False):
            if (y1 > y) != (y2 > y) and x < (x2 - x1) * (y - y1) / (y2 - y1) + x1:
                c = not c
    return c


def cellules():
    """Rangs (ligne × 63 + colonne) des points en France ou à moins de MARGE du contour."""
    g = json.loads(GEO.read_text())["geometry"]["coordinates"]
    anneaux = [a for p in g for a in p]
    out = []
    for j, lat in enumerate(LATS):
        kx = 111.32 * math.cos(math.radians(lat))
        for i, lon in enumerate(LONS):
            pres = any(((x - lon) * kx) ** 2 + ((y - lat) * 110.57) ** 2 < MARGE**2 for a in anneaux for x, y in a)
            if pres or dedans(lon, lat, anneaux):
                out.append(j * len(LONS) + i)
    return out


def demander(points):
    q = urllib.parse.urlencode({
        "latitude": ",".join(str(p[0]) for p in points), "longitude": ",".join(str(p[1]) for p in points),
        "hourly": ",".join(MAXI), "domains": "cams_europe", "timezone": "Europe/Paris", "past_days": 1, "forecast_days": 4,
    })
    for essai in range(6):
        try:
            with urllib.request.urlopen(API + q, timeout=120) as r:
                d = json.load(r)
            return d if isinstance(d, list) else [d]
        except urllib.error.HTTPError as e:
            corps = e.read().decode("utf8", "replace")
            if e.code != 429 and e.code < 500:
                raise RuntimeError(f"Open-Meteo {e.code} : {corps[:200]}") from e
            if "aily" in corps:
                sys.exit("Quota du jour atteint chez Open-Meteo : la grille précédente reste en place.")
        except OSError:
            pass
        time.sleep(61 if essai < 3 else 180)
    sys.exit("Open-Meteo ne répond pas : la grille précédente reste en place.")


def main():
    sortie = Path(sys.argv[1])
    sortie.mkdir(parents=True, exist_ok=True)
    cel = cellules()
    pts = [(LATS[c // len(LONS)], LONS[c % len(LONS)]) for c in cel]
    rep = []
    for i in range(0, len(pts), PAR_REQUETE):
        t0 = time.time()
        lot = pts[i : i + PAR_REQUETE]
        rep += demander(lot)
        time.sleep(max(0, 60 * len(lot) / MINUTE - (time.time() - t0)))
    if len(rep) != len(cel):
        sys.exit(f"{len(rep)} réponses pour {len(cel)} points")
    heures = rep[0]["hourly"]["time"]
    maj = datetime.now(timezone.utc).isoformat(timespec="seconds")
    for k, maxi in MAXI.items():
        oct_ = bytes(coder(r["hourly"][k][t], maxi) for t in range(len(heures)) for r in rep)
        manque = oct_.count(255) / len(oct_)
        # les dernières heures de la prévision peuvent manquer ; plus d'un tiers de trous : quelque chose a changé
        if manque > 0.35 or max((b for b in oct_ if b != 255), default=0) < 5:
            sys.exit(f"{k} : {manque:.0%} de valeurs manquantes, rien n'est publié")
        d = {
            "source": "Copernicus CAMS Europe via Open-Meteo (CC BY 4.0)", "maj": maj, "max": maxi, "heures": heures,
            "lat0": LATS[0], "dlat": 0.2, "ny": len(LATS), "lon0": LONS[0], "dlon": 0.25, "nx": len(LONS),
            "cellules": cel, "v": base64.b64encode(oct_).decode(),
        }
        (sortie / f"{k}.json").write_text(json.dumps(d, separators=(",", ":")))
        print(f"{k} : {len(cel)} points, {len(heures)} heures, {manque:.1%} de trous")


if __name__ == "__main__":
    main()
