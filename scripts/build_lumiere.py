#!/usr/bin/env python3
"""Construit les fichiers de la pollution lumineuse (bibliothèque standard uniquement).

Source : Cerema, « Cartographie nationale des pratiques d'éclairage nocturne » (data.gouv.fr,
Licence Ouverte 2.0), produite avec DarkSkyLab et l'OFB. Un GeoPackage par commune (métropole et
DROM) qui donne, à partir des images de nuit du satellite VIIRS (Suomi NPP, ~500 m) :
- la radiance moyenne de chaque mois de 2014 à aujourd'hui, en cœur de nuit (nW/cm²/sr) : la
  lumière artificielle que la commune envoie vers le ciel ;
- les changements de pratique détectés : extinction totale (E), extinction partielle ou rénovation
  d'ampleur (R), abandon d'une extinction (A), extension du parc d'éclairage (D), aucun
  changement (X), commune trop sombre pour être suivie (HT, « hors tâche lumineuse »), et leurs dates.

Colonnes vérifiées le 2026-12-19 (table vecteur_extinction_communes, 34 875 communes) : code_insee,
nom, code_dep, code_reg, population, d_extinct, d_renov, d_abandon, d_extens, changes_EP, puis une
colonne par mois « 2014-01 » … « 2025-12 ». Paris 2025 ≈ 47, Lyon ≈ 45, médiane ≈ 0,4.

Sorties dans public/data/ :
- lumiere.json          léger, pour la carte : par commune [radiance de la dernière année,
                        évolution en % depuis les deux premières années, pratique (0 à 5)]
- lumiere-communes.json détaillé, lu côté serveur par la fiche commune : radiance annuelle,
                        pratiques et dates
"""
import json
import re
import sqlite3
import sys
import tempfile
import time
import urllib.request
from datetime import date
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent / "public" / "data"
OUT = ROOT / "lumiere.json"
OUT_DETAIL = ROOT / "lumiere-communes.json"
UA = {"User-Agent": "pollutions-plus-data-build"}
API = "https://www.data.gouv.fr/api/1"
DATASET = "683ef7d1be0f78757411a7fd"  # cartographie-nationale-des-pratiques-declairage-nocturne
FALLBACK = "https://static.data.gouv.fr/resources/cartographie-nationale-des-pratiques-declairage-nocturne/20260615-080637/carte-extinction-maille-communale-2026.gpkg"
SOURCE = "Cerema, cartographie nationale des pratiques d'éclairage nocturne (images VIIRS, avec DarkSkyLab et l'OFB), data.gouv.fr, Licence Ouverte"
TODAY = date.today().isoformat()

# Pratique principale d'une commune (une commune peut cumuler plusieurs lettres) : la plus marquante
# d'abord. L'ordre des entiers est celui de la légende du site.
PRATIQUES = ["E", "R", "A", "D", "X", "HT"]
LIBELLES = {
    "E": "extinction totale en cœur de nuit",
    "R": "extinction partielle ou rénovation de l'éclairage",
    "A": "abandon de l'extinction",
    "D": "extension de l'éclairage",
    "X": "aucun changement détecté",
    "HT": "ciel trop sombre pour être suivi par satellite",
}
# Évolution calculée seulement au-dessus de ce seuil (en dessous, le bruit du capteur domine)
SEUIL_EVOL = 0.3


def fetch_to(url, path, tries=4, timeout=600):
    for i in range(tries):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=timeout) as r, open(path, "wb") as f:
                while True:
                    b = r.read(1 << 20)
                    if not b:
                        break
                    f.write(b)
            return
        except Exception as e:  # réseau capricieux : on réessaie
            print(f"  essai {i + 1} : {e}", file=sys.stderr)
            time.sleep(5 * (i + 1))
    raise RuntimeError(f"téléchargement impossible : {url}")


def gpkg_url():
    """Le fichier est remplacé à chaque mise à jour annuelle : on cherche le plus récent."""
    try:
        with urllib.request.urlopen(urllib.request.Request(f"{API}/datasets/{DATASET}/", headers=UA), timeout=60) as r:
            d = json.load(r)
        res = [x for x in d.get("resources", []) if str(x.get("format", "")).lower() == "gpkg" or str(x.get("url", "")).endswith(".gpkg")]
        res.sort(key=lambda x: x.get("last_modified") or "", reverse=True)
        if res:
            return res[0]["url"], (res[0].get("last_modified") or "")[:10]
    except Exception as e:
        print(f"API data.gouv indisponible ({e}), repli sur la ressource connue", file=sys.stderr)
    return FALLBACK, ""


def dernier_mois(dates):
    """Mois le plus récent d'une liste de dates « 2018-12, 2022-11 » ; "" s'il n'y en a pas."""
    return max(re.findall(r"\d{4}-\d{2}", dates or ""), default="")


def pratique(changes, extinction=None, abandon=None):
    s = (changes or "").strip().upper()
    if s == "HT" or not s:
        return PRATIQUES.index("HT")
    # une commune qui a rallumé après sa dernière extinction n'éteint plus : l'abandon l'emporte
    if "A" in s and "E" in s and dernier_mois(abandon) > dernier_mois(extinction):
        return PRATIQUES.index("A")
    for i, p in enumerate(PRATIQUES[:4]):
        if p in s:
            return i
    return PRATIQUES.index("X")


def r2(v):
    if v is None:
        return None
    return round(v, 2) if v < 10 else round(v, 1)


def main():
    url, maj = gpkg_url()
    print(f"GeoPackage : {url}")
    with tempfile.TemporaryDirectory() as tmp:
        path = Path(tmp) / "lumiere.gpkg"
        fetch_to(url, path)
        db = sqlite3.connect(path)
        table = db.execute("select table_name from gpkg_contents where data_type='features' order by table_name").fetchone()[0]
        cols = [r[1] for r in db.execute(f'pragma table_info("{table}")')]
        mois = sorted(c for c in cols if re.fullmatch(r"\d{4}-\d{2}", c))
        if not mois:
            raise RuntimeError("aucune colonne mensuelle de radiance")
        annees = sorted({int(m[:4]) for m in mois})
        # une année n'est retenue que si elle a au moins 9 mois (la dernière peut être incomplète)
        annees = [a for a in annees if sum(m.startswith(str(a)) for m in mois) >= 9]
        want = ["code_insee", "nom", "population", "d_extinct", "d_renov", "d_abandon", "d_extens", "changes_EP"]
        q = ", ".join(f'"{c}"' for c in want + mois)
        rows = db.execute(f'select {q} from "{table}"').fetchall()
        db.close()

    n = len(want)
    v, detail = {}, {}
    comptes = {p: 0 for p in PRATIQUES}
    pop_ext = 0
    somme = {a: 0.0 for a in annees}
    top = []
    for r in rows:
        code = str(r[0] or "").strip()
        if not re.fullmatch(r"\d[\dAB]\d{3}", code):
            continue
        nom, pop = r[1], r[2] or 0
        dates = {k: (r[3 + i] or "").strip() or None for i, k in enumerate(["E", "R", "A", "D"])}
        p = pratique(r[7], dates["E"], dates["A"])
        comptes[PRATIQUES[p]] += 1
        par_mois = dict(zip(mois, r[n:]))
        serie = []
        for a in annees:
            vals = [x for m, x in par_mois.items() if m.startswith(str(a)) and isinstance(x, (int, float)) and x >= 0]
            serie.append(sum(vals) / len(vals) if vals else None)
        for a, x in zip(annees, serie):
            if x is not None:
                somme[a] += x
        last = next((x for x in reversed(serie) if x is not None), None)
        debut = [x for x in serie[:2] if x is not None]
        fin = [x for x in serie[-2:] if x is not None]
        evol = None
        if debut and fin and sum(debut) / len(debut) >= SEUIL_EVOL:
            b = sum(debut) / len(debut)
            evol = round((sum(fin) / len(fin) - b) / b * 100)
        v[code] = [r2(last), evol, p]
        detail[code] = [nom, pop, [r2(x) for x in serie], (r[7] or "").strip() or None, dates["E"], dates["R"], dates["A"], dates["D"]]
        # habitants des communes en extinction totale : ni les extinctions partielles, ni les abandons
        if p == 0:
            pop_ext += pop
            if pop:
                top.append((code, nom, pop, dates["E"]))

    if len(v) < 30000:
        raise RuntimeError(f"{len(v)} communes seulement")
    # France : somme des radiances moyennes (proxy de la lumière émise), évolution depuis la 1re année
    tot = [round(somme[a]) for a in annees]
    top.sort(key=lambda x: -x[2])
    france = {
        "communes": len(v),
        "pratiques": comptes,
        "pop_extinction": pop_ext,
        "lumiere": tot,
        "evol": round((tot[-1] - tot[0]) / tot[0] * 100) if tot[0] else None,
        "top_extinction": [[c, nom, pop, (d or "").split(",")[0].strip() or None] for c, nom, pop, d in top[:8]],
    }
    meta = {"source": SOURCE, "updated": TODAY, "mise_a_jour_source": maj or None, "annees": annees, "pratiques": [LIBELLES[p] for p in PRATIQUES]}
    OUT.write_text(json.dumps({**meta, "columns": ["radiance", "evol_pct", "pratique"], "france": france, "v": v}, ensure_ascii=False, separators=(",", ":")))
    OUT_DETAIL.write_text(
        json.dumps(
            {**meta, "columns": ["nom", "population", "radiance_annuelle", "changes", "d_extinction", "d_renovation", "d_abandon", "d_extension"], "france": france, "v": detail},
            ensure_ascii=False,
            separators=(",", ":"),
        )
    )
    print(f"{len(v)} communes, années {annees[0]}-{annees[-1]}, pratiques {comptes}, lumière totale {tot[0]} → {tot[-1]} ({france['evol']} %)")


if __name__ == "__main__":
    main()
