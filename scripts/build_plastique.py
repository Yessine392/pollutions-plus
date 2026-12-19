#!/usr/bin/env python3
"""Construit public/data/plastique.json : les sites industriels du plastique et les accidents qui
impliquent des plastiques. Bibliothèque standard uniquement.

Sources :
- Sites : API Géorisques des installations classées (ICPE). Chaque installation liste ses rubriques de
  la nomenclature ; on garde celles du plastique (l'API ne filtre pas par rubrique, vérifié le
  2026-12-19 : on parcourt toutes les pages, 100 par page, ~1 400 pages) :
    production      2660 (fabrication, régénération de polymères), 3410-h (IED, matières plastiques de base)
    transformation  2661 (transformation de polymères : plastiques, caoutchouc)
    dechets         2714 (transit, tri de déchets non dangereux de papiers, plastiques, bois…)
    stockage        2662 (stockage de polymères), 2663 (pneumatiques, produits à 50 % de polymères)
- Accidents : base ARIA du BARPI (même export que scripts/build_seveso.py). Un accident d'installation
  classée est retenu quand son titre cite une matière plastique ou que l'activité est la fabrication de
  plastiques (code NAF). ARIA ne localise qu'à la
  commune : l'accident est posé sur le site du plastique de sa commune quand il n'y en a qu'un, sinon
  au centre de la commune.
- Chiffres nationaux : études de l'ADEME (texte fixe, voir ADEME ci-dessous), rappelés dans le panneau.
"""
from __future__ import annotations

import datetime as dt
import json
import re
import sys
from collections import Counter, defaultdict
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import build_seveso as bs  # noqa: E402  (get, communes, ARIA, conversions)

DATA = bs.DATA
API = bs.API

# ordre = priorité quand un site cumule plusieurs activités
CATS = ["production", "transformation", "dechets", "stockage"]
# Accident retenu : titre qui cite un plastique, ou activité (NAF) de fabrication de plastiques.
# Le résumé complet n'est pas lu : il cite souvent une bâche ou un tuyau en PVC sans rapport (vérifié
# le 2026-12-19 : 3 010 accidents avec le résumé, 1 348 avec cette règle).
PLAST = re.compile(
    r"plastique|polym[eè]re|polystyr[eè]ne|poly[ée]thyl[eè]ne|polypropyl[eè]ne|polyur[ée]thane|\bPEHD\b",
    re.I,
)
PLAST_SIGLES = re.compile(r"\bPVC\b|\bPET\b")
NAF_PLAST = re.compile(r"mati[eè]res plastiques|en plastique", re.I)
NAF_EXCLU = re.compile(r"machines|chimiques de base", re.I)
INCENDIE = re.compile(r"incendie|feu\b|fire", re.I)

# Chiffres nationaux rappelés à côté de la carte (vérifiés le 2026-12-19 sur les publications citées)
ADEME = [
    {
        "valeur": "3 sols sur 4",
        "texte": "contiennent des microplastiques : 76 % des 33 sols du réseau RMQS analysés, 15 particules par kg de sol sec en moyenne, surtout du polyéthylène.",
        "source": "ADEME, projet MICROSOF",
        "url": "https://librairie.ademe.fr/economie-circulaire-et-dechets/6572-projet-microsof-recherche-de-microplastiques-dans-33-sols-francais.html",
    },
    {
        "valeur": "18,2 %",
        "texte": "de plastique recyclé dans les plastiques mis en œuvre en France en 2022, contre 14,3 % en 2020. La collecte pour recyclage a progressé de 25 % de 2014 à 2023.",
        "source": "ADEME, Bilan national du recyclage (novembre 2026)",
        "url": "https://data.ademe.fr/datasets/5e7q-gg1ah2jzg6dz222bk9u",
    },
]


def categorie(rubs: list[dict]) -> tuple[set[str], float | None]:
    cats: set[str] = set()
    q = None
    for r in rubs:
        n = str(r.get("numeroRubrique") or "")
        al = str(r.get("alinea") or "").lower()
        if n == "2660" or (n == "3410" and "h" in al):
            cats.add("production")
        elif n == "2661":
            cats.add("transformation")
            # capacité de transformation en t/j quand elle est déclarée ainsi
            try:
                if "t/j" in str(r.get("unite") or "").lower():
                    q = (q or 0) + float(r.get("quantiteTotale") or 0)
            except ValueError:
                pass
        elif n == "2714":
            cats.add("dechets")
        elif n in ("2662", "2663"):
            cats.add("stockage")
    return cats, q


def ferme(etat: str) -> bool:
    e = (etat or "").lower()
    return "cess" in e or "ferm" in e or ("arr" in e and "définitif" in e)


def plastique_sites(comm) -> tuple[list[dict], Counter]:
    sites, page, total = [], 1, 1
    stats: Counter = Counter()
    while page <= total:
        j = json.loads(bs.get(f"{API}?page={page}&page_size=100"))
        total = j.get("total_pages") or 1
        for d in j.get("data") or []:
            cats, q = categorie(d.get("rubriques") or [])
            if not cats:
                continue
            stats["avec_rubrique"] += 1
            etat = d.get("etatActivite") or ""
            if ferme(etat):
                stats["fermes"] += 1
                continue
            lon, lat = d.get("longitude"), d.get("latitude")
            if not bs.in_france(lon, lat) and d.get("coordonneeXAIOT") and str(d.get("systemeCoordonneesAIOT")) == "2154":
                lon, lat = bs.lambert93_to_wgs84(float(d["coordonneeXAIOT"]), float(d["coordonneeYAIOT"]))
            insee = d.get("codeInsee") or ""
            precis = 1
            if not bs.in_france(lon, lat) and insee in comm:
                _, lon, lat = comm[insee]
                precis = 0
            if not bs.in_france(lon, lat):
                stats["hors_france"] += 1
                continue
            cat = next(c for c in CATS if c in cats)
            sites.append({
                "aiot": d.get("codeAIOT") or "",
                "nom": (d.get("raisonSociale") or "").strip(),
                "commune": comm.get(insee, (d.get("commune") or "",))[0] or d.get("commune") or "",
                "commune_api": d.get("commune") or "",
                "insee": insee,
                "cat": cat,
                "cats": sum(1 << CATS.index(c) for c in cats),
                "q": round(q, 1) if q else 0,
                "regime": d.get("regime") or "",
                "seveso": 1 if "seuil" in (d.get("statutSeveso") or "").lower() else 0,
                "ied": 1 if d.get("ied") else 0,
                "lon": round(float(lon), 5),
                "lat": round(float(lat), 5),
                "precis": precis,
            })
        if page % 100 == 0:
            print(f"  ICPE page {page}/{total} : {len(sites)} sites du plastique")
        page += 1
    uniq = {s["aiot"] or f'{s["nom"]}|{s["insee"]}': s for s in sites}
    sites = sorted(uniq.values(), key=lambda s: (s["insee"], s["nom"]))
    print(f"sites du plastique : {len(sites)} {Counter(s['cat'] for s in sites)} ; {dict(stats)}")
    return sites, stats


def cite_plastique(titre: str, naf: str) -> bool:
    if PLAST.search(titre) or PLAST_SIGLES.search(titre):
        return True
    return bool(NAF_PLAST.search(naf) and not NAF_EXCLU.search(naf))


def plastique_accidents(rows, sites, comm) -> tuple[list[list], dict]:
    by_commune: dict[tuple[str, str], list[int]] = defaultdict(list)
    for i, s in enumerate(sites):
        for nom in {s["commune"], s["commune_api"]}:
            if nom:
                by_commune[(bs.dep_of(s["insee"]), bs.norm(nom))].append(i)
    insee_of: dict[tuple[str, str], str] = {}
    for code, (nom, _, _) in comm.items():
        insee_of.setdefault((bs.dep_of(code), bs.norm(nom)), code)

    stats: Counter = Counter()
    out = []
    today = dt.date.today().isoformat()
    for r in rows:
        if (r.get("Pays") or "").strip().upper() != "FRANCE":
            continue
        if "IC" not in (r.get("Accident type") or "").split(","):
            continue
        titre = r.get("Titre") or ""
        if not cite_plastique(titre, r.get("NAF Code") or ""):
            continue
        d = bs.date_iso(r.get("Date"))
        if not d or d > today:
            stats["sans_date"] += 1
            continue
        dep, town = bs.norm_dep(r.get("Department")), bs.norm(r.get("Town"))
        cands = list(dict.fromkeys(by_commune.get((dep, town), [])))
        if len(cands) == 1:
            s = sites[cands[0]]
            lon, lat, insee, commune, aiot = s["lon"], s["lat"], s["insee"], s["commune"], s["aiot"]
            stats["sur_site"] += 1
        else:
            insee = insee_of.get((dep, town)) or (sites[cands[0]]["insee"] if cands else "")
            if insee not in comm:
                stats["commune_inconnue"] += 1
                continue
            commune, lon, lat = comm[insee]
            aiot = ""
            stats["centre_commune"] += 1
        try:
            num = int(re.sub(r"\D", "", r.get("ARIA Number") or ""))
        except ValueError:
            continue
        e = bs.echelle(r.get("European scale"))
        evts = [x.strip() for x in (r.get("Event type") or "").split(",") if x.strip()]
        evts = evts[: (len(evts) + 1) // 2]
        feu = 1 if INCENDIE.search(" ".join(evts)) or INCENDIE.search(titre) else 0
        stats["incendies"] += feu
        out.append([
            num,
            d,
            round(lon, 5),
            round(lat, 5),
            insee,
            commune,
            aiot,
            feu,
            max(e["H"], e["En"], e["Ec"]),
            e["H"],
            e["En"],
            titre.replace("?", "’").strip()[:140],
            (r.get("NAF Code") or "").strip()[:80],
            ", ".join(dict.fromkeys(evts))[:60],
        ])
    out.sort(key=lambda x: x[1], reverse=True)
    stats["total"] = len(out)
    return out, dict(stats)


def main():
    comm = bs.communes()
    sites, sstats = plastique_sites(comm)
    if len(sites) < 3000:
        raise SystemExit(f"trop peu de sites du plastique ({len(sites)}) : API incomplète ?")

    text, titre = bs.aria_csv()
    rows = bs.parse_aria(text)
    acc, astats = plastique_accidents(rows, sites, comm)
    print("accidents plastique :", astats)

    n_acc = Counter(a[6] for a in acc if a[6])
    now = dt.datetime.now(dt.timezone.utc).replace(microsecond=0).isoformat()
    out = {
        "source": "Géorisques, installations classées (ICPE), ministère de la Transition écologique",
        "url": "https://www.georisques.gouv.fr/risques/installations/donnees",
        "updated": now,
        "total": len(sites),
        "categories": {c: sum(s["cat"] == c for s in sites) for c in CATS},
        "methode": "Installations classées en activité ayant au moins une rubrique du plastique : 2660 et 3410-h (production de polymères), "
        "2661 (transformation, plastiques et caoutchouc), 2714 (transit et tri de déchets de papiers, plastiques, bois…), "
        "2662 et 2663 (stockage de polymères et de pneumatiques). Une rubrique dit ce que le site a le droit de faire, pas ce qu'il rejette.",
        "columns": ["nom", "commune", "insee", "cat", "cats", "q", "regime", "seveso", "ied", "lon", "lat", "aiot", "accidents", "precis"],
        "rows": [
            [s["nom"], s["commune"], s["insee"], s["cat"], s["cats"], s["q"], s["regime"], s["seveso"], s["ied"], s["lon"], s["lat"], s["aiot"], n_acc.get(s["aiot"], 0), s["precis"]]
            for s in sites
        ],
        "accidents": {
            "source": f"BARPI, base ARIA ({titre}), ministère de la Transition écologique",
            "url": "https://www.aria.developpement-durable.gouv.fr/",
            "licence": "Réutilisation non commerciale, en citant le BARPI",
            "methode": "Accidents d'installations classées en France dont le titre cite une matière plastique, ou survenus dans une usine de plastiques (code NAF). "
            "ARIA ne localise qu'à la commune.",
            "stats": astats,
            "columns": ["aria", "date", "lon", "lat", "insee", "commune", "aiot", "incendie", "gravite", "humain", "environnement", "titre", "activite", "evenements"],
            "rows": acc,
        },
        "ademe": ADEME,
    }
    (DATA / "plastique.json").write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")))
    print(f"écrit : plastique.json ({len(sites)} sites, {len(acc)} accidents)")


if __name__ == "__main__":
    main()
