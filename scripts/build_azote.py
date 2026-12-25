#!/usr/bin/env python3
"""Construit public/data/azote.json : l'azote et l'acidité qui retombent de l'air sur les bois, par mailles de 0,1°.

Source : modèle EMEP MSC-W de l'institut météorologique norvégien (MET Norway), licence CC BY 4.0, un rapport par an.
C'est un calcul, pas une mesure. Le modèle donne ce que la pluie apporte (WDEP) et ce qui se dépose par temps sec
(DDEP), différent selon ce qui reçoit : un bois capte plus qu'une prairie. RDN : azote venu de l'ammoniac ;
OXN : azote venu des oxydes d'azote ; SOX : soufre. Unité lue : mg par m² ; écrite : kg par hectare (÷ 100).

scripts/azote_fixe.json (fait à part par azote_fixe.py) donne la surface des milieux dans chaque maille et la
comparaison du modèle aux neuf stations de mesure de la pluie.

Sortie : « mailles », neuf nombres par maille où poussent des feuillus (colonne, ligne, dixièmes de km² de bois,
dixièmes de kg/ha d'azote de l'ammoniac puis des oxydes d'azote sur ces bois, dixièmes de kg/ha au total sur des
résineux, un plan d'eau, une pelouse, rang du département) ; la maille (i, j) va de i/10 à (i+1)/10 degrés est et de
j/10 à (j+1)/10 degrés nord. Bibliothèque standard uniquement. Lancé chaque mois par .github/workflows/data-azote.yml."""
import datetime as dt
import json
import re
import time
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from build_ammoniac import surfaces

RACINE = Path(__file__).resolve().parent.parent
OUT = RACINE / "public" / "data" / "azote.json"
FIXE = RACINE / "scripts" / "azote_fixe.json"
CONTOURS = RACINE / "public" / "data" / "geo" / "departements.geojson"
PAGE = "https://www.emep.int/mscw/mscw_moddata.html"
TDS = "https://thredds.met.no/thredds/"
UA = {"User-Agent": "pollutions-plus-data-build"}
J0, I0, NJ, NI = 110, 245, 105, 155  # coin de la fenêtre lue dans la grille (41° N, 5,5° O) et sa taille
MILIEUX = ("BroadLeaf", "NeedleLeaf", "Water_D", "Seminat")  # même ordre que dans azote_fixe.json
SEUILS = (10, 15)  # charge critique des forêts de feuillus : de 10 à 15 kg/ha/an (Bobbink et al. 2022)


def get(url, essais=4):
    for n in range(essais):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=120) as r:
                return r.read().decode("utf-8", "replace")
        except OSError:
            if n == essais - 1:
                raise
            time.sleep(3 * 2**n)


def millesimes(catalogue):
    """{année: fichier} d'un rapport : météo et émissions de la même année (les calculs provisoires sont écartés)."""
    out = {}
    for f, meteo, emis in re.findall(r'urlPath="(data/EMEP/[^"]*_year\.(\d{4})met_(\d{4})emis[^"]*\.nc)"', catalogue):
        if meteo == emis:
            out[int(meteo)] = f
    return out


def lire_ascii(texte):
    """{variable: {(i, j): valeur}} d'une réponse OPeNDAP en texte ; vérifie que la fenêtre est bien où on la croit."""
    corps = texte.split("-----\n", 1)[1]
    out = {}
    for bloc in re.split(r"\n\s*\n", corps.strip()):
        tete, *lignes = bloc.strip().split("\n")
        nom = tete.split("[")[0].split(".")[-1]
        if nom in ("lat", "lon"):
            debut, attendu = float(lignes[0].split(",")[0]), 41.05 if nom == "lat" else -5.45
            if abs(debut - attendu) > 0.001:
                raise SystemExit(f"grille EMEP décalée : {nom} commence à {debut}")
            continue
        g = out[nom] = {}
        for l in lignes:
            place, *v = l.split(",")
            j = int(place.split("[")[-1].rstrip("]"))
            for i, x in enumerate(v):
                g[i - 55, j + 410] = float(x)
    return out


def depots(fichier, milieux):
    """Dépôts d'une année : (polluant, milieu) → {(i, j): kg/ha}, pluie et temps sec réunis."""
    f = f"[0][{J0}:1:{J0 + NJ - 1}][{I0}:1:{I0 + NI - 1}]".replace("[", "%5B").replace("]", "%5D")
    noms = [f"WDEP_{p}" for p in ("RDN", "OXN", "SOX")] + [f"DDEP_{p}_m2{m}" for p in ("RDN", "OXN", "SOX") for m in milieux]
    q = ",".join([f"{n}.{n}{f}" for n in noms] + [f"lat%5B{J0}:1:{J0}%5D", f"lon%5B{I0}:1:{I0}%5D"])
    g = lire_ascii(get(f"{TDS}dodsC/{fichier}.ascii?{q}"))
    if set(noms) - set(g):
        raise SystemExit(f"{fichier} : il manque {set(noms) - set(g)}")
    if any(len(g[n]) != NI * NJ or not all(0 <= v < 1e5 for v in g[n].values()) for n in noms):
        raise SystemExit(f"{fichier} : fenêtre incomplète ou valeur absente")
    return {(p, m): {k: (v + g[f"WDEP_{p}"][k]) / 100 for k, v in g[f"DDEP_{p}_m2{m}"].items()} for p in ("RDN", "OXN", "SOX") for m in milieux}


def moyenne(valeurs, poids):
    return sum(valeurs[k] * p for k, p in poids.items()) / sum(poids.values())


def audessus(nh, no, bois):
    """Part (%) des bois qui reçoivent plus que chaque seuil."""
    s = sum(bois.values())
    return [round(100 * sum(p for k, p in bois.items() if nh[k] + no[k] > x) / s) for x in SEUILS]


def assembler(d, fixe, deps):
    """Mailles et départements à partir des dépôts de l'année, des surfaces de milieux et des km² par département."""
    bois = {k: s[0] for k, s in fixe.items() if s[0] > 0}
    nh, no = d["RDN", "BroadLeaf"], d["OXN", "BroadLeaf"]
    chez = {}
    for code, _, s in deps:
        for k, v in s.items():
            chez.setdefault(k, {})[code] = v
    liste = []
    for code, nom, s in deps:
        # une maille à cheval donne ses bois à chaque département selon la surface
        p = {k: bois[k] * v / sum(chez[k].values()) for k, v in s.items() if k in bois}
        p = {k: v for k, v in p.items() if v > 0}
        if p:
            liste.append({"code": code, "nom": nom, "bois": round(sum(p.values()), 1), "nh": round(moyenne(nh, p), 1), "no": round(moyenne(no, p), 1)})
    liste.sort(key=lambda x: -(x["nh"] + x["no"]))
    rang = {x["code"]: n for n, x in enumerate(liste)}
    mailles = []
    for k in sorted(bois, key=lambda k: (-k[1], k[0])):
        if k not in chez:  # bord de côte hors du contour simplifié
            continue
        dep = max((v, c) for c, v in chez[k].items())[1]
        if dep not in rang:
            continue
        autres = [round(10 * (d["RDN", m][k] + d["OXN", m][k])) for m in MILIEUX[1:]]
        mailles += [k[0], k[1], max(1, round(bois[k] * 10)), round(nh[k] * 10), round(no[k] * 10), *autres, rang[dep]]
    return mailles, liste


def main():
    cette = dt.date.today().year
    for rapport in range(cette, cette - 3, -1):
        try:
            ans = millesimes(get(f"{TDS}catalog/data/EMEP/{rapport}_Reporting/catalog.xml", 2))
        except OSError:
            continue
        if ans:
            break
    else:
        raise SystemExit("aucun rapport EMEP trouvé")
    if "creativecommons.org/licenses/by/4.0" not in get(PAGE):
        raise SystemExit("la licence CC BY 4.0 n'est plus annoncée sur la page de l'EMEP : à vérifier avant de publier")
    annee, debut = max(ans), 1990
    if set(range(debut, annee + 1)) - set(ans):
        raise SystemExit("il manque des années dans le rapport")
    print(f"rapport {rapport}, année {annee} : {ans[annee]}")
    f = json.loads(FIXE.read_text(encoding="utf-8"))
    m = f["mailles"]
    fixe = {(m[n], m[n + 1]): m[n + 2 : n + 6] for n in range(0, len(m), 6)}
    bois = {k: s[0] for k, s in fixe.items() if s[0] > 0}
    d = depots(ans[annee], MILIEUX)
    with ThreadPoolExecutor(4) as p:
        passe = list(p.map(lambda a: depots(ans[a], MILIEUX[:1]), range(debut, annee + 1)))
    serie = {n: [round(moyenne(x[p, "BroadLeaf"], bois), 2) for x in passe] for n, p in (("nh", "RDN"), ("no", "OXN"), ("so", "SOX"))}
    deps = []
    for t in json.loads(CONTOURS.read_text(encoding="utf-8"))["features"]:
        if not t["properties"]["code"].startswith("97"):
            g = t["geometry"]
            deps.append((t["properties"]["code"], t["properties"]["nom"], surfaces(g["coordinates"] if g["type"] == "MultiPolygon" else [g["coordinates"]])))
    mailles, liste = assembler(d, fixe, deps)
    milieux = [round(moyenne({k: d["RDN", x][k] + d["OXN", x][k] for k in fixe}, {k: s[n] for k, s in fixe.items() if s[n] > 0}), 1) for n, x in enumerate(MILIEUX)]
    sortie = {
        "source": f"MET Norway, modèle EMEP MSC-W, rapport {rapport}",
        "url": PAGE,
        "updated": dt.datetime.now(dt.timezone.utc).isoformat(timespec="seconds"),
        "rapport": rapport,
        "annee": annee,
        "bois": round(sum(bois.values())),
        "seuils": SEUILS,
        "dessus": audessus(d["RDN", "BroadLeaf"], d["OXN", "BroadLeaf"], bois),
        "dessusDebut": audessus(passe[0]["RDN", "BroadLeaf"], passe[0]["OXN", "BroadLeaf"], bois),
        "milieux": milieux,
        "debut": debut,
        "serie": serie,
        "stations": f["stations"],
        "departements": liste,
        "mailles": mailles,
    }
    print(len(mailles) // 9, "mailles", {k: v for k, v in sortie.items() if k not in ("serie", "departements", "mailles", "stations")})
    OUT.write_text(json.dumps(sortie, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")


if __name__ == "__main__":
    main()
