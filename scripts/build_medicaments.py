#!/usr/bin/env python3
"""Construit public/data/medicaments.json : résidus de huit médicaments mesurés dans les rivières.

Source : Hub'Eau « Qualité des cours d'eau » v2 (analyse_pc), données des agences de l'eau et de l'OFB,
Licence Ouverte. Ces huit molécules sont les seules cherchées dans tous les grands bassins.
Du 1er janvier d'il y a trois ans à aujourd'hui. Bibliothèque standard uniquement.

Comparer les points demande une même exigence partout : une molécule est « trouvée » à partir du même seuil
(0,02 µg/L ; 0,05 pour le paracétamol). Certains laboratoires ne voient la metformine qu'à partir de 1 µg/L :
leurs résultats sont écartés, y compris les positifs, sinon seuls leurs dépassements compteraient. Une
molécule cherchée au moins trois fois mais jamais assez finement vaut -1 ; cherchée moins de trois fois, null."""
import datetime as dt
import json
import re
import time
import urllib.parse
import urllib.request
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

API = "https://hubeau.eaufrance.fr/api/v2/qualite_rivieres/analyse_pc"
OUT = Path(__file__).resolve().parent.parent / "public" / "data" / "medicaments.json"
UA = {"User-Agent": "pollutions-plus-data-build"}
FIELDS = "code_station,libelle_station,date_prelevement,resultat,code_remarque,symbole_unite,code_qualification,code_support,code_fraction,longitude,latitude"
# code Sandre, nom, usage, seuil commun (µg/L) ; l'ordre est celui des bulles d'une plaquette
MOLECULES = [
    ("6755", "Metformine", "diabète", 0.02),
    ("5354", "Paracétamol", "douleur, fièvre", 0.05),
    ("5375", "Oxazépam", "anxiété", 0.02),
    ("5296", "Carbamazépine", "épilepsie", 0.02),
    ("5349", "Diclofénac", "inflammation", 0.02),
    ("5356", "Sulfaméthoxazole", "antibiotique", 0.02),
    ("5350", "Ibuprofène", "douleur, fièvre", 0.02),
    ("5353", "Kétoprofène", "inflammation", 0.02),
]
MIN = 3  # prélèvements par molécule
NORME = {"code": "5349", "max": 0.04, "texte": "directive (UE) 2026/805"}  # diclofénac, moyenne annuelle


def get(params, tries=5):
    url = API + "?" + urllib.parse.urlencode(params)
    for k in range(tries):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=120) as r:
                return json.loads(r.read())
        except Exception:  # noqa: BLE001
            if k == tries - 1:
                raise  # une période manquante fausserait les moyennes : mieux vaut garder l'ancien fichier
            time.sleep(4 * (k + 1))


def fetch(code, a, b):
    """Toutes les analyses d'une molécule entre deux dates ; l'API s'arrête à 20 000 lignes."""
    base = {"code_parametre": code, "date_debut_prelevement": a.isoformat(), "date_fin_prelevement": b.isoformat(), "size": 20000, "fields": FIELDS}
    j = get(base)
    if j["count"] > 20000:
        m = a + (b - a) // 2
        return fetch(code, a, m) + fetch(code, m + dt.timedelta(days=1), b)
    if len(j["data"]) != j["count"]:
        raise RuntimeError(f"réponse incomplète : {code} {a} {len(j['data'])}/{j['count']}")
    return j["data"]


def trimestres(debut, fin):
    a = debut
    while a <= fin:
        b = (a + dt.timedelta(days=95)).replace(day=1) - dt.timedelta(days=1)
        yield a, min(b, fin)
        a = b + dt.timedelta(days=1)


def utile(r):
    """Eau brute, en µg/L, résultat non jugé incorrect, station placée."""
    return (
        r.get("resultat") is not None
        and r.get("symbole_unite") == "µg/L"
        and r.get("code_support") == "3"
        and r.get("code_fraction") == "23"
        and r.get("code_qualification") != "2"
        and r.get("longitude") is not None
        and r.get("latitude") is not None
    )


def journees(analyses):
    """{(station, jour, molécule): (valeur, quantifiée)} ; analyses en double : la plus forte quantifiée, sinon la plus fine."""
    par = defaultdict(list)
    for code, r in analyses:
        par[r["code_station"], r["date_prelevement"], code].append((float(r["resultat"]), str(r.get("code_remarque")) == "1"))
    out = {}
    for k, l in par.items():
        q = [v for v, ok in l if ok]
        out[k] = (max(q), True) if q else (min(v for v, _ in l), False)
    return out


def bilan(jours):
    """{station: {molécule: [mesures comparables, trouvées, somme, cherchées, dernière date]}}"""
    seuil = {m[0]: m[3] for m in MOLECULES}
    # un laboratoire qui ne voit pas sous le seuil commun est reconnu à ses « non quantifié » trop hauts, par station et par an
    flou = {(s, j[:4], c) for (s, j, c), (v, q) in jours.items() if not q and v > seuil[c] * 1.0001}
    st = defaultdict(lambda: {c: [0, 0, 0.0, 0, ""] for c in seuil})
    for (s, j, c), (v, q) in jours.items():
        a = st[s][c]
        a[3] += 1
        a[4] = max(a[4], j)
        if (s, j[:4], c) in flou and v > seuil[c]:
            continue
        a[0] += 1
        a[1] += q and v >= seuil[c]
        a[2] += v if q else 0
    return st


def norme(jours):
    """Moyenne par station et par an, un « non quantifié » comptant pour la moitié de sa limite, au moins 4 mesures."""
    par = defaultdict(list)
    for (s, j, c), (v, q) in jours.items():
        if c == NORME["code"] and (q or v / 2 < NORME["max"]):
            par[int(j[:4]), s].append(v if q else v / 2)
    return {k: sum(l) / len(l) for k, l in par.items() if len(l) >= 4}


PETITS = {"À", "Au", "Aux", "De", "Du", "Des", "La", "Le", "Les", "Et", "En", "Sur", "Sous"}


def titre(t):
    """« L'ORB À BÉZIERS » → « L'Orb à Béziers » ; un nom déjà en minuscules reste tel que publié."""
    t = re.sub(r"\s+", " ", t or "").strip()
    if re.sub(r"\bà\b", "À", t) == t.upper():
        t = re.sub(r"(?<=[ -])A(?= )", "À", t.upper())
        mots = re.findall(r"[^\W\d_]+|[\W\d_]+", t)
        for i, m in enumerate(mots):
            m = mots[i] = m.capitalize()
            colle = i + 1 < len(mots) and mots[i + 1][0] in "'’"  # D'Ardres, L'Aa
            if i and (m in PETITS or colle and len(m) == 1):
                mots[i] = m.lower()
        t = "".join(mots)
    return t[:70]


def lignes(st, lieux, moyennes):
    rows = []
    for s, mol in sorted(st.items()):
        if not any(a[3] >= MIN for a in mol.values()):
            continue
        parts, conc, nb = [], [], []
        for c, *_ in MOLECULES:
            n, trouve, somme, cherche, _ = mol[c]
            ok = n >= MIN
            parts.append(round(100 * trouve / n) if ok else -1 if cherche >= MIN else None)
            conc.append(float(f"{somme / n:.3g}") if ok else None)
            nb.append(n if ok else cherche)
        tout = all(mol[c][0] >= MIN for c, *_ in MOLECULES)
        n8 = round(sum(mol[c][1] / mol[c][0] for c, *_ in MOLECULES), 2) if tout else None
        total = float(f"{sum(mol[c][2] / mol[c][0] for c, *_ in MOLECULES):.3g}") if tout else None
        ans = [a for a, x in moyennes if x == s]
        dcl = [max(ans), float(f"{moyennes[max(ans), s]:.3g}")] if ans else None
        nom, lon, lat = lieux[s]
        rows.append([s, titre(nom), round(lon, 5), round(lat, 5), n8, total, parts, conc, nb, max(a[4] for a in mol.values()), dcl])
    return rows


def main():
    fin = dt.date.today()
    debut = dt.date(fin.year - 3, 1, 1)
    demandes = [(c, a, b) for c, *_ in MOLECULES for a, b in trimestres(debut, fin)]
    analyses, lieux = [], {}
    with ThreadPoolExecutor(4) as ex:
        for (c, _, _), l in zip(demandes, ex.map(lambda d: fetch(*d), demandes)):
            for r in filter(utile, l):
                analyses.append((c, r))
                lieux[r["code_station"]] = (r.get("libelle_station"), r["longitude"], r["latitude"])
    jours = journees(analyses)
    moyennes = norme(jours)
    # la dernière année dont la publication est terminée : au moins 80 % des points de la mieux suivie
    compte = defaultdict(int)
    for a, _ in moyennes:
        compte[a] += 1
    an = max(a for a in compte if compte[a] >= 0.8 * max(compte.values()))
    annee = [v for (a, _), v in moyennes.items() if a == an]
    rows = lignes(bilan(jours), lieux, moyennes)
    d = {
        "source": "Hub'Eau, qualité des cours d'eau (agences de l'eau, OFB)",
        "updated": dt.datetime.now(dt.timezone.utc).isoformat(timespec="seconds"),
        "debut": debut.isoformat(),
        "fin": max(r[9] for r in rows),
        "molecules": [list(m) for m in MOLECULES],
        "norme": {**NORME, "annee": an, "points": len(annee), "depassent": sum(v > NORME["max"] for v in annee)},
        "columns": ["code", "nom", "lon", "lat", "n8", "total", "parts", "conc", "mesures", "date", "diclofenac_an"],
        "rows": rows,
    }
    OUT.write_text(json.dumps(d, ensure_ascii=False, separators=(",", ":")))
    print(f"{len(analyses)} analyses, {len(rows)} points dont {sum(r[4] is not None for r in rows)} comparables ; diclofénac {d['norme']}")


if __name__ == "__main__":
    main()
