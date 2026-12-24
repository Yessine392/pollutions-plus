#!/usr/bin/env python3
"""Construit public/data/eau.json : pire valeur et dernière valeur mesurées sur les 12 derniers
mois publiés, par commune, pour les PFAS (somme de 20), les nitrates et le total des pesticides,
à partir de l'API Hub'Eau « Qualité de l'eau potable » (contrôle sanitaire des ARS).

Bibliothèque standard uniquement. Lancé chaque mois par GitHub Actions.
"""
import datetime as dt
import json
import sys
import time
import urllib.parse
import urllib.request
from pathlib import Path

HUBEAU = "https://hubeau.eaufrance.fr/api/v1/qualite_eau_potable/resultats_dis"
GEO = "https://geo.api.gouv.fr/communes?fields=code,nom,centre&format=json&type=commune-actuelle"
PARAMS = {"pfas": "8847", "no3": "1340", "pest": "6276"}
FIELDS = "code_commune,nom_commune,resultat_numerique,date_prelevement"
DEPTS = [f"{i:02d}" for i in range(1, 96) if i != 20] + ["2A", "2B", "971", "972", "973", "974", "976"]
OUT = Path(__file__).resolve().parent.parent / "public" / "data" / "eau.json"


def get_json(url, tries=4):
    for k in range(tries):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": "pollutions-plus-data-build"})
            with urllib.request.urlopen(req, timeout=120) as r:
                return json.load(r)
        except Exception as e:  # noqa: BLE001
            if k == tries - 1:
                raise
            print(f"  retry {k + 1} after {e}", file=sys.stderr)
            time.sleep(3 * (k + 1))


# Hub'Eau refuse d'aller au-delà de 20 000 résultats par requête (page × size). Plutôt que de
# tronquer en silence, on coupe la période en deux tant qu'elle dépasse ce plafond.
PAGE = 5000
PLAFOND = 20000
TRONQUES = []  # (paramètre, département, période, attendus, reçus) si un seul jour dépasse encore le plafond


def _fenetre(code, dept, debut, fin):
    """Toutes les analyses entre debut et fin (dates incluses), en découpant la période si besoin."""
    rows, page, total = [], 1, None
    while True:
        q = urllib.parse.urlencode(
            {
                "code_parametre": code,
                "code_departement": dept,
                "date_min_prelevement": f"{debut.isoformat()}T00:00:00Z",
                "date_max_prelevement": f"{fin.isoformat()}T23:59:59Z",
                "fields": FIELDS,
                "size": PAGE,
                "page": page,
            }
        )
        data = get_json(f"{HUBEAU}?{q}")
        if total is None:
            total = data.get("count")
            if isinstance(total, int) and total > PLAFOND and fin > debut:
                milieu = debut + (fin - debut) // 2
                return _fenetre(code, dept, debut, milieu) + _fenetre(code, dept, milieu + dt.timedelta(days=1), fin)
        batch = data.get("data", [])
        rows.extend(batch)
        if len(batch) < PAGE:
            return rows
        if page * PAGE >= PLAFOND:
            # « count » absent ou faux : on découpe quand même plutôt que de perdre la fin
            if fin > debut:
                milieu = debut + (fin - debut) // 2
                return _fenetre(code, dept, debut, milieu) + _fenetre(code, dept, milieu + dt.timedelta(days=1), fin)
            TRONQUES.append((code, dept, debut.isoformat(), total, len(rows)))
            print(f"  ATTENTION {code} {dept} {debut} : plus de {PLAFOND} analyses le même jour, liste incomplète", file=sys.stderr)
            return rows
        page += 1


def fetch_param(code, dept, date_min, date_max=None):
    debut = dt.date.fromisoformat(date_min)
    return _fenetre(code, dept, debut, date_max or dt.date.today())


# Les analyses arrivent dans Hub'Eau avec environ deux mois de retard : douze mois comptés depuis le jour de
# la collecte n'en couvriraient que dix. On demande quatre mois de plus, puis on garde les douze mois qui
# précèdent les dernières analyses publiées.
MARGE = 120


def debut_periode(par_jour):
    """Premier jour des douze derniers mois publiés, d'après {jour: nombre d'analyses}. La fin est le jour où
    99,5 % des analyses sont passées : quelques résultats en avance sur les autres ne décalent pas la période."""
    reste = 0.995 * sum(par_jour.values())
    for jour in sorted(par_jour):
        reste -= par_jour[jour]
        if reste <= 0:
            break
    return (dt.date.fromisoformat(jour) - dt.timedelta(days=364)).isoformat()


def main():
    today = dt.date.today()
    demande = (today - dt.timedelta(days=365 + MARGE)).isoformat()

    print("Communes (geo.api.gouv.fr)…")
    centres = {}
    for c in get_json(GEO):
        if c.get("centre"):
            lon, lat = c["centre"]["coordinates"]
            centres[c["code"]] = (c["nom"], round(lon, 4), round(lat, 4))

    analyses = {k: [] for k in PARAMS}  # (commune, valeur, jour)
    noms = {}
    par_jour = {}
    for key, code in PARAMS.items():
        for dept in DEPTS:
            rows = fetch_param(code, dept, demande)
            print(f"{key} {dept}: {len(rows)}")
            for r in rows:
                cc = r.get("code_commune")
                v = r.get("resultat_numerique")
                d = (r.get("date_prelevement") or "")[:10]
                if not cc or v is None or not d:
                    continue
                noms.setdefault(cc, r.get("nom_commune"))
                analyses[key].append((cc, v, d))
                par_jour[d] = par_jour.get(d, 0) + 1
    if not par_jour:
        raise SystemExit("aucune analyse reçue de Hub'Eau : on ne remplace rien")
    date_min, date_max = max(debut_periode(par_jour), demande), max(par_jour)
    print(f"Période : {date_min} au {date_max}")

    agg = {}  # code -> {"nom":..., key: [max, last, lastDate, n]}
    for key, liste in analyses.items():
        for cc, v, d in liste:
            if d < date_min:
                continue
            a = agg.setdefault(cc, {"nom": noms[cc]})
            s = a.setdefault(key, [0.0, 0.0, "", 0])
            s[0] = max(s[0], v)
            if d > s[2]:
                s[1], s[2] = v, d
            elif d == s[2]:
                # plusieurs analyses le dernier jour (un réseau par quartier) : la plus défavorable, pas la dernière lue
                s[1] = max(s[1], v)
            s[3] += 1

    out_rows = []
    for cc, a in agg.items():
        if cc not in centres:
            continue
        nom, lon, lat = centres[cc]
        row = [cc, nom, lon, lat]
        for key in PARAMS:
            s = a.get(key)
            row += [round(s[0], 4), round(s[1], 4), s[2], s[3]] if s else [None, None, None, 0]
        out_rows.append(row)

    payload = {
        "updated": today.isoformat(),
        "period": {"from": date_min, "to": date_max},
        "source": "Hub'Eau, qualité de l'eau potable (contrôle sanitaire des ARS, ministère de la Santé), Licence Ouverte 2.0",
        "columns": ["code", "nom", "lon", "lat"]
        + [f"{k}_{f}" for k in PARAMS for f in ("max", "last", "date", "n")],
        "rows": out_rows,
    }
    if TRONQUES:
        payload["incomplet"] = [
            {"parametre": c, "departement": d, "jour": j, "attendus": n, "recus": r} for c, d, j, n, r in TRONQUES
        ]
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(payload, ensure_ascii=False, separators=(",", ":")))
    print(f"OK : {len(out_rows)} communes -> {OUT}")


if __name__ == "__main__":
    main()
