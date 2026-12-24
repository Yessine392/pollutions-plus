#!/usr/bin/env python3
"""Construit public/data/pesticides-air.json : les pesticides mesurés dans l'air, lieu par lieu, mois par mois.

Source : base PhytAtmo (Atmo France et associations agréées de surveillance de la qualité de l'air, ODbL),
classeurs publiés sur data.gouv.fr. Seules les six dernières années publiées servent.

Trois choix rendent les lieux comparables :
- la liste des substances cherchées change d'une région et d'une campagne à l'autre : on ne somme que celles
  cherchées dans au moins 80 % des prélèvements, et on écarte les prélèvements où il en manque trop ;
- une substance sous la limite de quantification compte pour zéro (le fichier y met souvent la moitié de la limite) ;
- les prélèvements sont plus nombreux pendant les traitements : on fait d'abord la moyenne de chaque mois.
Un mois sans mesure vaut null, jamais zéro. Les lieux suivis sur moins de neuf mois de l'année sont écartés.

Bibliothèque standard uniquement. Lancé par .github/workflows/data-pesticides-air.yml.
Usage : python scripts/build_pesticides_air.py [dossier de classeurs .xlsx déjà téléchargés]
"""
import datetime as dt
import json
import math
import re
import sys
import tempfile
import time
import unicodedata
import urllib.parse
import urllib.request
import zipfile
from collections import Counter, defaultdict
from pathlib import Path
from xml.etree.ElementTree import iterparse

OUT = Path(__file__).resolve().parent.parent / "public" / "data" / "pesticides-air.json"
UA = {"User-Agent": "pollutions-plus-data-build"}
JEU = "https://www.data.gouv.fr/api/1/datasets/5dfa4d268b4c416bb6270186/"
GEO = "https://geo.api.gouv.fr/communes"
SOURCE = "Atmo France et associations agréées de surveillance de la qualité de l'air (AASQA), base PhytAtmo, ODbL"
FENETRE = 6  # années
PART_COMMUNE = 0.8  # une substance est comparable si elle est cherchée dans cette part des prélèvements
PART_LISTE = 0.9  # un prélèvement compte s'il cherche cette part de la liste
MIN_MOIS = 9
VOISINS_KM = 5  # deux préleveurs plus proches décrivent le même lieu
MIN_LIEUX = 40

FONGICIDES = set("""Boscalid|Difenoconazole|Spiroxamine|Tebuconazole|Cyprodinil|Folpel|Pyrimethanil|Trifloxystrobine|Myclobutanil
Fluopyram|Triadimenol|Fenpropidine|Chlorothalonil|Fluazinam|Epoxiconazole|Cyproconazole|Prochloraz|Iprodione|Tolylfluanide|Diclorane
Fenarimol|Pentachlorophenol|Cymoxanil|Dimethomorphe|Propiconazole|Kresoxim methyl|Fenpropimorphe|Cyazofamide|Quinoxyfen|Fludioxonil
Tetraconazole|Fenbuconazole|Azoxystrobine|Captane|Metrafenone|Fluxapyroxade|Prothioconazole""".replace("\n", "|").split("|"))
INSECTICIDES = set("""Cypermethrine|Chlorpyriphos methyl|Lambda cyhalothrine|Deltamethrine|Etofenprox|Chlorpyriphos ethyl|Lindane|Permethrine
Fipronil|Piperonyl butoxide (PBO)|Bifenthrine|Phosmet|Ethoprophos|Pyrimicarbe|Bromadiolone|Dieldrine|Ethion|Heptachlore|Dimethoate|Mirex
Endrine|Chlordane|Chlordecone|Aldrine|Dicofol|Endosulfan|Abamectine|Cyfluthrine|Tefluthrine|Spirotetramat""".replace("\n", "|").split("|"))
HERBICIDES = set("""2,4-D (ESTERS)|2,4-DB (ESTERS)|Acetochlore|Bromoxynil octanoate|Butraline|Carbetamide|Chlorprophame|Clomazone|Diflufenicanil
Dimethenamide(-p)|Diuron|Flumetraline|Lenacil|Linuron|Metamitrone|Metazachlore|Metolachlore(-s)|Metribuzine|Oryzalin|Oxadiazon|Oxyfluorfene
Pendimethaline|Propyzamide|Prosulfocarbe|Tebuthiuron|Terbutryne|Triallate|Tembotrione|Quinmerac|Terbuthylazine|Aclonifen|Chlortoluron
Flufenacet|Ethofumesate|Napropamide|Trifluraline|Flurochloridone""".replace("\n", "|").split("|"))
FAMILLES = ["herbicides", "fongicides", "insecticides"]


def famille(s: str) -> int | None:
    return 0 if s in HERBICIDES else 1 if s in FONGICIDES else 2 if s in INSECTICIDES else None


# Noms français, tels qu'on les lit ailleurs (la source écrit sans accent)
NOMS = {
    "Metolachlore(-s)": "S-métolachlore", "Pendimethaline": "Pendiméthaline", "Chlorpyriphos methyl": "Chlorpyriphos-méthyl",
    "Chlorpyriphos ethyl": "Chlorpyriphos-éthyl", "Cypermethrine": "Cyperméthrine", "Deltamethrine": "Deltaméthrine", "Permethrine": "Perméthrine",
    "Lambda cyhalothrine": "Lambda-cyhalothrine", "Difenoconazole": "Difénoconazole", "Tebuconazole": "Tébuconazole", "Pyrimethanil": "Pyriméthanil",
    "Dimethenamide(-p)": "Diméthénamide", "Pentachlorophenol": "Pentachlorophénol", "Diflufenicanil": "Diflufénicanil", "Metazachlore": "Métazachlore",
    "2,4-D (ESTERS)": "2,4-D (esters)", "Piperonyl butoxide (PBO)": "Butoxyde de pipéronyle", "Lenacil": "Lénacile", "Metribuzine": "Métribuzine",
    "Metamitrone": "Métamitrone", "Epoxiconazole": "Époxiconazole", "Etofenprox": "Étofenprox", "Acetochlore": "Acétochlore", "Carbetamide": "Carbétamide", "Chlordecone": "Chlordécone",
    "Dimethoate": "Diméthoate", "Ethion": "Éthion", "Flumetraline": "Flumétraline", "Oxyfluorfene": "Oxyfluorfène", "Tebuthiuron": "Tébuthiuron",
    "Triadimenol": "Triadiménol", "Fenarimol": "Fénarimol", "2,4-DB (ESTERS)": "2,4-DB (esters)", "Bromoxynil octanoate": "Bromoxynil (octanoate)",
}


def lire(url: str, essais: int = 5) -> bytes:
    for i in range(essais):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=180) as r:
                return r.read()
        except OSError as e:
            if i == essais - 1:
                raise
            print(f"  nouvel essai ({e})", file=sys.stderr)
            time.sleep(3 * (i + 1))
    raise AssertionError


def sans_accent(t: str) -> str:
    return unicodedata.normalize("NFD", t).encode("ascii", "ignore").decode().lower().strip()


# ── Classeurs ─────────────────────────────────────────────────

NS = "{http://schemas.openxmlformats.org/spreadsheetml/2006/main}"


def lignes(chemin: Path):
    """Lignes de la feuille des mesures (la plus lourde), en dictionnaires {titre de colonne: valeur}."""
    with zipfile.ZipFile(chemin) as z:
        textes: list[str] = []
        if "xl/sharedStrings.xml" in z.namelist():
            with z.open("xl/sharedStrings.xml") as f:
                for _, e in iterparse(f):
                    if e.tag == f"{NS}si":
                        textes.append("".join(t.text or "" for t in e.iter(f"{NS}t")))
                        e.clear()
        feuille = max((i for i in z.infolist() if i.filename.startswith("xl/worksheets/sheet")), key=lambda i: i.file_size)
        titres: dict[str, str] = {}
        with z.open(feuille) as f:
            for _, e in iterparse(f):
                if e.tag != f"{NS}row":
                    continue
                r = {}
                for c in e:
                    v = c.find(f"{NS}v")
                    genre = c.get("t")
                    x = "".join(t.text or "" for t in c.iter(f"{NS}t")) if genre == "inlineStr" else v.text if v is not None else None
                    if x is None:
                        continue
                    r[re.sub(r"\d", "", c.get("r", ""))] = textes[int(x)] if genre == "s" else x
                e.clear()
                if not titres:
                    titres = {k: sans_accent(v) for k, v in r.items()}
                elif r:
                    yield {titres[k]: v for k, v in r.items() if k in titres}


COLONNES = {
    "commune": "commune", "insee": "code insee", "x": "xlamb93", "y": "ylamb93", "debut": "debut prelevement", "fin": "fin prelevement",
    "substance": "substance active", "c": "concentration (ng/m3)", "q": "detection/quantification",
}


def date_excel(v: str) -> dt.datetime:
    try:
        return dt.datetime(1899, 12, 30) + dt.timedelta(days=float(v))
    except ValueError:
        return dt.datetime.fromisoformat(v)


def classeurs(dossier: str | None):
    """(première année, dernière année, chemin ou adresse) des classeurs de mesures."""
    if dossier:
        noms = [(p.name, p) for p in sorted(Path(dossier).glob("*.xlsx"))]
    else:
        noms = [(r["title"], r["url"]) for r in json.loads(lire(JEU))["resources"]]
    out = [(int(m[1]), int(m[2]), ou) for n, ou in noms if (m := re.search(r"(20\d\d)\D(20\d\d)", n))]
    if not out:
        raise SystemExit("Aucun classeur reconnu : les fichiers de la source ont changé de nom.")
    return out


# ── Positions ─────────────────────────────────────────────────


def lambert93(x: float, y: float) -> tuple[float, float]:
    """Lambert 93 → longitude, latitude (IGN, ALG0004) ; la source l'emploie même outre-mer."""
    n, c, xs, ys, e = 0.7256077650, 11754255.426, 700000.0, 12655612.050, 0.08181919112
    r, g = math.hypot(x - xs, y - ys), math.atan2(x - xs, ys - y)
    lon = math.radians(3) + g / n
    iso = -math.log(r / c) / n
    lat = 2 * math.atan(math.exp(iso)) - math.pi / 2
    for _ in range(12):
        s = e * math.sin(lat)
        lat = 2 * math.atan(((1 + s) / (1 - s)) ** (e / 2) * math.exp(iso)) - math.pi / 2
    return math.degrees(lon), math.degrees(lat)


def redresser(x: float) -> float:
    """Sainte-Pazanne : une abscisse saisie avec un chiffre de trop (3 354 120 au lieu de 335 412)."""
    return x / 10 if 1.4e6 < x < 7e6 else x


def nom_commune(insee: str | None, lon: float, lat: float, brut: str) -> tuple[str, str | None]:
    """Nom officiel et code de la commune : par son code, sinon par la position, sinon le nom de la source."""
    for q in ([f"{GEO}/{insee}?fields=nom,code"] if insee else []) + [f"{GEO}?{urllib.parse.urlencode({'lat': round(lat, 5), 'lon': round(lon, 5), 'fields': 'nom,code'})}"]:
        try:
            d = json.loads(lire(q, 2))
            d = d[0] if isinstance(d, list) else d
            return d["nom"], d["code"]
        except (OSError, ValueError, IndexError, KeyError):
            continue
    return brut.replace("_", " ").strip(), insee


# ── Calcul ────────────────────────────────────────────────────


def moyenne(l: list[tuple[list[float], float]]) -> list[float] | None:
    """Moyenne des prélèvements, pondérée par leur durée."""
    t = sum(j for _, j in l)
    return [round(sum(v[f] * j for v, j in l) / t, 3) for f in range(3)] if t else None


def calculer(mesures: list[dict], nommer=nom_commune) -> dict:
    """mesures : commune, insee, x, y, debut, fin, substance, c (ng/m³), quantifie."""
    prel: dict[tuple, dict] = {}
    for m in mesures:
        cle = (m["commune"], m["x"], m["y"], m["debut"])
        p = prel.setdefault(cle, {"fin": m["fin"], "insee": m["insee"], "v": {}})
        p["v"].setdefault(m["substance"], m["c"] if m["quantifie"] else 0.0)
    presence = Counter(s for p in prel.values() for s in p["v"])
    liste = {s for s, n in presence.items() if n >= PART_COMMUNE * len(prel)}
    inconnues = sorted(s for s in liste if famille(s) is None)
    if inconnues:
        raise SystemExit(f"Substances sans famille, à classer dans ce script : {inconnues}")
    gardes = {k: p for k, p in prel.items() if len(liste & p["v"].keys()) >= PART_LISTE * len(liste)}

    # préleveurs voisins : un seul lieu
    points = sorted({k[:3] for k in gardes}, key=str)
    chef = {p: p for p in points}

    def racine(p):
        while chef[p] != p:
            p = chef[p]
        return p

    for i, a in enumerate(points):
        for b in points[:i]:
            if math.hypot(a[1] - b[1], a[2] - b[2]) <= VOISINS_KM * 1000:
                chef[racine(a)] = racine(b)
    groupes = defaultdict(list)
    for k, p in gardes.items():
        groupes[racine(k[:3])].append((k, p))

    lieux, total, lindane = [], Counter(), [0, 0, 0, 0]
    for g in groupes.values():
        mois, sem = defaultdict(list), defaultdict(list)
        sommes, trouves = Counter(), Counter()
        # position : le préleveur le plus suivi
        (brut, x, y), _ = Counter(k[:3] for k, _ in g).most_common(1)[0]
        lon, lat = lambert93(x, y)
        for (_, _, _, debut), p in g:
            v = [0.0, 0.0, 0.0]
            for s in liste & p["v"].keys():
                c = p["v"][s]
                v[famille(s)] += c
                sommes[s] += c
                trouves[s] += c > 0
            jours = max(0.5, (p["fin"] - debut).total_seconds() / 86400)
            milieu = debut + (p["fin"] - debut) / 2
            mois[milieu.month - 1].append((v, jours))
            sem[min(51, (milieu.timetuple().tm_yday - 1) // 7)].append((v, jours))
        if "Lindane" in liste and -6 < lon < 10 and lat > 41:
            cherche = sum("Lindane" in p["v"] for _, p in g)
            lindane = [lindane[0] + (trouves["Lindane"] > 0), lindane[1] + (cherche > 0), lindane[2] + trouves["Lindane"], lindane[3] + cherche]
        if len(mois) < MIN_MOIS:
            continue
        nom, code = nommer(next((p["insee"] for k, p in g if k[:3] == (brut, x, y) and p["insee"]), None), lon, lat, brut)
        t = sum(sommes.values())
        m = [moyenne(mois[i]) if i in mois else None for i in range(12)]
        lieux.append({
            "cle": re.sub(r"[^a-z0-9]+", "-", sans_accent(nom)).strip("-"),
            "nom": nom, "insee": code, "lon": round(lon, 4), "lat": round(lat, 4), "n": len(g),
            "annees": sorted({(k[3] + (p["fin"] - k[3]) / 2).year for k, p in g}),
            "mois": m,
            "sem": [moyenne(sem[i]) if i in sem else None for i in range(52)],
            # substance, famille, part de la somme mesurée (%), prélèvements où elle est quantifiée (%)
            "subst": [[NOMS.get(s, s), famille(s), round(100 * c / t), round(100 * trouves[s] / len(g))] for s, c in sommes.most_common(6) if c > 0 and round(100 * c / t) >= 1] if t else [],
        })
        total.update({s: c / len(g) for s, c in sommes.items()})
    # deux lieux d'une même commune : le second garde un rang dans sa clé
    vus = Counter()
    lieux.sort(key=lambda l: (l["cle"], l["lat"]))
    for l in lieux:
        vus[l["cle"]] += 1
        if vus[l["cle"]] > 1:
            l["cle"] += f"-{vus[l['cle']]}"
    tete = total.most_common(1)[0] if total else ("", 0)
    annees = [a for l in lieux for a in l["annees"]]
    return {
        "source": SOURCE,
        "annees": [min(annees), max(annees)] if annees else [],
        "familles": FAMILLES,
        "substances": sorted((NOMS.get(s, s) for s in liste), key=sans_accent),
        "prelevements": sum(l["n"] for l in lieux),
        "tete": [NOMS.get(tete[0], tete[0]), round(100 * tete[1] / max(1e-9, sum(total.values())))],
        # métropole : lieux où il est quantifié, lieux où il est cherché, prélèvements quantifiés, prélèvements
        "lindane": lindane,
        "lieux": lieux,
    }


def main() -> None:
    dossier = sys.argv[1] if len(sys.argv) > 1 else None
    fichiers = classeurs(dossier)
    derniere = max(b for _, b, _ in fichiers)
    debut = derniere - FENETRE + 1
    mesures = []
    for a, b, ou in fichiers:
        if b < debut:
            continue
        with tempfile.TemporaryDirectory() as tmp:
            chemin = Path(ou) if dossier else Path(tmp) / "mesures.xlsx"
            if not dossier:
                chemin.write_bytes(lire(ou))
            for r in lignes(chemin):
                if not mesures and (manque := [t for t in COLONNES.values() if t not in r and t not in ("code insee", "detection/quantification")]):
                    raise SystemExit(f"Colonnes absentes du classeur : {manque}")
                d = {k: r.get(t, "") for k, t in COLONNES.items()}
                try:
                    deb, fin = date_excel(d["debut"]), date_excel(d["fin"])
                    x, y, c = redresser(float(d["x"])), float(d["y"]), float(d["c"])
                except ValueError:
                    continue
                if deb.year < debut or fin <= deb:
                    continue
                insee = d["insee"].removesuffix(".0")
                mesures.append({"commune": d["commune"], "insee": insee.zfill(5) if insee else None, "x": x, "y": y, "debut": deb, "fin": fin, "substance": d["substance"].strip(), "c": c, "quantifie": not d["q"].strip().startswith("<")})
        print(f"{a}-{b} : {len(mesures)} mesures retenues")
    d = calculer(mesures)
    if len(d["lieux"]) < MIN_LIEUX:
        raise SystemExit(f"{len(d['lieux'])} lieux seulement : rien n'est remplacé")
    d = {"source": d.pop("source"), "updated": dt.date.today().isoformat(), **d}
    OUT.write_text(json.dumps(d, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"{len(d['lieux'])} lieux, {d['prelevements']} prélèvements, {len(d['substances'])} substances, {d['annees']}, {OUT.stat().st_size // 1000} ko")


if __name__ == "__main__":
    main()
