#!/usr/bin/env python3
"""Construit public/data/ammoniac.json : l'ammoniac que l'agriculture envoie dans l'air, par mailles de 0,1°.

Source : inventaire officiel de la France, réparti sur la grille EMEP par le CEIP (centre des inventaires
d'émissions de la convention sur la pollution atmosphérique), licence CC BY 4.0. Un fichier par an, publié en juin.
Deux secteurs :
  K_AgriLivestock : bâtiments d'élevage et stockage des déjections ;
  L_AgriOther     : engrais, épandage des fumiers et lisiers, pâture (l'élevage y a donc aussi sa part).

Ce sont des estimations. La répartition entre mailles a changé de méthode au fil des ans : comparer deux années
maille par maille n'aurait pas de sens, seul le dernier millésime est gardé.

Sortie : « mailles », six nombres par maille (colonne, ligne, km² de terre, kg des bâtiments, kg des champs, rang du
département qui en couvre le plus) ; la maille (i, j) va de i/10 à (i+1)/10 degrés est et de j/10 à (j+1)/10 degrés nord. « departements » : les mêmes sommes
par département, la maille à cheval étant partagée selon la surface.
Bibliothèque standard uniquement. Lancé chaque mois par .github/workflows/data-ammoniac.yml."""
import datetime as dt
import io
import json
import math
import re
import urllib.request
import zipfile
from pathlib import Path

RACINE = Path(__file__).resolve().parent.parent
OUT = RACINE / "public" / "data" / "ammoniac.json"
CONTOURS = RACINE / "public" / "data" / "geo" / "departements.geojson"
PAGE = "https://www.ceip.at/the-emep-grid/gridded-emissions/nh3"
UA = {"User-Agent": "pollutions-plus-data-build"}
SECTEURS = ("K_AgriLivestock", "L_AgriOther")
RAYON = 6371.0088  # km


def get(url, timeout=300):
    with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=timeout) as r:
        return r.read()


def dernier(page):
    """(année, adresse) du millésime le plus récent, dans l'édition la plus récente."""
    liens = re.findall(r'href="(https://webdab[^"]*/gridding(\d{4})/(\d{4})/NH3_\d{4}_GRID_\d{4}\.zip[^"]*)"', page)
    if not liens:
        raise SystemExit("aucun fichier trouvé sur la page du CEIP")
    url, _, annee = max(liens, key=lambda x: (x[1], x[2]))
    return int(annee), url


def lire(texte):
    """{(i, j): tonnes} pour la France, à partir d'un fichier « ISO2;YEAR;SECTOR;POLLUTANT;LONGITUDE;LATITUDE;UNIT;EMISSION »."""
    out = {}
    for ligne in texte.splitlines():
        if not ligne.startswith("FR;"):
            continue
        _, _, _, polluant, lon, lat, unite, v = ligne.split(";")
        if polluant != "NH3" or unite != "Mg":
            raise SystemExit(f"ligne inattendue : {ligne}")
        out[math.floor(float(lon) * 10), math.floor(float(lat) * 10)] = float(v)
    return out


def couper(anneau, axe, borne, garder_plus):
    """Sutherland-Hodgman : la part d'un anneau d'un côté d'une droite x = borne (axe 0) ou y = borne (axe 1)."""
    out = []
    dedans = (lambda p: p[axe] >= borne) if garder_plus else (lambda p: p[axe] <= borne)
    for a, b in zip(anneau, anneau[1:] + anneau[:1]):
        if dedans(a):
            out.append(a)
        if dedans(a) != dedans(b):
            t = (borne - a[axe]) / (b[axe] - a[axe])
            p = [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])]
            p[axe] = borne
            out.append(p)
    return out


def km2(anneau):
    """Surface signée d'un anneau (degrés), dans une projection cylindrique qui garde les surfaces."""
    p = [(math.radians(x), math.sin(math.radians(y))) for x, y in anneau]
    return sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(p, p[1:] + p[:1])) / 2 * RAYON**2


def surfaces(polygones):
    """{(i, j): km²} : surface d'un ensemble de polygones GeoJSON dans chaque maille."""
    out = {}
    for poly in polygones:
        for n, brut in enumerate(poly):
            anneau = [list(p[:2]) for p in (brut[:-1] if brut[0] == brut[-1] else brut)]
            signe = 1 if n == 0 else -1  # premier anneau : le bord ; suivants : les trous
            for i in range(math.floor(min(p[0] for p in anneau) * 10), math.floor(max(p[0] for p in anneau) * 10) + 1):
                bande = couper(couper(anneau, 0, i / 10, True), 0, (i + 1) / 10, False)
                if len(bande) < 3:
                    continue
                for j in range(math.floor(min(p[1] for p in bande) * 10), math.floor(max(p[1] for p in bande) * 10) + 1):
                    c = couper(couper(bande, 1, j / 10, True), 1, (j + 1) / 10, False)
                    if len(c) >= 3:
                        out[i, j] = out.get((i, j), 0) + signe * abs(km2(c))
    return {k: v for k, v in out.items() if v > 0.01}


def assembler(bat, champs, deps):
    """bat, champs : {(i, j): tonnes} ; deps : [(code, nom, {(i, j): km²})]."""
    terre = {}
    for _, _, s in deps:
        for k, v in s.items():
            terre[k] = terre.get(k, 0) + v
    liste = []
    for code, nom, s in deps:
        b = sum(bat.get(k, 0) * v / terre[k] for k, v in s.items())
        c = sum(champs.get(k, 0) * v / terre[k] for k, v in s.items())
        liste.append({"code": code, "nom": nom, "km2": round(sum(s.values())), "bat": round(b), "champs": round(c)})
    liste.sort(key=lambda d: -(d["bat"] + d["champs"]) / d["km2"])
    rang = {d["code"]: n for n, d in enumerate(liste)}
    chez = {}
    for code, _, s in deps:
        for k, v in s.items():
            chez[k] = max(chez.get(k, (0, 0)), (v, rang[code]))
    mailles, perdu = [], 0.0
    for k in sorted(set(bat) | set(champs), key=lambda k: (-k[1], k[0])):
        b, c = bat.get(k, 0), champs.get(k, 0)
        if k not in terre:  # au large, ou au-delà de la frontière dessinée
            perdu += b + c
            continue
        mailles += [k[0], k[1], round(terre[k], 1) or 0.1, round(b * 1000), round(c * 1000), chez[k][1]]
    return mailles, liste, perdu


def main():
    annee, url = dernier(get(PAGE).decode("utf-8", "replace"))
    print(f"millésime {annee} : {url}")
    z = zipfile.ZipFile(io.BytesIO(get(url)))
    textes = {s: z.read(next(n for n in z.namelist() if s in n)).decode("utf-8-sig", "replace") for s in SECTEURS}
    if not all("CC BY 4.0" in t[:1000] for t in textes.values()):
        raise SystemExit("la licence CC BY 4.0 n'est plus annoncée en tête des fichiers : à vérifier avant de publier")
    bat, champs = (lire(textes[s]) for s in SECTEURS)
    deps = []
    for f in json.loads(CONTOURS.read_text(encoding="utf-8"))["features"]:
        if f["properties"]["code"].startswith("97"):
            continue  # l'inventaire EMEP s'arrête à la métropole
        g = f["geometry"]
        deps.append((f["properties"]["code"], f["properties"]["nom"], surfaces(g["coordinates"] if g["type"] == "MultiPolygon" else [g["coordinates"]])))
    mailles, liste, perdu = assembler(bat, champs, deps)
    total = sum(bat.values()) + sum(champs.values())
    print(f"{len(mailles) // 6} mailles, {total:.0f} t, dont {perdu:.0f} t hors du contour")
    if perdu > 0.01 * total:
        raise SystemExit("plus de 1 % des émissions tombent hors du contour : grille ou contour décalés")
    OUT.write_text(
        json.dumps(
            {
                "source": "EMEP/CEIP, émissions d'ammoniac réparties sur la grille EMEP, d'après l'inventaire officiel de la France",
                "url": PAGE,
                "updated": dt.datetime.now(dt.timezone.utc).isoformat(timespec="seconds"),
                "annee": annee,
                "pas": 0.1,
                "bat": round(sum(bat.values())),
                "champs": round(sum(champs.values())),
                "km2": sum(d["km2"] for d in liste),
                "departements": liste,
                "mailles": mailles,
            },
            ensure_ascii=False,
            separators=(",", ":"),
        ),
        encoding="utf-8",
    )


if __name__ == "__main__":
    main()
