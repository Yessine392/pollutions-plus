#!/usr/bin/env python3
"""Construit public/data/seveso.json (établissements Seveso) et public/data/accidents.json
(accidents industriels liés à un site Seveso). Bibliothèque standard uniquement.

Sources :
- Sites : API Géorisques des installations classées (ICPE), champ statutSeveso
  (« Seveso seuil haut » / « Seveso seuil bas »). Le filtre statutSeveso de l'API ne répond rien
  (vérifié le 2026-12-19) : on parcourt toutes les pages (100 par page, ~1 400 pages) et on trie ici.
- Accidents : base ARIA du BARPI (ministère de la Transition écologique), export intégral publié sur
  data.gouv.fr (CSV « ; », Windows-1252, ~65 000 événements). Réutilisation non commerciale, en citant
  le BARPI.

ARIA ne dit pas si un accident a eu lieu sur un site Seveso, ni où exactement (commune seulement).
Un accident est retenu quand :
- son résumé cite le statut Seveso (« Seveso », « seuil haut », « seuil bas ») : lien « cité » ;
- ou il touche une installation classée dans une commune qui accueille un site Seveso de la même
  activité (division NAF à deux chiffres, libellés INSEE) : lien « même commune, même activité ».
Dans le second cas, et dans le premier quand la commune n'a qu'un site Seveso, l'accident est placé
sur ce site ; entre les sites quand plusieurs ont la même activité ; sinon au centre de la commune.

Géorisques ne liste que les sites encore suivis : un accident survenu dans une usine depuis fermée (AZF)
ou dans une installation non Seveso (silo de Blaye) échappe aux deux liens. S'ajoutent donc :
- les accidents aux conséquences très graves (4 à 6 sur une des échelles européennes humaine,
  environnementale ou économique) d'une activité industrielle, d'énergie, de déchets, de commerce de gros
  ou de stockage : lien « accident majeur » ;
- les grands accidents racontés par le site (src/data/grands-accidents.json), qui donne aussi la position
  des sites disparus quand une base officielle la publie.
"""
from __future__ import annotations

import csv
import datetime as dt
import io
import json
import math
import re
import struct
import sys
import time
import unicodedata
import urllib.request
from collections import Counter, defaultdict
from pathlib import Path

DATA = Path(__file__).resolve().parent.parent / "public" / "data"
UA = {"User-Agent": "pollutions-plus-data-build"}
API = "https://georisques.gouv.fr/api/v1/installations_classees"
ARIA_DATASET = "https://www.data.gouv.fr/api/1/datasets/mise-a-disposition-de-lintegralite-de-la-base-aria-analyse-recherche-et-information-sur-les-accidents-du-barpi/"
NAF_DBF = "https://www.insee.fr/fr/statistiques/fichier/2120875/naf2008_liste_n{}.dbf"
ARIA_FICHE = "https://www.aria.developpement-durable.gouv.fr/accident/{}/"
GRANDS = json.loads((Path(__file__).resolve().parent.parent / "src" / "data" / "grands-accidents.json").read_text())
ARIA_SITE = "https://www.aria.developpement-durable.gouv.fr/"
# Divisions NAF d'un accident « majeur » : extraction et industrie (05 à 33), énergie (35), déchets (38),
# commerce de gros (46), entreposage et manutention (52). Ni élevages, ni hôpitaux, ni réseaux d'eau potable.
NAF_MAJEUR = {f"{n:02d}" for n in range(5, 34)} | {"35", "38", "46", "52"}
GRAVITE_MAJEURE = 4
CITE = re.compile(r"seveso|seuil haut|seuil bas", re.I)


def get(url: str, timeout: int = 120, tries: int = 4) -> bytes:
    for i in range(tries):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=timeout) as r:
                return r.read()
        except Exception as exc:  # noqa: BLE001
            if i == tries - 1:
                raise
            print(f"  nouvel essai ({exc}) : {url}", file=sys.stderr)
            time.sleep(3 * (i + 1))
    raise RuntimeError("inaccessible")


def norm(s: str | None) -> str:
    s = unicodedata.normalize("NFKD", s or "").encode("ascii", "ignore").decode().upper()
    s = re.sub(r"[^A-Z0-9]+", " ", s).strip()
    s = re.sub(r"\bSTE\b", "SAINTE", s)
    s = re.sub(r"\bST\b", "SAINT", s)
    return s.replace(" ", "")


def dep_of(insee: str) -> str:
    insee = insee or ""
    return insee[:3] if insee.startswith("97") else insee[:2]


def norm_dep(d: str) -> str:
    d = (d or "").strip().upper()
    if d.isdigit() and len(d) == 1:
        d = "0" + d
    return d


# ── Lambert-93 → WGS84 (repli si l'API ne donne pas longitude/latitude) ────────────────────────
def lambert93_to_wgs84(x: float, y: float) -> tuple[float, float]:
    n, c, xs, ys = 0.7256077650532670, 11754255.426096, 700000.0, 12655612.049876
    e, lon0 = 0.0818191910428158, math.radians(3.0)
    dx, dy = x - xs, y - ys
    r = math.hypot(dx, dy)
    gamma = math.atan2(dx, -dy)
    lon = lon0 + gamma / n
    lat_iso = -1 / n * math.log(abs(r / c))
    lat = 2 * math.atan(math.exp(lat_iso)) - math.pi / 2
    for _ in range(12):
        lat = 2 * math.atan(((1 + e * math.sin(lat)) / (1 - e * math.sin(lat))) ** (e / 2) * math.exp(lat_iso)) - math.pi / 2
    return math.degrees(lon), math.degrees(lat)


def in_france(lon, lat) -> bool:
    if not isinstance(lon, (int, float)) or not isinstance(lat, (int, float)):
        return False
    metro = -5.8 <= lon <= 10 and 41.2 <= lat <= 51.3
    drom = (-63 <= lon <= -60.7 and 14.3 <= lat <= 16.6) or (55 <= lon <= 56 and -21.5 <= lat <= -20.8) \
        or (-55 <= lon <= -51 and 2 <= lat <= 6) or (44.9 <= lon <= 45.4 and -13.1 <= lat <= -12.5)
    return metro or drom


# ── Communes : nom et centre (geo.api.gouv.fr, repli sur eau.json) ───────────────────────────
def communes() -> dict[str, tuple[str, float, float]]:
    out: dict[str, tuple[str, float, float]] = {}
    try:
        for c in json.loads(get("https://geo.api.gouv.fr/communes?fields=code,nom,centre&format=json")):
            if c.get("centre"):
                lon, lat = c["centre"]["coordinates"]
                out[c["code"]] = (c["nom"], round(lon, 5), round(lat, 5))
    except Exception as exc:  # noqa: BLE001
        print("geo.api indisponible :", exc)
    if not out:
        eau = json.loads((DATA / "eau.json").read_text())
        for r in eau["rows"]:
            out[r[0]] = (r[1], r[2], r[3])
    print(f"communes : {len(out)}")
    return out


def anciennes_communes(comm) -> dict[tuple[str, str], tuple[str, str, float, float]]:
    """Communes fusionnées : (département, ancien nom) → commune actuelle et centre de l'ancienne."""
    out: dict[tuple[str, str], tuple[str, str, float, float]] = {}
    try:
        for c in json.loads(get("https://geo.api.gouv.fr/communes_associees_deleguees?fields=code,nom,centre,chefLieu&format=json")):
            chef = c.get("chefLieu") or ""
            if c.get("centre") and chef in comm:
                lon, lat = c["centre"]["coordinates"]
                out[(dep_of(c["code"]), norm(c["nom"]))] = (chef, comm[chef][0], round(lon, 5), round(lat, 5))
    except Exception as exc:  # noqa: BLE001
        print("communes déléguées indisponibles :", exc)
    print(f"communes fusionnées : {len(out)}")
    return out


# ── NAF rév. 2 : libellé → division (2 chiffres), fichiers dBase de l'INSEE ────────────────
def read_dbf(raw: bytes) -> list[dict[str, str]]:
    n, hlen, rlen = struct.unpack("<IHH", raw[4:12])
    fields, pos = [], 32
    while raw[pos] != 0x0D:
        name = raw[pos:pos + 11].split(b"\0")[0].decode("cp850", "ignore")
        fields.append((name, raw[pos + 16]))
        pos += 32
    rows = []
    for i in range(n):
        rec = raw[hlen + i * rlen: hlen + (i + 1) * rlen]
        if not rec or rec[0:1] == b"*":
            continue
        row, off = {}, 1
        for name, size in fields:
            txt = rec[off:off + size]
            # les fichiers dBase de l'INSEE sont en page de code DOS 850 (« forestiŠre » en Windows-1252)
            for enc in ("utf-8", "cp850"):
                try:
                    row[name] = txt.decode(enc).strip()
                    break
                except UnicodeDecodeError:
                    continue
            off += size
        rows.append(row)
    return rows


def naf_divisions() -> dict[str, str]:
    out: dict[str, str] = {}
    for lvl in (2, 3, 4, 5):
        try:
            rows = read_dbf(get(NAF_DBF.format(lvl)))
        except Exception as exc:  # noqa: BLE001
            print(f"NAF niveau {lvl} indisponible : {exc}")
            continue
        for r in rows:
            vals = list(r.values())
            code = next((v for v in vals if re.match(r"^\d{2}(\.\d{1,2}[A-Z]?)?$", v)), None)
            lib = max((v for v in vals if v != code), key=len, default="")
            if code and lib:
                out.setdefault(norm(lib), code[:2])
        print(f"NAF niveau {lvl} : {len(rows)} postes")
    return out


# ── Sites Seveso (API Géorisques) ─────────────────────────────────────────────────────────
def seveso_sites(comm) -> list[dict]:
    sites, page, total = [], 1, 1
    etats = Counter()
    while page <= total:
        j = json.loads(get(f"{API}?page={page}&page_size=100"))
        total = j.get("total_pages") or 1
        for d in j.get("data") or []:
            st = d.get("statutSeveso") or ""
            if "seuil" not in st.lower():
                continue
            etats[d.get("etatActivite")] += 1
            lon, lat = d.get("longitude"), d.get("latitude")
            if not in_france(lon, lat) and d.get("coordonneeXAIOT") and str(d.get("systemeCoordonneesAIOT")) == "2154":
                lon, lat = lambert93_to_wgs84(float(d["coordonneeXAIOT"]), float(d["coordonneeYAIOT"]))
            insee = d.get("codeInsee") or ""
            precis = 1
            if not in_france(lon, lat) and insee in comm:
                _, lon, lat = comm[insee]
                precis = 0
            if not in_france(lon, lat):
                continue
            sites.append({
                "aiot": d.get("codeAIOT") or "",
                "nom": (d.get("raisonSociale") or "").strip(),
                "commune": comm.get(insee, (d.get("commune") or "",))[0] or d.get("commune") or "",
                "commune_api": d.get("commune") or "",
                "insee": insee,
                "seuil": "haut" if "haut" in st.lower() else "bas",
                "naf": (d.get("codeNaf") or "")[:2],
                "ied": 1 if d.get("ied") else 0,
                "etat": d.get("etatActivite") or "",
                "lon": round(float(lon), 5),
                "lat": round(float(lat), 5),
                "precis": precis,
            })
        if page % 100 == 0:
            print(f"  ICPE page {page}/{total} : {len(sites)} sites Seveso")
        page += 1
    # une même installation peut apparaître deux fois (pages qui glissent pendant la lecture)
    uniq = {s["aiot"] or f'{s["nom"]}|{s["insee"]}': s for s in sites}
    sites = sorted(uniq.values(), key=lambda s: (s["insee"], s["nom"]))
    print(f"sites Seveso : {len(sites)} ({Counter(s['seuil'] for s in sites)}) ; états : {dict(etats)}")
    return sites


# ── Accidents ARIA ────────────────────────────────────────────────────────────────────────
def aria_csv() -> tuple[str, str]:
    meta = json.loads(get(ARIA_DATASET))
    res = [r for r in meta["resources"] if (r.get("format") or "").lower() == "csv"]
    res.sort(key=lambda r: r.get("created_at") or "", reverse=True)
    if not res:
        raise SystemExit("aucun CSV ARIA sur data.gouv.fr")
    print("ARIA :", res[0]["title"], res[0]["url"])
    raw = get(res[0]["url"], timeout=600)
    for enc in ("utf-8", "cp1252"):
        try:
            return raw.decode(enc), res[0]["title"]
        except UnicodeDecodeError:
            continue
    return raw.decode("cp1252", "replace"), res[0]["title"]


def parse_aria(text: str) -> list[dict[str, str]]:
    lines = text.splitlines(keepends=True)
    start = next(i for i, l in enumerate(lines[:50]) if l.startswith("Titre;"))
    rows = list(csv.DictReader(io.StringIO("".join(lines[start:])), delimiter=";"))
    print(f"ARIA : {len(rows)} événements, colonnes {list(rows[0].keys()) if rows else []}")
    return rows


def echelle(s: str) -> dict[str, int]:
    """« 2H, 0En, 0Ec, 1M » → {'H': 2, 'En': 0, 'Ec': 0, 'M': 1} (échelle européenne des accidents)."""
    out = {"H": 0, "En": 0, "Ec": 0, "M": 0}
    for m in re.finditer(r"(\d)\s*(H|En|Ec|M)\b", s or ""):
        out[m.group(2)] = int(m.group(1))
    return out


def fiche_aria(num: int, url: str | None) -> str:
    """Chemin de la fiche officielle, vide quand c'est l'adresse ordinaire accident/{n}/.

    Un accident qui a une fiche détaillée n'a pas d'adresse ordinaire : accident/21329/ est introuvable et
    accident/1/ (Feyzin) ouvre un tout autre accident. Seule la colonne URL de l'export donne la bonne."""
    m = re.match(r"https?://(?:www\.)?aria\.developpement-durable\.gouv\.fr/((?:accident|fiche_detaillee)/[\w-]+/?)$", (url or "").strip())
    chemin = m.group(1).rstrip("/") + "/" if m else ""
    return "" if chemin == f"accident/{num}/" else chemin


def date_iso(s: str) -> str:
    m = re.match(r"(\d{4})[/-](\d{2})[/-](\d{2})", s or "")
    return f"{m.group(1)}-{m.group(2)}-{m.group(3)}" if m else ""


def lier_accidents(rows, sites, comm, naf, anciennes=None) -> tuple[list[list], dict]:
    by_commune: dict[tuple[str, str], list[int]] = defaultdict(list)
    for i, s in enumerate(sites):
        dep = dep_of(s["insee"])
        for nom in {s["commune"], s["commune_api"]}:
            if nom:
                by_commune[(dep, norm(nom))].append(i)
    # nom de commune → code INSEE (pour placer les accidents cités hors d'une commune Seveso)
    insee_of: dict[tuple[str, str], str] = {}
    for code, (nom, _, _) in comm.items():
        insee_of.setdefault((dep_of(code), norm(nom)), code)

    grands = {g["aria"]: g for g in GRANDS}
    stats = Counter()
    out = []
    today = dt.date.today().isoformat()
    for r in rows:
        if (r.get("Pays") or "").strip().upper() != "FRANCE":
            continue
        types = (r.get("Accident type") or "").split(",")
        if "IC" not in types:
            continue
        stats["france_ic"] += 1
        try:
            num = int(re.sub(r"\D", "", r.get("ARIA Number") or ""))
        except ValueError:
            continue
        e = echelle(r.get("European scale"))
        gravite = max(e["H"], e["En"], e["Ec"])
        grand = grands.get(num)
        dep, town = norm_dep(r.get("Department")), norm(r.get("Town"))
        cands = list(dict.fromkeys(by_commune.get((dep, town), [])))
        contenu = r.get("Contenu") or ""
        cite = bool(CITE.search(contenu)) or bool(CITE.search(r.get("Titre") or ""))
        div = naf.get(norm(r.get("NAF Code")))
        meme = [i for i in cands if div and sites[i]["naf"] == div]
        site = None
        if meme:
            lien = 2 if cite else 1
            site = meme[0] if len(meme) == 1 else None
            if site is None:
                stats["plusieurs_sites"] += 1
        elif cite:
            lien = 2
            site = cands[0] if len(cands) == 1 else None
        elif grand or (gravite >= GRAVITE_MAJEURE and div in NAF_MAJEUR):
            lien = 3
        else:
            continue
        d = date_iso(r.get("Date"))
        if not d or d > today:
            stats["sans_date"] += 1
            continue
        if site is not None:
            s = sites[site]
            lon, lat, insee, commune, aiot = s["lon"], s["lat"], s["insee"], s["commune"], s["aiot"]
        elif len(meme) > 1:
            # plusieurs sites de même activité dans la commune : entre eux, sans en désigner un
            lon = sum(sites[i]["lon"] for i in meme) / len(meme)
            lat = sum(sites[i]["lat"] for i in meme) / len(meme)
            insee, commune, aiot = sites[meme[0]]["insee"], sites[meme[0]]["commune"], ""
        elif grand and "lon" in grand:
            insee, lon, lat, aiot = grand["insee"], grand["lon"], grand["lat"], ""
            commune = comm.get(insee, (grand["commune"],))[0]
        else:
            insee = insee_of.get((dep, town)) or (sites[cands[0]]["insee"] if cands else "")
            # ARIA garde le nom d'époque : une commune fusionnée se retrouve parmi les communes déléguées
            place = (insee, *comm[insee]) if insee in comm else (anciennes or {}).get((dep, town))
            if not place:
                stats["commune_inconnue"] += 1
                continue
            insee, commune, lon, lat = place
            aiot = ""
        stats["majeur" if lien == 3 else "cite" if cite else "meme_activite"] += 1
        stats["sur_site" if site is not None else "entre_sites" if len(meme) > 1 else "position_connue" if grand and "lon" in grand else "centre_commune"] += 1
        # « Rejet prolongé,Incendie,Extended Release,Fire » : les libellés français, puis leur traduction
        evts = [x.strip() for x in (r.get("Event type") or "").split(",") if x.strip()]
        evts = evts[: (len(evts) + 1) // 2]
        out.append([
            num,
            d,
            round(lon, 5),
            round(lat, 5),
            insee,
            commune,
            aiot,
            2 if lien == 3 else 1 if cite else 0,
            gravite,
            e["H"],
            e["En"],
            e["M"],
            (r.get("Titre") or "").replace("?", "’").strip()[:140],
            (r.get("NAF Code") or "").strip()[:80],
            ", ".join(dict.fromkeys(evts))[:60],
            fiche_aria(num, r.get("URL")),
        ])
    out.sort(key=lambda x: x[1], reverse=True)
    return out, dict(stats)


def main():
    comm = communes()
    naf = naf_divisions()
    sites = seveso_sites(comm)
    if len(sites) < 800:
        raise SystemExit(f"trop peu de sites Seveso ({len(sites)}) : API incomplète ?")

    text, titre = aria_csv()
    rows = parse_aria(text)
    acc, stats = lier_accidents(rows, sites, comm, naf, anciennes_communes(comm))
    print("accidents :", len(acc), stats)

    # chaque site : nombre d'accidents placés sur lui et date du dernier
    n_acc, last = Counter(), {}
    for a in acc:
        if a[6]:
            n_acc[a[6]] += 1
            last[a[6]] = max(last.get(a[6], ""), a[1])

    now = dt.datetime.now(dt.timezone.utc).replace(microsecond=0).isoformat()
    seveso = {
        "source": "Géorisques, installations classées (ICPE), ministère de la Transition écologique",
        "url": "https://www.georisques.gouv.fr/risques/installations/donnees",
        "updated": now,
        "total": len(sites),
        "haut": sum(s["seuil"] == "haut" for s in sites),
        "bas": sum(s["seuil"] == "bas" for s in sites),
        "columns": ["nom", "commune", "insee", "seuil", "lon", "lat", "naf", "ied", "etat", "aiot", "accidents", "dernier", "precis"],
        "rows": [
            [s["nom"], s["commune"], s["insee"], s["seuil"], s["lon"], s["lat"], s["naf"], s["ied"], s["etat"], s["aiot"], n_acc.get(s["aiot"], 0), last.get(s["aiot"], ""), s["precis"]]
            for s in sites
        ],
    }
    accidents = {
        "source": f"BARPI, base ARIA ({titre}), ministère de la Transition écologique",
        "url": "https://www.aria.developpement-durable.gouv.fr/",
        "fiche": ARIA_FICHE,
        "licence": "Réutilisation non commerciale, en citant le BARPI",
        "updated": now,
        "methode": "Accidents d'installations classées en France dont le résumé cite le statut Seveso, ou survenus dans une commune "
        "qui accueille un site Seveso de la même activité (division NAF). S'y ajoutent les accidents industriels aux conséquences "
        "très graves (4 à 6 sur l'échelle européenne) survenus ailleurs, par exemple dans une usine depuis fermée. ARIA ne localise qu'à la commune.",
        "stats": stats,
        "columns": ["aria", "date", "lon", "lat", "insee", "commune", "aiot", "cite", "gravite", "humain", "environnement", "matieres", "titre", "activite", "evenements", "fiche"],
        "rows": acc,
    }
    (DATA / "seveso.json").write_text(json.dumps(seveso, ensure_ascii=False, separators=(",", ":")))
    (DATA / "accidents.json").write_text(json.dumps(accidents, ensure_ascii=False, separators=(",", ":")))
    print(f"écrit : seveso.json ({len(sites)} sites), accidents.json ({len(acc)} accidents)")


if __name__ == "__main__":
    main()
