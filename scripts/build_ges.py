#!/usr/bin/env python3
"""Gaz à effet de serre par territoire et par activité → public/data/ges.json (carte « en ballons »).

Source : inventaire territorialisé (IGT) du Citepa pour le ministère chargé de l'écologie, édition 2023, année 2021,
diffusé par l'Ecolab sur data.gouv.fr (Licence Ouverte). C'est une estimation : le total national est réparti entre
les communes par des clés (routes, emplois, cheptels, logements) ; seuls les grands sites industriels y entrent avec
leurs émissions déclarées. Le Citepa ne la juge représentative qu'à partir de l'intercommunalité (EPCI) : le fichier
ne descend donc pas plus bas. Les communes ne servent qu'à placer les bouquets.

L'année 2021 est la dernière publiée : à relancer à la main quand une nouvelle édition paraît.

    python3 scripts/build_ges.py
"""
import collections
import csv
import io
import json
import math
import urllib.request
from datetime import date
from pathlib import Path

JEU = "https://www.data.gouv.fr/api/1/datasets/6931f06c3a3cc103dae27465/"
COMMUNES = "https://geo.api.gouv.fr/communes?fields=code,codeEpci,centre,surface&format=json"
# anciennes communes, encore dessinées sur la carte : elles prennent la valeur de la commune qui les a absorbées
ABSORBEES = "https://geo.api.gouv.fr/communes_associees_deleguees?fields=code,chefLieu&format=json"
SORTIE = Path(__file__).resolve().parents[1] / "public/data/ges.json"
ANNEE = 2021
SECTEURS = ["transports", "industrie", "batiments", "agriculture", "dechets", "energie"]
RANG = {"Transports": 0, "Industrie hors Energie": 1, "Résidentiel": 2, "Tertiaire": 2, "Agriculture": 3, "Déchets": 4, "Energie": 5}
# tonnes par ballon et diamètre d'un ballon (en fraction de la largeur du monde, unité Mercator)
BALLON = {"dep": 500_000, "epci": 50_000}
DIAMETRE = {"dep": 5.6e-4, "epci": 1.2e-4}
GRAND_PARIS = ("75", "92", "93", "94")  # trop serrés pour quatre bouquets


def telecharger(url):
    req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0 (collecte de données ouvertes)"})
    with urllib.request.urlopen(req, timeout=180) as r:
        return r.read()


def lire(texte, maille):
    """{code: [tonnes par secteur]}, {code: nom} pour l'année retenue."""
    v, noms = collections.defaultdict(lambda: [0.0] * 6), {}
    for r in csv.DictReader(io.StringIO(texte)):
        if r["date_mesure"][:4] == str(ANNEE):
            code = r[f"geocode_{maille}"]
            v[code][RANG[r["secteur"]]] += float(r["valeur"])
            noms[code] = r[f"libelle_{maille}"]
    return dict(v), noms


def plus_forts_restes(valeurs, total):
    out = [math.floor(v) for v in valeurs]
    ordre = sorted(range(len(valeurs)), key=lambda i: out[i] - valeurs[i])
    for i in ordre[: total - sum(out)]:
        out[i] += 1
    return out


def arrondir(tableau):
    """Nombres entiers de ballons : le total du pays, celui de chaque territoire et celui de chaque secteur sont
    justes à un ballon près, et chaque case est l'entier juste au-dessous ou juste au-dessus de sa valeur."""
    lignes = plus_forts_restes([sum(r) for r in tableau], round(sum(map(sum, tableau))))
    out = [plus_forts_restes(r, n) for r, n in zip(tableau, lignes)]
    colonnes = [sum(c) for c in zip(*tableau)]
    cible = plus_forts_restes(colonnes, sum(lignes))
    while True:
        ecart = [sum(c) - t for c, t in zip(zip(*out), cible)]
        if not any(ecart):
            return out
        mieux = None
        for j in (j for j in range(len(cible)) if ecart[j] > 0):
            for k in (k for k in range(len(cible)) if ecart[k] < 0):
                for i, (r, o) in enumerate(zip(tableau, out)):
                    if o[j] > r[j] and o[k] < r[k]:
                        cout = (o[k] + 1 - r[k]) - (o[j] - r[j])
                        if mieux is None or cout < mieux[0]:
                            mieux = (cout, i, j, k)
        if mieux is None:
            return out
        _, i, j, k = mieux
        out[i][j] -= 1
        out[i][k] += 1


def mercator(lon, lat):
    return (lon + 180) / 360, 0.5 - math.log(math.tan(math.pi / 4 + math.radians(lat) / 2)) / (2 * math.pi)


def rayon(n):
    """Rayon d'un bouquet de n ballons, en diamètres de ballon (même formule que src/lib/ges.ts)."""
    return 0.489 * math.sqrt(n) + 0.12


def ecarter(ancres, nombres, diametre):
    """Place du centre de chaque bouquet par rapport à son point d'attache, en diamètres (x à l'est, y au nord)."""
    pts = [(x / diametre, -y / diametre) for x, y in ancres]
    r = [rayon(n) for n in nombres]
    but = [(x, y + 1.0 + 1.45 * q) for (x, y), q in zip(pts, r)]
    pos = [list(b) for b in but]
    rmax = max(r)
    for tour in range(260):
        casier = collections.defaultdict(list)
        for i, (x, y) in enumerate(pos):
            casier[int(x // (2 * rmax)), int(y // (2 * rmax))].append(i)
        dep = [[0.0, 0.0] for _ in pos]
        bouge = False
        for (a, b), ici in casier.items():
            voisins = [j for da in (-1, 0, 1) for db in (-1, 0, 1) for j in casier.get((a + da, b + db), ())]
            for i in ici:
                for j in voisins:
                    if i == j:
                        continue
                    dx, dy = pos[i][0] - pos[j][0], pos[i][1] - pos[j][1]
                    d = math.hypot(dx, dy) or 1e-6
                    manque = r[i] + r[j] - d
                    if manque > 0.02:
                        # le plus petit s'écarte le plus
                        p = manque * r[j] ** 2 / (r[i] ** 2 + r[j] ** 2) * 0.45
                        dep[i][0] += dx / d * p
                        dep[i][1] += dy / d * p
                        bouge = True
        rappel = 0.02 if tour < 200 else 0
        for i, p in enumerate(pos):
            p[0] += dep[i][0] + (but[i][0] - p[0]) * rappel
            p[1] += dep[i][1] + (but[i][1] - p[1]) * rappel
        if not bouge and not rappel:
            break
    return [(round(p[0] - x, 2), round(p[1] - y, 2)) for p, (x, y) in zip(pos, pts)]


def territoires(valeurs, noms, membres, communes, centres, maille):
    """Lignes [code, nom, lon, lat, dx, dy, ballons par secteur, tonnes par secteur]."""
    codes = [c for c in valeurs if membres.get(c)]
    perdus = [noms[c] for c in valeurs if not membres.get(c)]
    if perdus:
        print(f"{maille} : {len(perdus)} territoires sans commune connue, laissés de côté : {', '.join(perdus)}")
    ancres = []
    for c in codes:
        pts = [(sum(communes.get(m, [1])), *centres[m]) for m in membres[c]]
        poids = sum(p for p, _, _ in pts) or 1
        ancres.append((sum(p * x for p, x, _ in pts) / poids, sum(p * y for p, _, y in pts) / poids))
    # métropole et outre-mer arrondis à part : les 824 ballons de la métropole ne dépendent pas des autres
    ballons = {}
    for dom in (False, True):
        lot = [c for c in codes if c.startswith("97") == dom] if maille == "dep" else [c for c in codes if membres[c][0].startswith("97") == dom]
        for c, n in zip(lot, arrondir([[t / BALLON[maille] for t in valeurs[c]] for c in lot])):
            ballons[c] = n
    ecarts = ecarter([mercator(*a) for a in ancres], [sum(ballons[c]) for c in codes], DIAMETRE[maille])
    return [[c, noms[c], round(lo, 4), round(la, 4), dx, dy, ballons[c], [round(t) for t in valeurs[c]]] for c, (lo, la), (dx, dy) in zip(codes, ancres, ecarts)]


def main():
    jeu = json.loads(telecharger(JEU))
    fichiers = {m: next(r["url"] for r in jeu["resources"] if r["url"].endswith(f"-secteur-{nom}.csv")) for m, nom in (("dep", "departement"), ("epci", "epci"), ("com", "commune"))}
    dep, noms_dep = lire(telecharger(fichiers["dep"]).decode(), "departement")
    epci, noms_epci = lire(telecharger(fichiers["epci"]).decode(), "epci")
    com, _ = lire(telecharger(fichiers["com"]).decode(), "commune")
    geo = [c for c in json.loads(telecharger(COMMUNES)) if c.get("centre")]
    centres = {c["code"]: c["centre"]["coordinates"] for c in geo}
    km2 = {c["code"]: (c.get("surface") or 0) / 100 for c in geo}

    paris = GRAND_PARIS[0]
    dep[paris] = [sum(t) for t in zip(*(dep.pop(d) for d in GRAND_PARIS))]
    noms_dep[paris] = "Paris et petite couronne"
    m_dep, m_epci = collections.defaultdict(list), collections.defaultdict(list)
    for c in geo:
        d = c["code"][: 3 if c["code"].startswith("97") else 2]
        m_dep[paris if d in GRAND_PARIS else d].append(c["code"])
        if c.get("codeEpci"):
            m_epci[c["codeEpci"]].append(c["code"])

    anciennes = collections.defaultdict(set)
    for a in json.loads(telecharger(ABSORBEES)):
        if a.get("chefLieu") and a["code"] not in centres:
            anciennes[a["chefLieu"]].add(a["code"])

    metro = [sum(t) for t in zip(*(v for d, v in dep.items() if not d.startswith("97")))]
    lignes_epci = territoires(epci, noms_epci, m_epci, com, centres, "epci")
    for r in lignes_epci:
        r.append(round(sum(km2[c] for c in m_epci[r[0]])))
        r.append(" ".join(sorted({a for c in m_epci[r[0]] for a in (c, *anciennes[c])})))
    out = {
        "source": "Citepa pour le ministère chargé de l'écologie, inventaire territorialisé des gaz à effet de serre (IGT, édition 2023), diffusé par l'Ecolab, data.gouv.fr, Licence Ouverte",
        "url": jeu["page"],
        "updated": date.today().isoformat(),
        "annee": ANNEE,
        "secteurs": SECTEURS,
        "ballon": BALLON,
        "diametre": DIAMETRE,
        "metropole": [round(t) for t in metro],
        "outremer": round(sum(sum(v) for d, v in dep.items() if d.startswith("97"))),
        "colonnes": ["code", "nom", "lon", "lat", "dx", "dy", "ballons", "tonnes", "km2", "communes"],
        "dep": territoires(dep, noms_dep, m_dep, com, centres, "dep"),
        "epci": lignes_epci,
    }
    SORTIE.write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")))
    for m in ("dep", "epci"):
        n = [sum(r[6]) for r in out[m]]
        t = sum(sum(r[7]) for r in out[m])
        print(f"{m} : {len(n)} bouquets, {sum(n)} ballons, de {min(n)} à {max(n)}, {t / 1e6:.2f} Mt, sans ballon : {n.count(0)}, écart maximal {max(math.hypot(r[4], r[5] - 1 - 1.45 * rayon(k)) for r, k in zip(out[m], n)):.1f}")
    print(f"{SORTIE.stat().st_size / 1e3:.0f} ko")


if __name__ == "__main__":
    main()
