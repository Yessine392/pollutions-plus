#!/usr/bin/env python3
"""Construit public/data/rocch.json : les contaminants chimiques mesurés dans les coquillages du littoral.

Source : Ifremer, réseau d'observation de la contamination chimique du littoral (ROCCH), jeu
« ROCCH dataset : chemical contaminants levels for shellfish area quality management » (SEANOE,
DOI 10.17882/79255, CC BY 4.0). Un CSV par année, contrôlé : moules et huîtres prélevées chaque année
sur ~200 points du littoral (métropole et outre-mer) pour le classement sanitaire des zones
conchylicoles. Plomb, mercure, cadmium (métaux réglementés), HAP, PCB, dioxines et, depuis 2023,
PFAS réglementés.

Colonnes vues dans le fichier 2025 (collecte du 2026-12-23) : « Lieu de surveillance : Mnémonique »,
« Lieu de surveillance : Libellé », « Passage : Date », « Echantillon : Libellé du taxon support »,
« Résultat : Code paramètre », « Résultat : Valeur de la mesure », « Résultat : Libellé précision »,
« Résultat : Symbole unité de mesure associé au quintuplet », « Résultat : Incertitude », « Résultat :
Symbole de l'unité incertitude », …, « Coordonnées passage : x », « Coordonnées passage : y ».
Colonnes de la notice (export Quadrige plus ancien) : « Lieu : Mnémonique », « Lieu : Libellé »,
« Passage : Latitude (Centroïde) », « Passage : Longitude (Centroïde) », « Passage : Date »
(jj/mm/aaaa), « Echantillon : Taxon support : Libellé », « Résultat : Paramètre : Code »,
« Résultat : Paramètre : Libellé », « Résultat : Valeur quantitative », « Résultat : Précision :
Libellé » (« < » : sous la limite de quantification), « Résultat : Unité : Symbole » (« p.h. » :
poids humide ; sinon poids sec). Les colonnes sont retrouvées par mots-clés (accents, casse et
séparateur indifférents) : si l'une manque, le script s'arrête au lieu de publier un fichier faux.

Pour chaque point : la dernière mesure de chaque paramètre, son unité et sa date. Les métaux sont
comparés aux teneurs maximales européennes pour les mollusques bivalves (règlement (UE) 2023/915,
en mg/kg de poids humide) uniquement quand la mesure est exprimée en poids humide.

Bibliothèque standard uniquement. Lancé chaque mois par .github/workflows/data-rocch.yml.
"""
import csv
import io
import json
import re
import sys
import time
import unicodedata
import urllib.request
from datetime import date
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent / "public" / "data"
OUT = ROOT / "rocch.json"
UA = {"User-Agent": "pollutions-plus-data-build"}
API = "https://www.seanoe.org/api/find-by-id/79255"
PAGE = "https://www.seanoe.org/data/00680/79255/"
SOURCE = "Ifremer, réseau ROCCH (contaminants chimiques dans les coquillages), SEANOE DOI 10.17882/79255, CC BY 4.0"
ANNEES = 3  # les trois derniers fichiers annuels : chaque point garde sa dernière mesure

# Teneurs maximales (UE) 2023/915, mollusques bivalves, mg/kg de poids humide
SEUILS = {"CD": 1.0, "PB": 1.5, "HG": 0.5}
LIBELLES = {"CD": "Cadmium", "PB": "Plomb", "HG": "Mercure"}

csv.field_size_limit(1 << 24)

WANT = {
    "lieu": [("lieu", "mnemonique")],
    "nom": [("lieu", "libelle")],
    "lat": [("latitude",), ("coordonnees", "y")],
    "lon": [("longitude",), ("coordonnees", "x")],
    "date": [("passage", "date"), ("date",)],
    "taxon": [("taxon", "libelle"), ("taxon",)],
    "param": [("parametre", "code")],
    "plib": [("parametre", "libelle")],
    "val": [("valeur", "quantitative"), ("valeur",)],
    "prec": [("precision",)],
    "unite": [("unite", "symbole"), ("unite",)],
}
OPTIONAL = {"taxon", "plib", "prec", "nom"}


def fold(s):
    s = unicodedata.normalize("NFD", (s or "").lstrip("\ufeff")).encode("ascii", "ignore").decode()
    return re.sub(r"[^a-z0-9]+", " ", s.lower()).strip()


def columns(header):
    h = [fold(x) for x in header]
    out = {}
    for key, alts in WANT.items():
        idx = None
        for words in alts:
            # la colonne date du passage ne doit pas attraper « Date d'extraction de la donnée »
            # mots d'une lettre (x, y) : comparés mot à mot ; l'incertitude a sa propre valeur et sa propre unité
            cands = [
                i
                for i, x in enumerate(h)
                if all((w in x.split()) if len(w) == 1 else (w in x) for w in words) and "extraction" not in x and (key not in ("val", "unite") or "incertitude" not in x)
            ]
            if cands:
                idx = cands[0]
                break
        if idx is None and key not in OPTIONAL:
            raise RuntimeError(f"colonne « {key} » introuvable parmi {header}")
        out[key] = idx
    return out


def num(s):
    s = (s or "").strip().replace(",", ".").replace(" ", "")
    try:
        return float(s)
    except ValueError:
        return None


def jour(s):
    s = (s or "").strip()
    m = re.match(r"(\d{2})/(\d{2})/(\d{4})", s)
    if m:
        return f"{m.group(3)}-{m.group(2)}-{m.group(1)}"
    return s[:10] if re.match(r"\d{4}-\d{2}-\d{2}", s) else ""


def humide(unite):
    u = fold(unite)
    return "p h" in u or "ph" in u.split() or "humide" in u


def parse(text):
    """Lignes d'un CSV annuel → dict de mesures ; séparateur deviné sur l'en-tête."""
    first = text.split("\n", 1)[0]
    sep = max([";", ",", "\t"], key=first.count)
    rows = csv.reader(io.StringIO(text), delimiter=sep)
    c = columns(next(rows))
    get = lambda r, k: r[c[k]].strip() if c[k] is not None and c[k] < len(r) else ""  # noqa: E731
    for r in rows:
        if not r or len(r) < 5:
            continue
        v = num(get(r, "val"))
        d = jour(get(r, "date"))
        lieu = get(r, "lieu")
        p = get(r, "param").upper()
        if v is None or not d or not lieu or not p:
            continue
        yield {
            "lieu": lieu,
            "nom": get(r, "nom") or lieu,
            "lat": num(get(r, "lat")),
            "lon": num(get(r, "lon")),
            "date": d,
            "taxon": get(r, "taxon"),
            "param": p,
            "plib": get(r, "plib") or p,
            "val": v,
            "lt": get(r, "prec").startswith("<"),
            "unite": get(r, "unite"),
        }


def build(textes):
    st = {}
    for t in textes:
        for m in parse(t):
            s = st.setdefault(m["lieu"], {"nom": m["nom"], "lat": None, "lon": None, "date": "", "taxon": "", "mes": {}})
            if m["date"] >= s["date"]:
                s["date"], s["taxon"] = m["date"], m["taxon"] or s["taxon"]
                if m["lat"] is not None and m["lon"] is not None:
                    s["lat"], s["lon"] = m["lat"], m["lon"]
            old = s["mes"].get(m["param"])
            if not old or m["date"] >= old[3]:
                s["mes"][m["param"]] = [round(m["val"], 4), m["unite"], 1 if m["lt"] else 0, m["date"], m["plib"]]
    rows = []
    for code, s in sorted(st.items()):
        # coordonnées en degrés (WGS84) : une valeur projetée (Lambert…) serait hors de ces bornes
        if s["lat"] is None or s["lon"] is None or not (-90 <= s["lat"] <= 90 and -180 <= s["lon"] <= 180):
            continue
        # « mesures » : code → [valeur, unité, < limite de quantification, date, libellé]
        rows.append([code, s["nom"], round(s["lon"], 5), round(s["lat"], 5), s["taxon"], s["date"], s["mes"]])
    return rows


def ratio_max(mes):
    """Pire rapport valeur / teneur maximale parmi Cd, Pb, Hg (poids humide seulement), ou None."""
    r = [m[0] / SEUILS[p] for p, m in mes.items() if p in SEUILS and humide(m[1]) and not m[2]]
    return max(r) if r else None


def get(url, timeout=180):
    for k in range(4):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=timeout) as r:
                return r.read()
        except Exception as e:  # noqa: BLE001
            if k == 3:
                raise
            print(f"  essai {k + 1} : {e}", file=sys.stderr)
            time.sleep(5 * (k + 1))


def decode(b):
    try:
        return b.decode("utf-8-sig")
    except UnicodeDecodeError:
        return b.decode("latin-1")


def main():
    meta = json.loads(get(API))
    fichiers = []
    for f in meta.get("files", []):
        lab = (f.get("label") or {}).get("en") or ""
        m = re.search(r"(\d{4})", lab)
        url = f.get("fileUrl") or f.get("url") or ""
        if m and url.lower().endswith(".csv"):
            fichiers.append((int(m.group(1)), url))
    fichiers.sort()
    fichiers = fichiers[-ANNEES:]
    if not fichiers:
        raise RuntimeError("aucun CSV annuel sur SEANOE")
    print("Fichiers :", fichiers)
    textes = [decode(get(u)) for _, u in fichiers]
    rows = build(textes)
    if len(rows) < 50:
        raise RuntimeError(f"seulement {len(rows)} points : fichier suspect, rien n'est écrit")
    payload = {
        "source": SOURCE,
        "url": PAGE,
        "updated": date.today().isoformat(),
        "annees": [a for a, _ in fichiers],
        "seuils": {p: {"libelle": LIBELLES[p], "max": v, "unite": "mg/kg poids humide"} for p, v in SEUILS.items()},
        "columns": ["code", "nom", "lon", "lat", "espece", "date", "mesures"],
        "rows": rows,
    }
    OUT.write_text(json.dumps(payload, ensure_ascii=False, separators=(",", ":")))
    over = sum(1 for r in rows if (ratio_max(r[6]) or 0) > 1)
    print(f"OK : {len(rows)} points, {over} au-dessus d'une teneur maximale -> {OUT}")


if __name__ == "__main__":
    main()
