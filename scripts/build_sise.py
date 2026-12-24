#!/usr/bin/env python3
"""Construit public/data/sise.json : le contrôle sanitaire complet de l'eau du robinet, par commune.

Source : ministère de la Santé, base SISE-Eaux, « Résultats du contrôle sanitaire de l'eau distribuée
commune par commune » (data.gouv.fr, Licence Ouverte 2.0). Un ZIP par année (dis-AAAA.zip, l'année
en cours est remplacée chaque mois), avec trois tables :
- UDI_COM (inseecommune, nomcommune, cdreseau…) : quelles unités de distribution (UDI) servent
  quelles communes ;
- PLV (cdreseau, referenceprel, dateprel, plvconformitebacterio, plvconformitechimique…) : un
  prélèvement et ses conclusions de conformité aux limites de qualité (C conforme, N non conforme,
  D au-dessus de la limite sous dérogation, S sans objet) ;
- RESULT (referenceprel, cdparametresiseeaux, cdparametre, libmajparametre, valtraduite,
  limitequal…) : chaque analyse.

Contrairement à l'API Hub'Eau (une requête par paramètre, plafonnée), les fichiers donnent tout :
- le taux de conformité de chaque commune sur 12 mois, bactériologique et physico-chimique : ce que
  l'ARS conclut vraiment, et non un comptage de polluants ;
- les paramètres qui ont dépassé leur limite de qualité (les plus fréquents par commune) ;
- l'acide trifluoroacétique (TFA, code SISE « TFA », Sandre 8858), le plus petit et le plus répandu
  des PFAS, hors de la somme des 20 PFAS réglementés.

Les noms de colonnes sont cherchés parmi plusieurs variantes (ils ont changé au fil des années) et le
séparateur est deviné sur l'en-tête : si une table manque, le script s'arrête avec un message clair
plutôt que de publier un fichier faux.

Bibliothèque standard uniquement. Lancé chaque mois par .github/workflows/data-sise.yml.
"""
import csv
import datetime as dt
import io
import json
import re
import sys
import tempfile
import time
import urllib.request
import zipfile
from collections import Counter, defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent / "public" / "data"
OUT = ROOT / "sise.json"
UA = {"User-Agent": "pollutions-plus-data-build"}
API = "https://www.data.gouv.fr/api/1"
DATASET = "5cf8d9ed8b4c4110294c841d"  # resultats-du-controle-sanitaire-de-leau-distribuee-commune-par-commune
PAGE = "https://www.data.gouv.fr/datasets/resultats-du-controle-sanitaire-de-leau-distribuee-commune-par-commune"
GEO = "https://geo.api.gouv.fr/communes?fields=code,nom,centre&format=json&type=commune-actuelle"
SOURCE = "Ministère de la Santé, contrôle sanitaire de l'eau distribuée (base SISE-Eaux des ARS), data.gouv.fr, Licence Ouverte 2.0"

TFA_CODES = {"TFA", "8858"}
# Pas de limite réglementaire en France pour le TFA (surveillance obligatoire à partir de 2027).
# Repère : valeur sanitaire indicative de l'institut néerlandais RIVM, 2,2 µg/L.
TFA_REPERE = 2.2

csv.field_size_limit(1 << 24)

COLS = {
    "udi": {
        "insee": ["inseecommune", "cdcommune", "codecommune", "insee"],
        "nom": ["nomcommune", "libcommune"],
        "reseau": ["cdreseau", "codereseau", "cdudi"],
    },
    "plv": {
        "ref": ["referenceprel", "referenceprelevement", "refprel"],
        "reseau": ["cdreseau", "codereseau", "cdudi"],
        "date": ["dateprel", "dateprelevement", "date_prelevement"],
        "bact": ["plvconformitebacterio", "conformitelimitesbactprelevement", "conformitelimitebactplv", "conformite_limites_bact_prelevement"],
        "pc": ["plvconformitechimique", "conformitelimitespcprelevement", "conformitelimitepcplv", "conformite_limites_pc_prelevement"],
    },
    "res": {
        "ref": ["referenceprel", "referenceprelevement", "refprel"],
        "se": ["cdparametresiseeaux", "codeparametrese", "code_parametre_se"],
        "sandre": ["cdparametre", "codeparametre", "code_parametre"],
        "lib": ["libmajparametre", "libminparametre", "libelleparametre"],
        "val": ["valtraduite", "resultatnumerique", "resultat_numerique"],
        "limite": ["limitequal", "limitequalite", "limite_qualite_parametre"],
    },
}


def norm(s):
    return re.sub(r"[^a-z0-9_]", "", (s or "").strip().lower().lstrip("\ufeff"))


def pick(header, wanted, table, optional=()):
    """Index de chaque colonne voulue ; erreur explicite si une colonne obligatoire manque."""
    h = [norm(x) for x in header]
    out = {}
    for key, cands in wanted.items():
        idx = next((h.index(c) for c in cands if c in h), None)
        if idx is None and key not in optional:
            raise RuntimeError(f"table {table} : colonne « {key} » introuvable parmi {header}")
        out[key] = idx
    return out


def num(s):
    if s is None:
        return None
    s = str(s).strip().replace(",", ".").replace(" ", "")
    if not s:
        return None
    try:
        return float(s)
    except ValueError:
        return None


def limite(s):
    """« <=50 mg/L » → 50.0 ; « >=6,5 et <=9 » → 9.0 (borne haute) ; sinon None."""
    m = re.findall(r"<=?\s*([\d.,]+)", s or "")
    return num(m[-1]) if m else None


def jour(s):
    s = (s or "").strip()
    if re.match(r"\d{4}-\d{2}-\d{2}", s):
        return s[:10]
    m = re.match(r"(\d{2})/(\d{2})/(\d{4})", s)
    return f"{m.group(3)}-{m.group(2)}-{m.group(1)}" if m else ""


def rows_of(zf, name):
    """Lignes d'une table du ZIP : séparateur deviné sur l'en-tête, UTF-8 sinon Latin-1."""
    with zf.open(name) as raw:
        head = raw.read(4096)
    enc = "utf-8"
    try:
        head.decode("utf-8")
    except UnicodeDecodeError:
        enc = "latin-1"
    first = head.decode(enc, errors="replace").splitlines()[0]
    sep = max([",", ";", "\t", "|"], key=first.count)
    raw = zf.open(name)
    text = io.TextIOWrapper(raw, encoding=enc, errors="replace", newline="")
    return csv.reader(text, delimiter=sep)


def tables(zf):
    """Noms des fichiers PLV, RESULT et UDI_COM d'un ZIP (il peut y en avoir un par département)."""
    t = {"plv": [], "res": [], "udi": []}
    for n in zf.namelist():
        b = n.upper().rsplit("/", 1)[-1]
        if not b.endswith((".TXT", ".CSV")):
            continue
        if "COM_UDI" in b or "UDI_COM" in b:
            t["udi"].append(n)
        elif "RESULT" in b:
            t["res"].append(n)
        elif "PLV" in b:
            t["plv"].append(n)
    return t


def get_json(url, timeout=120):
    for k in range(4):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=timeout) as r:
                return json.load(r)
        except Exception as e:  # noqa: BLE001
            if k == 3:
                raise
            print(f"  essai {k + 1} : {e}", file=sys.stderr)
            time.sleep(5 * (k + 1))


def fetch_to(url, path, tries=4, timeout=900):
    for i in range(tries):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=timeout) as r, open(path, "wb") as f:
                while True:
                    b = r.read(1 << 20)
                    if not b:
                        break
                    f.write(b)
            return
        except Exception as e:  # noqa: BLE001
            print(f"  essai {i + 1} : {e}", file=sys.stderr)
            time.sleep(10 * (i + 1))
    raise RuntimeError(f"téléchargement impossible : {url}")


def zip_urls(years):
    """Ressources dis-AAAA.zip (un fichier national par année, pas la variante par département)."""
    d = get_json(f"{API}/datasets/{DATASET}/")
    found = {}
    for r in d.get("resources", []):
        t = f"{r.get('title', '')} {r.get('url', '')}".lower()
        for y in years:
            if re.search(rf"dis-{y}\.zip", t) and "dept" not in t:
                found.setdefault(y, r["url"])
    return found


class Agg:
    """Agrégats par UDI, puis par commune."""

    def __init__(self, date_min):
        self.date_min = date_min
        self.udi_com = defaultdict(set)  # cdreseau -> {insee}
        self.noms = {}
        self.prel = {}  # referenceprel -> (date, {cdreseau})
        self.udi = defaultdict(lambda: {"n": 0, "nb": 0, "np": 0, "nd": 0, "last": "", "last_nc": ""})
        self.params_nc = defaultdict(Counter)  # cdreseau -> libellé -> nb
        self.tfa = defaultdict(list)  # cdreseau -> [(date, valeur)]

    def read_udi(self, rows):
        h = next(rows)
        c = pick(h, COLS["udi"], "UDI_COM", optional=("nom",))
        for r in rows:
            if len(r) <= c["reseau"]:
                continue
            ins, res = r[c["insee"]].strip(), r[c["reseau"]].strip()
            if ins and res:
                self.udi_com[res].add(ins)
                if c["nom"] is not None and ins not in self.noms:
                    self.noms[ins] = r[c["nom"]].strip()

    def read_plv(self, rows):
        h = next(rows)
        c = pick(h, COLS["plv"], "PLV")
        n = 0
        for r in rows:
            if len(r) <= max(c.values()):
                continue
            d = jour(r[c["date"]])
            if not d or d < self.date_min:
                continue
            ref, res = r[c["ref"]].strip(), r[c["reseau"]].strip()
            # un prélèvement peut concerner plusieurs UDI : il apparaît une fois par UDI
            p = self.prel.setdefault(ref, (d, set()))
            if res in p[1]:
                continue
            p[1].add(res)
            b, pc = r[c["bact"]].strip().upper()[:1], r[c["pc"]].strip().upper()[:1]
            if b not in "CND" and pc not in "CND":
                continue  # sans objet (S) : ni conforme ni non conforme
            u = self.udi[res]
            u["n"] += 1
            u["nb"] += b == "N"
            u["np"] += pc == "N"
            # D : au-dessus de la limite, mais distribuée sous dérogation préfectorale. Ce n'est pas une eau « conforme ».
            u["nd"] += pc == "D" and b != "N"
            u["last"] = max(u["last"], d)
            if b == "N" or pc == "N":
                u["last_nc"] = max(u["last_nc"], d)
            n += 1
        return n

    def read_res(self, rows):
        h = next(rows)
        c = pick(h, COLS["res"], "RESULT", optional=("se", "sandre", "limite"))
        if c["se"] is None and c["sandre"] is None:
            raise RuntimeError(f"table RESULT : aucun code de paramètre parmi {h}")
        n_tfa = n_nc = 0
        for r in rows:
            p = self.prel.get(r[c["ref"]].strip()) if len(r) > c["ref"] else None
            if not p:
                continue
            se = r[c["se"]].strip().upper() if c["se"] is not None and len(r) > c["se"] else ""
            sa = r[c["sandre"]].strip() if c["sandre"] is not None and len(r) > c["sandre"] else ""
            v = num(r[c["val"]]) if len(r) > c["val"] else None
            if v is None:
                continue
            if se in TFA_CODES or sa in TFA_CODES:
                for res in p[1]:
                    self.tfa[res].append((p[0], v))
                n_tfa += 1
            lim = limite(r[c["limite"]]) if c["limite"] is not None and len(r) > c["limite"] else None
            if lim is not None and v > lim:
                lib = r[c["lib"]].strip()
                for res in p[1]:
                    self.params_nc[res][lib] += 1
                n_nc += 1
        return n_tfa, n_nc

    def communes(self):
        com = defaultdict(lambda: {"n": 0, "nb": 0, "np": 0, "nd": 0, "last": "", "last_nc": "", "tfa": [], "nc": Counter()})
        for res, insees in self.udi_com.items():
            u = self.udi.get(res)
            for ins in insees:
                a = com[ins]
                if u:
                    for k in ("n", "nb", "np", "nd"):
                        a[k] += u[k]
                    a["last"] = max(a["last"], u["last"])
                    a["last_nc"] = max(a["last_nc"], u["last_nc"])
                a["tfa"] += self.tfa.get(res, [])
                a["nc"].update(self.params_nc.get(res, {}))
        return com


def build(zips, centres, date_min, date_max):
    agg = Agg(date_min)
    for path in zips:
        with zipfile.ZipFile(path) as zf:
            t = tables(zf)
            print(f"{Path(path).name} : {len(t['udi'])} UDI_COM, {len(t['plv'])} PLV, {len(t['res'])} RESULT")
            if not (t["udi"] and t["plv"] and t["res"]):
                raise RuntimeError(f"{path} : tables manquantes ({zf.namelist()[:20]})")
            for n in t["udi"]:
                agg.read_udi(rows_of(zf, n))
            for n in t["plv"]:
                print(f"  {n} : {agg.read_plv(rows_of(zf, n))} prélèvements conclus")
    # les résultats ne sont lus qu'une fois tous les prélèvements connus
    for path in zips:
        with zipfile.ZipFile(path) as zf:
            for n in tables(zf)["res"]:
                tfa, nc = agg.read_res(rows_of(zf, n))
                print(f"  {n} : {tfa} analyses de TFA, {nc} dépassements de limite")

    rows = []
    fr = {"plv": 0, "nc_bact": 0, "nc_pc": 0, "derog": 0, "communes_100": 0, "tfa_communes": 0, "tfa_quantifie": 0, "tfa_repere": 0}
    top_tfa = []
    for ins, a in sorted(agg.communes().items()):
        if ins not in centres or (a["n"] == 0 and not a["tfa"]):
            continue
        nom, lon, lat = centres[ins]
        tfa = sorted(a["tfa"])
        tmax = max(v for _, v in tfa) if tfa else None
        tlast, tdate = (tfa[-1][1], tfa[-1][0]) if tfa else (None, None)
        params = [[lib, k] for lib, k in a["nc"].most_common(3)]
        rows.append([ins, nom, lon, lat, a["n"], a["nb"], a["np"], a["last"] or None, a["last_nc"] or None,
                     None if tmax is None else round(tmax, 3), None if tlast is None else round(tlast, 3), tdate, len(tfa), params, a["nd"]])
        fr["plv"] += a["n"]
        fr["nc_bact"] += a["nb"]
        fr["nc_pc"] += a["np"]
        fr["communes_100"] += a["n"] > 0 and a["nb"] == 0 and a["np"] == 0 and a["nd"] == 0
        fr["derog"] += a["nd"]
        if tfa:
            fr["tfa_communes"] += 1
            fr["tfa_quantifie"] += tmax > 0
            fr["tfa_repere"] += tmax > TFA_REPERE
            top_tfa.append([ins, nom, round(tmax, 3)])
    top_tfa.sort(key=lambda x: -x[2])
    fr["communes"] = sum(1 for r in rows if r[4] > 0)
    fr["top_tfa"] = top_tfa[:15]
    # la période se termine au dernier prélèvement publié, pas au jour de la collecte
    date_max = max((r[7] for r in rows if r[7]), default=date_max)
    return {
        "updated": dt.date.today().isoformat(),
        "period": {"from": date_min, "to": date_max},
        "source": SOURCE,
        "url": PAGE,
        "tfa_repere": TFA_REPERE,
        "columns": ["code", "nom", "lon", "lat", "n", "nc_bact", "nc_pc", "derniere", "derniere_nc", "tfa_max", "tfa_last", "tfa_date", "tfa_n", "params_nc", "derog"],
        "france": fr,
        "rows": rows,
    }


def main():
    today = dt.date.today()
    years = [today.year, today.year - 1]
    urls = zip_urls(years)
    if not urls:
        raise RuntimeError("aucun fichier dis-AAAA.zip trouvé sur data.gouv.fr")
    print("Fichiers :", urls)
    centres = {}
    for c in get_json(GEO):
        if c.get("centre"):
            lon, lat = c["centre"]["coordinates"]
            centres[c["code"]] = (c["nom"], round(lon, 4), round(lat, 4))
    with tempfile.TemporaryDirectory() as tmp:
        zips = []
        for y, u in sorted(urls.items()):
            p = Path(tmp) / f"dis-{y}.zip"
            print(f"Téléchargement {u}")
            fetch_to(u, p)
            zips.append(p)
        # fenêtre de 12 mois qui finit au dernier prélèvement publié (les fichiers ont un mois de retard)
        date_max = today.isoformat()
        date_min = (today - dt.timedelta(days=365 + 45)).isoformat()
        payload = build(zips, centres, date_min, date_max)
    if payload["france"]["communes"] < 20000:
        raise RuntimeError(f"seulement {payload['france']['communes']} communes : fichier suspect, rien n'est écrit")
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(payload, ensure_ascii=False, separators=(",", ":")))
    f = payload["france"]
    print(f"OK : {f['communes']} communes, {f['plv']} prélèvements, {f['tfa_communes']} communes avec du TFA analysé -> {OUT}")


if __name__ == "__main__":
    main()
