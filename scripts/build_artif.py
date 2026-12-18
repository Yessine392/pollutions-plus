#!/usr/bin/env python3
"""Construit les fichiers de l'artificialisation des sols (bibliothèque standard uniquement).

Deux mesures officielles, complémentaires :

1. La consommation d'espaces naturels, agricoles et forestiers (ENAF), mesurée par le Cerema à
   partir des fichiers fonciers pour le Portail national de l'artificialisation : surfaces passées
   chaque année de naturel, agricole ou forestier à urbanisé, par commune et par destination
   (habitat, activité, routes, rail, mixte, inconnue). C'est la mesure de la loi Climat et
   résilience pour 2021-2031 (diviser par deux le rythme de 2011-2021).
2. L'artificialisation et l'imperméabilisation mesurées par l'occupation du sol à grande échelle
   (OCS GE, IGN), agrégées par commune par Mon Diagnostic Artificialisation : part du sol
   artificialisé ou imperméabilisé à deux millésimes (2016-2019 puis 2019-2022 selon les
   départements). C'est la mesure de l'artificialisation nette à partir de 2031.

Sorties dans public/data/ :
- artif.json          léger, pour la carte : par commune [ha consommés, % de la commune consommé,
                      % artificialisé OCS GE, % imperméabilisé OCS GE] et les chiffres nationaux
- artif-communes.json détaillé, lu côté serveur par la fiche commune : série annuelle,
                      destinations, population, millésimes OCS GE, repères départementaux

Pièges vérifiés le 2026-12-18 :
- le dictionnaire du Cerema annonce des hectares mais le fichier 2011-2025 est en m² (artcom1125 =
  naf11art25 / surfcom2025 × 100 avec surfcom en m²) : l'unité est détectée sur les données ;
- chaque millésime du Cerema est un nouveau jeu de données data.gouv (le slug change chaque année) :
  le plus récent est cherché par l'API, avec repli sur la ressource connue ;
- les fichiers OCS GE de Mon Diagnostic Artificialisation ont deux millésimes qui varient selon le
  département (millesimes_1, millesimes_2).

Chaque mesure est indépendante : si l'OCS GE ne répond pas, la consommation est quand même écrite
(et inversement, l'ancien fichier est réutilisé pour la partie en panne).
"""
import csv
import io
import json
import re
import statistics
import sys
import time
import urllib.parse
import urllib.request
from datetime import date
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent / "public" / "data"
OUT = ROOT / "artif.json"
OUT_DETAIL = ROOT / "artif-communes.json"
UA = {"User-Agent": "pollutions-plus-data-build"}
API = "https://www.data.gouv.fr/api/1"
TODAY = date.today().isoformat()

# Repli : ressources connues au 2026-12-18
CONSO_FALLBACK = f"{API}/datasets/r/b258feec-f8ff-4e0a-93b3-baf1fe46ef66"  # conso_com.csv 2011-2025 (COG 2025)
CONSO_PAGE = "https://www.data.gouv.fr/datasets/consommation-despaces-naturels-agricoles-et-forestiers-du-1er-janvier-2011-au-1er-janvier-2025"
OCS_DATASET = "artificialisation-des-sols-donnees-par-region-departement-scot-commune-et-epci"
IMP_DATASET = "impermeabilisation-des-sols-donnees-par-region-departement-scot-commune-et-epci"
OCS_FALLBACK = f"{API}/datasets/r/ef27150e-a799-4fe5-90e2-52a50880ee99"  # Artificialisation par commune (CSV)
IMP_FALLBACK = f"{API}/datasets/r/5317d74e-ed43-470b-bd54-2c87c32d2ef0"  # Imperméabilisation par commune (CSV)

SRC_CONSO = "Cerema, consommation d'espaces naturels, agricoles et forestiers (fichiers fonciers), Portail national de l'artificialisation, data.gouv.fr, Licence Ouverte"
SRC_OCS = "IGN, occupation du sol à grande échelle (OCS GE), agrégée par commune par Mon Diagnostic Artificialisation, data.gouv.fr, Licence Ouverte"


def fetch(url, tries=4, timeout=300):
    for k in range(tries):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=timeout) as r:
                return r.read()
        except Exception as exc:  # noqa: BLE001
            if k == tries - 1:
                raise
            print("  nouvel essai :", exc)
            time.sleep(5 * (k + 1))


def text_of(raw):
    data = raw[3:] if raw.startswith(b"\xef\xbb\xbf") else raw
    try:
        return data.decode("utf-8")
    except UnicodeDecodeError:
        return data.decode("latin-1")


def read_csv(text):
    """Lit un CSV dont le séparateur (virgule, point-virgule, tabulation) n'est pas documenté."""
    head = text[:5000]
    sep = max([",", ";", "\t"], key=head.split("\n")[0].count)
    return list(csv.DictReader(io.StringIO(text), delimiter=sep))


def num(v):
    if v is None:
        return None
    s = str(v).strip().replace("\u202f", "").replace(" ", "")
    if s in ("", "NA", "NaN", "nan", "null", "None", "s", "nd"):
        return None
    try:
        return float(s.replace(",", "."))
    except ValueError:
        return None


def insee_of(v):
    s = str(v or "").strip()
    if not s:
        return None
    if s.isdigit() and len(s) < 5:
        s = s.zfill(5)
    return s.upper() if len(s) == 5 else None


# ── 1. Consommation d'espaces (Cerema) ──────────────────────────────────────────────────────────

def conso_url():
    """Ressource CSV communale du millésime Cerema le plus récent."""
    try:
        q = urllib.parse.urlencode({"organization": "5c812a16634f416583ed1876", "tag": "consommation-espace", "page_size": 50})
        ds = json.loads(fetch(f"{API}/datasets/?{q}", tries=2, timeout=60))["data"]
        best = None
        for d in ds:
            end = (d.get("temporal_coverage") or {}).get("end") or ""
            m = re.search(r"au 1er janvier (\d{4})", d.get("title", ""))
            key = end[:4] or (m.group(1) if m else "")
            for r in d.get("resources", []):
                if r.get("format") == "csv" and re.search(r"conso.?com", r.get("title", ""), re.I):
                    if not best or key > best[0]:
                        best = (key, r["url"], d.get("page"))
        if best:
            print(f"  consommation : millésime {best[0]} -> {best[1]}")
            return best[1], best[2]
    except Exception as exc:  # noqa: BLE001
        print("  recherche du millésime impossible, repli :", exc)
    return CONSO_FALLBACK, CONSO_PAGE


def parse_conso(rows):
    """Lit le tableau communal du Cerema. Retourne (années, communes, unité détectée)."""
    if not rows:
        raise ValueError("fichier vide")
    cols = rows[0].keys()
    years = sorted(int(m.group(1)) for c in cols if (m := re.fullmatch(r"naf(\d\d)art(\d\d)", c)) and int(m.group(2)) == int(m.group(1)) + 1)
    if len(years) < 5:
        raise ValueError(f"colonnes annuelles introuvables : {list(cols)[:30]}")
    y0, y1 = years[0], years[-1] + 1  # flux du 1er janvier 20y0 au 1er janvier 20y1
    tot_col = f"naf{y0:02d}art{y1:02d}"
    surf_col = next((c for c in cols if c.startswith("surfcom")), None)
    pct_col = next((c for c in cols if re.fullmatch(rf"artcom{y0:02d}{y1:02d}", c)), None)

    # Unité : le dictionnaire dit hectares, le fichier 2011-2025 est en m². On compare la part
    # consommée publiée (artcom, %) à celle qu'on recalcule avec la surface communale en m².
    ratios = []
    for r in rows[:5000]:
        t, s, p = num(r.get(tot_col)) if tot_col in cols else None, num(r.get(surf_col)) if surf_col else None, num(r.get(pct_col)) if pct_col else None
        if t and s and p and p > 0.05:
            ratios.append((t / s * 100) / p)
    unit = 1e-4  # m² -> ha
    if ratios:
        med = statistics.median(ratios)
        if 1e-5 < med < 1e-3:
            unit = 1.0  # déjà en hectares
        elif not 0.5 < med < 2:
            print(f"  ATTENTION : unité incertaine (rapport médian {med:.3g}), m² supposés")
    print(f"  unité détectée : {'ha' if unit == 1 else 'm²'} ({len(ratios)} communes comparées)")

    dest = {"hab": "hab", "act": "act", "rou": "infra", "fer": "infra", "mix": "autre", "inc": "autre"}
    out = {}
    for r in rows:
        code = insee_of(r.get("idcom"))
        if not code:
            continue
        annual = [round((num(r.get(f"naf{y:02d}art{y + 1:02d}")) or 0) * unit, 3) for y in years]
        total = sum(annual)
        parts = {"hab": 0.0, "act": 0.0, "infra": 0.0, "autre": 0.0}
        for y in years:
            for k, g in dest.items():
                parts[g] += (num(r.get(f"art{y:02d}{k}{y + 1:02d}")) or 0) * unit
        surf = (num(r.get(surf_col)) or 0) * 1e-4 if surf_col else 0  # surface communale toujours en m²
        out[code] = {
            "nom": (r.get("idcomtxt") or "").strip(),
            "dep": (r.get("iddep") or code[:3 if code.startswith("97") else 2]).strip(),
            "annual": annual,
            "total": total,
            "parts": parts,
            "surf": surf,
            "pop": [num(r.get(c)) for c in ("pop11", "pop22")] if "pop11" in cols and "pop22" in cols else None,
        }
    return [2000 + y for y in years], out


# ── 2. Artificialisation et imperméabilisation OCS GE (Mon Diagnostic Artificialisation) ─────────

def resource_url(dataset, pattern, fallback):
    try:
        d = json.loads(fetch(f"{API}/datasets/{dataset}/", tries=2, timeout=60))
        for r in d.get("resources", []):
            if r.get("format") == "csv" and re.search(pattern, r.get("title", ""), re.I):
                return r["url"]
    except Exception as exc:  # noqa: BLE001
        print("  ressource introuvable par l'API, repli :", exc)
    return fallback


def parse_ocs(rows, kind, surf=None):
    """kind = artif | imper. Retourne {insee: [millésime 1, millésime 2, % 1, % 2, flux net en ha]}.
    `surf` reçoit la surface de chaque commune (m²) quand le fichier la donne."""
    out = {}
    for r in rows:
        code = insee_of(r.get("commune_code") or r.get("code") or r.get("land_id"))
        if not code:
            continue
        m1, m2 = num(r.get("millesimes_1")), num(r.get("millesimes_2"))
        p1, p2 = num(r.get(f"pourcent_{kind}_1")), num(r.get(f"pourcent_{kind}_2"))
        flux = num(r.get("flux_surface_1_2"))
        if p2 is None:
            continue
        if surf is not None:
            surf[code] = num(r.get("commune_surface"))
        out[code] = [int(m1) if m1 else None, int(m2) if m2 else None, round(p1, 2) if p1 is not None else None, round(p2, 2), round(flux / 1e4, 2) if flux is not None else None]
    return out


# ── Paris, Lyon, Marseille : arrondissements regroupés sous le code de la commune ─────────────────
PLM = {"75056": [f"751{i:02d}" for i in range(1, 21)], "69123": [f"6938{i}" for i in range(1, 10)], "13055": [f"132{i:02d}" for i in range(1, 17)]}


def plm_conso(conso):
    for city, arr in PLM.items():
        parts = [conso[a] for a in arr if a in conso]
        if city in conso or not parts:
            continue
        n = len(parts[0]["annual"])
        conso[city] = {
            "nom": {"75056": "Paris", "69123": "Lyon", "13055": "Marseille"}[city],
            "dep": city[:2],
            "annual": [round(sum(p["annual"][j] for p in parts), 3) for j in range(n)],
            "total": sum(p["total"] for p in parts),
            "parts": {g: sum(p["parts"][g] for p in parts) for g in ("hab", "act", "infra", "autre")},
            "surf": sum(p["surf"] for p in parts),
            "pop": [sum(p["pop"][i] or 0 for p in parts) for i in (0, 1)] if all(p["pop"] for p in parts) else None,
        }


def plm_ocs(store, surf):
    """Moyenne des arrondissements pondérée par leur surface (colonne commune_surface)."""
    for city, arr in PLM.items():
        parts = [(store[a], surf.get(a) or 0) for a in arr if a in store]
        tot = sum(w for _, w in parts)
        if city in store or not parts or not tot:
            continue
        o = parts[0][0]
        p1 = sum((x[2] or 0) * w for x, w in parts) / tot
        p2 = sum(x[3] * w for x, w in parts) / tot
        fl = sum(x[4] or 0 for x, _ in parts)
        store[city] = [o[0], o[1], round(p1, 2), round(p2, 2), round(fl, 2)]


# ── Assemblage ──────────────────────────────────────────────────────────────────────────────────

def r1(v):
    return round(v, 1)


def assemble(annees, conso, ocs, imp, sources):
    codes = sorted(set(conso) | set(ocs) | set(imp))
    v = {}
    detail = {}
    for c in codes:
        k = conso.get(c)
        o = ocs.get(c)
        i = imp.get(c)
        ha = round(k["total"], 2) if k else None
        pct = round(k["total"] / k["surf"] * 100, 3) if k and k["surf"] > 0 else None
        v[c] = [ha if ha is None else (round(ha, 1) if ha >= 10 else ha), pct, r1(o[3]) if o else None, r1(i[3]) if i else None]
        detail[c] = [
            k["nom"] if k else "",
            ha,
            *([round(k["parts"][g], 2) for g in ("hab", "act", "infra", "autre")] if k else [None] * 4),
            round(k["surf"], 1) if k else None,
            [round(a, 2) for a in k["annual"]] if k else None,
            *((int(p) if p is not None else None for p in k["pop"]) if k and k["pop"] else (None, None)),
            o,
            i,
        ]

    # Repères : France et départements (consommation rapportée à la surface, moyenne pondérée)
    n_years = len(annees)
    fr_annual = [round(sum(k["annual"][j] for k in conso.values())) for j in range(n_years)]
    fr_total = sum(k["total"] for k in conso.values())
    fr_surf = sum(k["surf"] for k in conso.values())
    fr_parts = {g: round(sum(k["parts"][g] for k in conso.values())) for g in ("hab", "act", "infra", "autre")}
    deps = {}
    for c, k in conso.items():
        d = deps.setdefault(k["dep"], [0.0, 0.0, 0])
        d[0] += k["total"]
        d[1] += k["surf"]
        d[2] += 1

    def wavg(src, surf_of):
        num_, den = 0.0, 0.0
        for c, x in src.items():
            s = surf_of(c)
            if s:
                num_ += x[3] * s
                den += s
        return round(num_ / den, 2) if den else None

    surf_of = lambda c: conso[c]["surf"] if c in conso else 0  # noqa: E731
    france = {
        "ha": round(fr_total),
        "pct": round(fr_total / fr_surf * 100, 3) if fr_surf else None,
        "annuel": fr_annual,
        "parts": fr_parts,
        "ocs": wavg(ocs, surf_of),
        "imp": wavg(imp, surf_of),
        "communes": len(conso),
    }
    # Palmarès : communes qui ont le plus consommé (hectares), avec leur nom
    top = sorted(((c, k) for c, k in conso.items()), key=lambda x: -x[1]["total"])[:8]
    france["top"] = [[c, k["nom"], round(k["total"])] for c, k in top]
    ocs_m = sorted({x[1] for x in ocs.values() if x[1]})

    light = {
        "source": sources["conso"],
        "source_ocs": sources["ocs"],
        "updated": TODAY,
        "periode": [annees[0], annees[-1] + 1],
        "millesimes_ocs": [ocs_m[0], ocs_m[-1]] if ocs_m else None,
        "columns": ["ha", "pct", "ocs", "imp"],
        "france": france,
        "v": v,
    }
    heavy = {
        "source": sources["conso"],
        "source_ocs": sources["ocs"],
        "updated": TODAY,
        "annees": annees,
        "columns": ["nom", "ha", "hab", "act", "infra", "autre", "surf_ha", "annuel", "pop_debut", "pop_fin", "ocs", "imp"],
        "ocs_columns": ["millesime_1", "millesime_2", "pct_1", "pct_2", "flux_ha"],
        "france": {**france, "surf": round(fr_surf)},
        "dep": {d: [round(x[0], 1), round(x[1]), x[2]] for d, x in sorted(deps.items())},
        "v": detail,
    }
    return light, heavy


def previous_detail():
    """Ancien fichier détaillé : sert de repli pour la mesure dont la source est en panne."""
    try:
        return json.loads(OUT_DETAIL.read_text(encoding="utf-8"))
    except Exception:  # noqa: BLE001
        return None


def main():
    prev = previous_detail()
    sources = {"conso": SRC_CONSO, "ocs": SRC_OCS}
    annees, conso = [], {}
    try:
        url, page = conso_url()
        print("Consommation d'espaces :", url)
        annees, conso = parse_conso(read_csv(text_of(fetch(url))))
        plm_conso(conso)
        print(f"  {len(conso)} communes, {annees[0]}-{annees[-1] + 1}")
    except Exception as exc:  # noqa: BLE001
        print("ÉCHEC consommation :", exc)
        if prev:
            annees = prev["annees"]
            for c, r in prev["v"].items():
                if r[1] is None:
                    continue
                conso[c] = {"nom": r[0], "dep": c[:3] if c.startswith("97") else c[:2], "annual": r[7], "total": r[1], "parts": dict(zip(("hab", "act", "infra", "autre"), r[2:6])), "surf": r[6] or 0, "pop": [r[8], r[9]]}
            print(f"  repli sur l'ancien fichier : {len(conso)} communes")
    ocs, imp = {}, {}
    for kind, ds, pat, fb, store, col in (("artif", OCS_DATASET, r"artificialisation par commune", OCS_FALLBACK, ocs, 10), ("imper", IMP_DATASET, r"perm.abilisation par commune", IMP_FALLBACK, imp, 11)):
        try:
            url = resource_url(ds, pat, fb)
            print(f"OCS GE {kind} :", url)
            surf = {}
            store.update(parse_ocs(read_csv(text_of(fetch(url))), kind, surf))
            plm_ocs(store, surf)
            print(f"  {len(store)} communes")
        except Exception as exc:  # noqa: BLE001
            print(f"ÉCHEC OCS GE {kind} :", exc)
            if prev:
                store.update({c: r[col] for c, r in prev["v"].items() if r[col]})
    if not conso and not ocs:
        print("Rien à écrire.")
        sys.exit(1)
    light, heavy = assemble(annees, conso, ocs, imp, sources)
    OUT.write_text(json.dumps(light, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    OUT_DETAIL.write_text(json.dumps(heavy, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    f = light["france"]
    print(f"OK : {len(light['v'])} communes, {f['ha']} ha consommés en France, OCS {f['ocs']} %, imperméabilisé {f['imp']} %")


if __name__ == "__main__":
    main()
