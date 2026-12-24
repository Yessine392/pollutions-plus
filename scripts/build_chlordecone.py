#!/usr/bin/env python3
"""Construit public/data/chlordecone.json : la chlordécone mesurée dans les eaux de Guadeloupe et
de Martinique (insecticide des bananeraies, interdit en 1993, persistant des siècles dans les sols).

- rivières : Hub'Eau « Qualité des cours d'eau » v2, analyse_pc, paramètre Sandre 1866 ;
- nappes : Hub'Eau « Qualité des nappes » v1, analyses, même paramètre ;
- robinet : Hub'Eau « Qualité de l'eau potable » v1, resultats_dis (contrôle sanitaire des ARS),
  agrégé par commune.

Période : depuis le 1er janvier de l'année N-6. Une analyse sous la limite de quantification compte
pour 0 dans la moyenne (même convention que rivieres.json). Repère : 0,1 µg/L, limite de qualité
de l'eau du robinet pour un pesticide. Bibliothèque standard uniquement."""
import datetime as dt
import json
import time
import urllib.parse
import urllib.request
from pathlib import Path

H = "https://hubeau.eaufrance.fr/api/"
OUT = Path(__file__).resolve().parent.parent / "public" / "data" / "chlordecone.json"
UA = {"User-Agent": "pollutions-plus-data-build"}
CODE = "1866"  # chlordécone (Sandre)
DEPTS = "971,972"
LIM = 0.1  # µg/L
UG_L = "133"  # code Sandre de l'unité µg/L


def get(path, params, tries=4):
    url = H + path + "?" + urllib.parse.urlencode(params)
    for k in range(tries):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=120) as r:
                return json.loads(r.read())
        except Exception as exc:  # noqa: BLE001
            if k == tries - 1:
                # une page perdue passerait pour « plus rien à lire » : on arrête, le fichier publié reste en place
                raise SystemExit(f"échec : {url} ({exc}). On ne remplace rien") from exc
            time.sleep(3 * (k + 1))


def fetch_all(path, params, size=5000):
    """Toutes les pages (Hub'Eau plafonne à 20 000 résultats par requête : la période est découpée par année)."""
    out = []
    page = 1
    while True:
        j = get(path, {**params, "size": size, "page": page})
        if not j:
            break
        out += j.get("data", [])
        if not j.get("next") or page * size >= 20000:
            break
        page += 1
    return out


def by_year(path, params, start_key, end_key, start, end):
    rows = []
    for y in range(start.year, end.year + 1):
        a = max(start, dt.date(y, 1, 1))
        b = min(end, dt.date(y, 12, 31))
        rows += fetch_all(path, {**params, start_key: a.isoformat(), end_key: b.isoformat()})
    return rows


class Agg:
    def __init__(self):
        self.n = self.nq = self.over = 0
        self.sum = self.max = 0.0
        self.date = ""
        self.last = None
        self.years: dict[str, float] = {}

    def add(self, val, quant, date):
        val = val if quant else 0.0
        self.n += 1
        self.sum += val
        if quant:
            self.nq += 1
        if val > LIM:
            self.over += 1
        self.max = max(self.max, val)
        y = date[:4]
        if len(y) == 4:
            self.years[y] = max(self.years.get(y, 0.0), val)
        if date >= self.date:
            self.date, self.last = date, round(val, 3)

    def row(self, years):
        return [round(self.max, 3), round(self.sum / self.n, 4), self.n, self.nq, self.over, self.date[:10], self.last,
                [round(self.years[y], 3) if y in self.years else None for y in years]]


def num(v):
    try:
        return float(v)
    except (TypeError, ValueError):
        return None


def main():
    end = dt.date.today()
    start = dt.date(end.year - 6, 1, 1)
    years = [str(y) for y in range(start.year, end.year + 1)]

    # --- rivières ---
    riv = by_year("v2/qualite_rivieres/analyse_pc", {
        "code_parametre": CODE, "code_departement": DEPTS,
        "fields": "code_station,libelle_station,date_prelevement,resultat,code_remarque,code_unite,code_support,longitude,latitude",
    }, "date_debut_prelevement", "date_fin_prelevement", start, end)
    st_riv: dict[str, tuple[dict, Agg]] = {}
    for r in riv:
        v = num(r.get("resultat"))
        if not r.get("code_station") or r.get("longitude") is None or v is None:
            continue
        # seulement l'eau en µg/L : quelques analyses portent sur les sédiments ou les poissons (µg/kg)
        if str(r.get("code_unite")) != UG_L or str(r.get("code_support") or "3") != "3":
            continue
        meta, agg = st_riv.setdefault(r["code_station"], ({"nom": (r.get("libelle_station") or "").strip(), "lon": r["longitude"], "lat": r["latitude"]}, Agg()))
        agg.add(v, str(r.get("code_remarque")) == "1", r.get("date_prelevement") or "")
    print(f"rivières : {len(riv)} analyses, {len(st_riv)} stations")

    # --- nappes ---
    nap = by_year("v1/qualite_nappes/analyses", {
        "code_param": CODE, "num_departement": DEPTS,
        "fields": "bss_id,code_bss,nom_commune_actuel,date_debut_prelevement,resultat,code_remarque_analyse,code_unite,longitude,latitude",
    }, "date_debut_prelevement", "date_fin_prelevement", start, end)
    st_nap: dict[str, tuple[dict, Agg]] = {}
    for r in nap:
        v = num(r.get("resultat"))
        key = r.get("bss_id") or r.get("code_bss")
        if not key or r.get("longitude") is None or v is None or str(r.get("code_unite") or UG_L) != UG_L:
            continue
        meta, agg = st_nap.setdefault(key, ({"nom": f"Captage {r.get('code_bss') or key}, {(r.get('nom_commune_actuel') or '').strip()}", "lon": r["longitude"], "lat": r["latitude"]}, Agg()))
        agg.add(v, str(r.get("code_remarque_analyse")) == "1", r.get("date_debut_prelevement") or "")
    print(f"nappes : {len(nap)} analyses, {len(st_nap)} points")

    # --- robinet, par commune ---
    ep = by_year("v1/qualite_eau_potable/resultats_dis", {
        "code_parametre": CODE, "code_departement": DEPTS,
        "fields": "code_commune,nom_commune,date_prelevement,resultat_numerique,resultat_alphanumerique",
    }, "date_min_prelevement", "date_max_prelevement", start, end)
    com: dict[str, tuple[str, Agg]] = {}
    for r in ep:
        c = r.get("code_commune")
        v = num(r.get("resultat_numerique"))
        if not c or v is None:
            continue
        alpha = str(r.get("resultat_alphanumerique") or "").strip()
        quant = not alpha.startswith("<") and v > 0
        nom, agg = com.setdefault(c, ((r.get("nom_commune") or "").strip().title(), Agg()))
        agg.add(v, quant, r.get("date_prelevement") or "")
    print(f"robinet : {len(ep)} analyses, {len(com)} communes")

    if not st_riv and not st_nap:
        raise SystemExit("aucune station : fichier non écrit")

    cols = ["code", "nom", "milieu", "lon", "lat", "max", "moy", "n", "nq", "over", "date", "dernier", "max_annuel"]
    rows = []
    for milieu, src in (("riv", st_riv), ("nap", st_nap)):
        for code, (m, agg) in src.items():
            rows.append([code, m["nom"][:80], milieu, round(m["lon"], 5), round(m["lat"], 5), *agg.row(years)])
    OUT.write_text(json.dumps({
        "source": "Hub'Eau : qualité des cours d'eau, des nappes et de l'eau potable (offices de l'eau, BRGM, ARS), Licence Ouverte",
        "updated": dt.datetime.now(dt.timezone.utc).isoformat(timespec="seconds"),
        "debut": start.isoformat(),
        "limite": LIM,
        "annees": years,
        "columns": cols,
        "rows": rows,
        "robinet_columns": ["nom", "max", "moy", "n", "nq", "over", "date", "dernier", "max_annuel"],
        "robinet": {c: [nom, *agg.row(years)] for c, (nom, agg) in sorted(com.items())},
    }, ensure_ascii=False, separators=(",", ":")))
    print(f"OK : {len(rows)} points, {len(com)} communes -> {OUT} ({OUT.stat().st_size // 1024} Ko)")


if __name__ == "__main__":
    main()
