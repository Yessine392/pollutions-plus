#!/usr/bin/env python3
"""Construit public/data/algues.json et public/data/algues_grille.json : les algues vertes échouées en Bretagne.

Deux sources, jamais mélangées :
  - algues.json, un secteur par ligne : surface échouée moyenne 2008-2024 et nitrates des rivières. Cour des
    comptes, « La lutte contre la prolifération des algues vertes en Bretagne », juillet 2026. Les surfaces
    (tableaux 13 et 14, mesures du CEVA) n'existent que dans le PDF : elles sont recopiées ci-dessous. Les
    nitrates et les séries régionales viennent des CSV publiés avec le rapport (G4, G6, G7, G9).
  - algues_grille.json, la vue de près : grille de 25 m des algues en putréfaction, douze inventaires de 2008 à
    2022. DREAL Bretagne, service WFS de GéoBretagne, Licence Ouverte 2.0.

Pièges : sur les plages, la surface est la moyenne de trois survols dans l'année ; dans les vasières, c'est le
maximum de l'année. Les deux ne se comparent pas directement. Le WFS coupe sans le dire à 50 000 cases : il
est lu par pages. `EFFECTIF` monte à 22 pour douze inventaires, ce n'est donc pas un nombre d'inventaires : on
garde `occ_calcul`, la part de la case couverte, additionnée sur les douze inventaires.

Bibliothèque standard uniquement. Lancé par .github/workflows/data-algues.yml.
"""
import csv
import io
import json
import re
import time
import unicodedata
import urllib.parse
import urllib.request
import zipfile
from datetime import date
from pathlib import Path

DATA = Path(__file__).resolve().parent.parent / "public" / "data"
UA = {"User-Agent": "pollutions-plus-data-build"}
RAPPORT = "https://www.ccomptes.fr/sites/default/files/2026-08/Open%20data_RPTEPP_Algues%20vertes.zip"
WFS = "https://geobretagne.fr/geoserver/dreal_b/wfs"
COUCHE = "dreal_b:algues_vertes_occurences_2008_2022"
PAGE = 20000
INVENTAIRES = 12
PAS = 25  # mètres

# code, nom, milieu, département, surface moyenne 2008-2024 (ha), embouchure (lon, lat), écart de la feuille à
# l'embouchure (km est, nord), nom dans les CSV de nitrates. L'embouchure est lue sur la carte : un repère, pas une
# mesure. L'écart pose la feuille en mer, à côté de ses voisines : un choix de dessin.
SECTEURS = [
    ("saint-brieuc", "Baie de Saint-Brieuc", "plage", "22", 217, -2.68, 48.54, (4, 15), "Saint Brieuc"),
    ("lieue-de-greve", "Lieue de Grève", "plage", "22", 58, -3.60, 48.69, (0, 21), "Lieue-de-Grève"),
    ("douarnenez", "Baie de Douarnenez", "plage", "29", 29.2, -4.29, 48.13, (-7, 1), "Douarnenez"),
    ("la-fresnaye", "Baie de La Fresnaye", "plage", "22", 25, -2.29, 48.65, (-1, 7), "La Fresnaye"),
    ("horn-guillec", "Horn-Guillec", "plage", "29", 16.7, -4.07, 48.70, (-3, 6), "Horn-Guillec"),
    ("quillimadec", "Quillimadec", "plage", "29", 15.7, -4.44, 48.65, (-1, 6), "Quillimadec-Alanan"),
    ("la-foret", "Baie de La Forêt", "plage", "29", 11, -3.97, 47.89, (2, -5), "La Forêt"),
    ("douron", "Douron", "plage", "29", 6.4, -3.66, 48.70, (-1.5, 8), "Douron"),
    ("golfe-du-morbihan", "Golfe du Morbihan", "vasiere", "56", 416, -2.91, 47.55, (-3, -19), "Golfe du Morbihan (56)"),
    ("ria-d-etel", "Ria d'Étel", "vasiere", "56", 199, -3.20, 47.65, (-9, -9), "Ria Etel (56)"),
    ("riviere-de-morlaix", "Rivière de Morlaix", "vasiere", "29", 157, -3.88, 48.68, (2, 24), "Rivière Morlaix (29)"),
    ("la-rance", "La Rance", "vasiere", "35", 123, -2.03, 48.65, (1, 9), "La Rance (35)"),
    ("pont-l-abbe", "Rivière de Pont-l'Abbé", "vasiere", "29", 114, -4.17, 47.85, (-2, -9), "Pont Labbé (29)"),
    ("aulne-elorn", "Aulne et Élorn", "vasiere", "29", 109, -4.36, 48.32, (-26, -3), "Aulne (29)"),
    ("la-penze", "La Penzé", "vasiere", "29", 98, -3.94, 48.69, (-12, 17), "La Penzé (29)"),
    ("rivieres-de-vannes", "Rivières de Vannes", "vasiere", "56", 75, -2.72, 47.61, (6.4, -23.8), "Rivières de Vannes (56)"),
    ("trieux", "Le Trieux", "vasiere", "22", 70, -3.08, 48.85, (-4, 10), "Trieux (22)"),
    ("blavet", "Le Blavet", "vasiere", "56", 70, -3.36, 47.70, (-10, -6), "Blavet (29)"),
    ("aber-wrac-h", "L'Aber Wrac'h", "vasiere", "29", 41, -4.60, 48.61, (-5, 5), "Aber Wrach (29)"),
]
DEPUIS = {"aulne-elorn": 2019}  # surfaces suivies plus tard qu'ailleurs
NITRATES = ("2010", "2015", "2020", "2024")


def telecharger(url, essais=4):
    for i in range(essais):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=180) as r:
                return r.read()
        except OSError:
            if i == essais - 1:
                raise
            time.sleep(5 * 2**i)


def cle(nom):
    """« La Fresnaye  » et « La Fresnaye » : même secteur."""
    s = unicodedata.normalize("NFKD", nom).encode("ascii", "ignore").decode().lower()
    return re.sub(r"[^a-z0-9]+", " ", s).strip()


def tableau(texte):
    """CSV du rapport → {nom de ligne : {année : valeur}}."""
    entete, *lignes = [r for r in csv.reader(io.StringIO(texte.lstrip("\ufeff"))) if r]
    return {cle(r[0]): {a.strip(): float(v) for a, v in zip(entete[1:], r[1:]) if v.strip()} for r in lignes}


def secteurs(baies, vasieres):
    n = {**baies, **vasieres}
    rows = []
    for code, nom, milieu, dep, ha, lon, lat, large, source in SECTEURS:
        v = n.get(cle(source))
        if not v or any(a not in v for a in NITRATES):
            raise RuntimeError(f"nitrates introuvables pour {nom} (« {source} »)")
        rows.append([code, nom, milieu, dep, lat, lon, ha, DEPUIS.get(code, 2008), list(large), *(round(v[a], 1) for a in NITRATES)])
    return rows


def rapport():
    z = zipfile.ZipFile(io.BytesIO(telecharger(RAPPORT)))
    par_nom = {Path(n).name: n for n in z.namelist()}
    lire = lambda g: tableau(z.read(par_nom[g + ".csv"]).decode("utf-8"))
    plages, vasieres = lire("G7")["bretagne"], lire("G9")["ha"]
    annees = [str(a) for a in range(2008, 2025)]
    return {
        "source": "Cour des comptes, La lutte contre la prolifération des algues vertes en Bretagne (juillet 2026)",
        "url": "https://www.ccomptes.fr/fr/publications/la-lutte-contre-la-proliferation-des-algues-vertes-en-bretagne",
        "updated": date.today().isoformat(),
        "periode": [2008, 2024],
        "serie": {"annees": [int(a) for a in annees], "plages": [plages[a] for a in annees], "vasieres": [vasieres[a] for a in annees]},
        "columns": ["code", "nom", "milieu", "dep", "lat", "lon", "ha", "depuis", "large", *("no3_" + a for a in NITRATES)],
        "rows": secteurs(lire("G4"), lire("G6")),
    }


def ranger(cases):
    """[(OBJECTID, x, y, part)] en mètres Lambert 93 → listes compactes, du nord-ouest au sud-est.

    La grille d'origine n'est pas alignée sur le Lambert 93 : chaque case va dans le carré de 25 m qui tient son
    centre (12 m d'écart au plus). Deux cases au même endroit : la plus couverte."""
    vues = {}
    for _, x, y, part in {c[0]: c for c in cases}.values():
        k = (-int(y // PAS), int(x // PAS))
        vues[k] = max(part, vues.get(k, 0))
    # sous 0,05, moins de 3 m² couverts en moyenne : la trace est retirée, comptée dans `traces`
    gardes = sorted((k, v) for k, v in vues.items() if v >= 0.05)
    di, dj, parts, avant = [], [], [], (0, 0)
    for (i, j), v in gardes:
        di.append(i - avant[0])
        dj.append(j - avant[1])
        parts.append(round(v * 100))
        avant = (i, j)
    return {"traces": len(vues) - len(gardes), "di": di, "dj": dj, "parts": parts}


def grille():
    cases, debut = [], 0
    while True:
        q = {"service": "WFS", "version": "2.0.0", "request": "GetFeature", "typeNames": COUCHE, "outputFormat": "application/json", "srsName": "EPSG:2154", "sortBy": "OBJECTID", "count": PAGE, "startIndex": debut}
        d = json.loads(telecharger(WFS + "?" + urllib.parse.urlencode(q)))
        for f in d["features"]:
            p, anneau = f["properties"], f["geometry"]["coordinates"][0][0]
            x, y = zip(*anneau)
            cases.append((p["OBJECTID"], (min(x) + max(x)) / 2, (min(y) + max(y)) / 2, p["occ_calcul"]))
        debut += len(d["features"])
        print(debut, "cases sur", d["totalFeatures"])
        if not d["features"] or debut >= d["totalFeatures"]:
            break
    if debut != d["totalFeatures"]:
        raise RuntimeError("grille incomplète")
    return {
        "source": "DREAL Bretagne, algues vertes en putréfaction, inventaires 2008-2022",
        "url": "https://www.data.gouv.fr/datasets/69b203005b213eaf43a4f8bf",
        "updated": date.today().isoformat(),
        "inventaires": INVENTAIRES,
        "pas": PAS,
        "total": debut,
        **ranger(cases),
    }


def main():
    for nom, d in (("algues", rapport()), ("algues_grille", grille())):
        f = DATA / f"{nom}.json"
        f.write_text(json.dumps(d, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
        print(f.name, f.stat().st_size // 1024, "Ko")


if __name__ == "__main__":
    main()
