#!/usr/bin/env python3
"""Construit public/data/industrie.json : établissements industriels qui déclarent
leurs rejets de polluants (registre IREP / E-PRTR, Géorisques).

Source : https://files.georisques.fr/irep/{année}.zip (emissions.csv, etablissements.csv).
On prend le millésime le plus récent disponible. Les coordonnées sont fournies dans des
projections variables (colonne Code_EPSG) : Lambert-93 et WGS84 sont convertis, le reste
est géocodé par commune via geo.api.gouv.fr. Bibliothèque standard uniquement."""
import csv
import datetime as dt
import io
import json
import math
import re
import statistics
import unicodedata
import urllib.error
import urllib.request
import zipfile
from collections import defaultdict
from pathlib import Path

OUT = Path(__file__).resolve().parent.parent / "public" / "data" / "industrie.json"
UA = {"User-Agent": "pollutions-plus-data-build"}

# Polluants mis en avant (clé courte -> motifs reconnus dans le libellé IREP, milieu)
KEYS = {
    "co2": (r"CO2\) total", "air"),
    "nox": (r"^Oxydes d'azote|\(NOx", "air"),
    "so2": (r"^(oxydes?|dioxyde|anhydride) (de soufre|sulfureux)|\bSO[x2]\b", "air"),
    "pm10": (r"PM10", "air"),
    "nh3": (r"ammoniac", "air"),
    "cov": (r"COVNM|compos.s organiques volatils", "air"),
    "metaux": (r"^(mercure|plomb|cadmium|arsenic|nickel|chrome)\b", None),
    "pfas": (r"PFOS|PFOA|perfluorooct|PFAS|PFHx|acide perfluoro", None),
}


# « eau » : rejet direct dans la rivière ou la mer. « station » : le registre l'appelle « Eau (indirect) »,
# l'effluent passe d'abord par une station d'épuration. Les confondre ferait croire que tout part à la rivière.
MILIEUX = ("air", "eau", "station", "sol")


def milieu_de(libelle):
    """Libellé du registre (« Air », « Eau (direct) », « Eau (indirect) », « Sol ») → milieu, ou None."""
    m = norm(libelle)
    if "eau" in m:
        return "station" if "indirect" in m else "eau"
    return "air" if "air" in m else "sol" if "sol" in m else None


def est_station(nom, activite):
    """Le site est lui-même une station d'épuration urbaine. Une centaine déclarent, dont un quart en
    « indirect » : l'eau qu'elles rendent est déjà traitée et n'en rejoint pas une autre, on la compte en « eau »."""
    return bool(re.search(r"eaux_urbaines_residuaires|assainissement", norm(f"{activite} {nom}")))


def get(url, timeout=300):
    with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=timeout) as r:
        return r.read()


def norm(s):
    s = unicodedata.normalize("NFKD", s or "").encode("ascii", "ignore").decode().lower()
    return re.sub(r"[^a-z0-9]+", "_", s).strip("_")


def read_csv(z, name):
    raw = z.read(name)
    for enc in ("utf-8-sig", "cp1252"):
        try:
            text = raw.decode(enc)
            break
        except UnicodeDecodeError:
            continue
    first = text.split("\n", 1)[0]
    delim = max([",", ";", "\t"], key=first.count)
    rows = list(csv.DictReader(io.StringIO(text), delimiter=delim))
    out = [{norm(k): (v or "").strip() for k, v in r.items() if k} for r in rows]
    print(f"{name}: {len(out)} lignes, colonnes : {list(out[0].keys()) if out else []}")
    if out:
        print("  exemple :", out[0])
    return out


def num(s):
    s = (s or "").replace("\u202f", "").replace(" ", "").replace(",", ".")
    try:
        return float(s)
    except ValueError:
        return None


def lambert93_to_wgs84(x, y):
    """Inverse Lambert-93 (IGN, ellipsoïde GRS80)."""
    n = 0.7256077650532670
    c = 11754255.426096
    xs, ys = 700000.0, 12655612.049876
    e = 0.0818191910428158
    lon0 = math.radians(3.0)
    dx, dy = x - xs, y - ys
    r = math.hypot(dx, dy)
    gamma = math.atan2(dx, -dy)
    lon = lon0 + gamma / n
    lat_iso = -1.0 / n * math.log(abs(r / c))
    lat = 2 * math.atan(math.exp(lat_iso)) - math.pi / 2
    for _ in range(12):
        lat = 2 * math.atan(
            ((1 + e * math.sin(lat)) / (1 - e * math.sin(lat))) ** (e / 2) * math.exp(lat_iso)
        ) - math.pi / 2
    return math.degrees(lon), math.degrees(lat)


def in_france(lon, lat):
    metro = -5.5 <= lon <= 9.8 and 41.2 <= lat <= 51.2
    drom = (-63 <= lon <= -60.7 and 14.3 <= lat <= 16.6) or (55 <= lon <= 56 and -21.5 <= lat <= -20.8) \
        or (-55 <= lon <= -51 and 2 <= lat <= 6) or (44.9 <= lon <= 45.4 and -13.1 <= lat <= -12.5)
    return metro or drom


def coords(r):
    x, y = num(r.get("coordonnees_x")), num(r.get("coordonnees_y"))
    epsg = (r.get("code_epsg") or "").strip()
    if x is None or y is None:
        return None
    cands = []
    if epsg == "2154" or (x > 1e5 and y > 6e6):
        cands.append(lambert93_to_wgs84(x, y))
    cands += [(x, y), (y, x)]
    for lon, lat in cands:
        if in_france(lon, lat):
            return round(lon, 5), round(lat, 5)
    return None


# Une déclaration 50 fois au-dessus de la médiane des autres années du même établissement est une erreur
# d'unité ou de saisie (même règle que les courbes, build_tendances.py). Les gaz fluorés n'ont pas
# d'historique ici : aucun site français n'en rejette mille tonnes par an.
FACTEUR_ERREUR = 50
PLAFOND_FLUORES = 1e6
FLUORES = re.compile(r"PFC|HFC|SF6|NF3|trifluorure d'azote", re.I)


def historiques(dossier=OUT.parent / "tendances" / "dep"):
    """Rejets passés de chaque établissement : {id: {polluant: {année: kg}}}, d'après les courbes publiées."""
    out = {}
    for f in sorted(Path(dossier).glob("*.json")):
        d = json.loads(f.read_text(encoding="utf-8"))
        annees = d.get("annees", {}).get("industrie", [])
        for sid, s in d.get("industrie", {}).items():
            out[sid] = {k: {y: q for y, q in zip(annees, s[k]) if q} for k in KEYS if isinstance(s.get(k), list)}
    return out


def ecarter(cols, rows, annee, hist):
    """Retire des lignes les déclarations manifestement fausses (mises à 0, comme une absence de
    déclaration) et en rend la liste : {id: [[polluant, kg déclarés, médiane des autres années ou null]]}."""
    out = {}
    i_top = cols.index("top")
    for r in rows:
        for k in KEYS:
            q = r[cols.index(k)]
            autres = [v for y, v in hist.get(r[0], {}).get(k, {}).items() if y != annee and v > 0]
            ref = statistics.median(autres) if len(autres) >= 3 else None
            if q and ref and q > FACTEUR_ERREUR * ref and q > 1e6:
                out.setdefault(r[0], []).append([k, q, round(ref)])
                r[cols.index(k)] = 0
        faux = [t for t in r[i_top] if FLUORES.search(t[1]) and t[2] > PLAFOND_FLUORES]
        for t in faux:
            out.setdefault(r[0], []).append([t[1], t[2], None])
        r[i_top] = [t for t in r[i_top] if t not in faux]
    for sid, l in out.items():
        print("écarté :", sid, l)
    return out


def masse(kg):
    """Kilos entiers au-dessus de 10 kg ; en dessous, au gramme près : les PFAS se déclarent en grammes,
    et un arrondi au kilo les ferait passer pour une absence de rejet."""
    return round(kg) if kg >= 10 else round(kg, 3)


def latest_zip():
    year = dt.date.today().year
    for y in range(year, 2018, -1):
        url = f"https://files.georisques.fr/irep/{y}.zip"
        try:
            data = get(url)
            print("IREP :", url, len(data), "octets")
            return y, data
        except urllib.error.HTTPError as exc:
            # seul un 404 dit que l'année n'est pas publiée ; sur une panne, descendre à l'année
            # d'avant publierait des données plus anciennes sans le dire
            if exc.code != 404:
                raise
            print("absent :", url, exc)
    raise SystemExit("aucun millésime IREP trouvé")


def commune_centres():
    try:
        data = json.loads(get("https://geo.api.gouv.fr/communes?fields=code,nom,centre,codesPostaux&format=json"))
    except Exception as exc:  # noqa: BLE001
        print("geo.api indisponible :", exc)
        return {}
    by_name = {}
    for c in data:
        if not c.get("centre"):
            continue
        lon, lat = c["centre"]["coordinates"]
        for cp in c.get("codesPostaux") or []:
            by_name[(cp, norm(c["nom"]))] = (round(lon, 5), round(lat, 5))
            by_name.setdefault((cp, ""), (round(lon, 5), round(lat, 5)))
    return by_name


def main():
    year, data = latest_zip()
    z = zipfile.ZipFile(io.BytesIO(data))
    names = z.namelist()
    print("fichiers :", names)
    pick = lambda key: next(n for n in names if key in n.lower() and n.lower().endswith(".csv"))  # noqa: E731
    etabs = read_csv(z, pick("etablissement"))
    ems = read_csv(z, pick("emission"))

    centres = None
    sites = {}
    missing = 0
    for r in etabs:
        ident = r.get("identifiant")
        if not ident:
            continue
        pt = coords(r)
        if pt is None:
            if centres is None:
                centres = commune_centres()
            cp = r.get("code_postal", "")
            pt = centres.get((cp, norm(r.get("commune")))) or centres.get((cp, ""))
        if pt is None:
            missing += 1
            continue
        sites[ident] = {
            "nom": r.get("nom_etablissement", "").title()[:80],
            "commune": r.get("commune", "").title(),
            "activite": (r.get("libelle_eprtr") or r.get("libelle_ape") or "")[:90],
            "pt": pt,
        }
    print(f"{len(sites)} établissements localisés, {missing} sans coordonnées")

    # année la plus récente présente dans le fichier des émissions
    ycol = "annee_emission"
    years = [int(r[ycol]) for r in ems if r.get(ycol, "").isdigit()]
    ymax = max(years) if years else year
    agg = defaultdict(lambda: {m: {} for m in MILIEUX})
    for r in ems:
        if r.get(ycol) and r[ycol].isdigit() and int(r[ycol]) != ymax:
            continue
        ident = r.get("identifiant")
        if ident not in sites:
            continue
        m = milieu_de(r.get("milieu"))
        q = num(r.get("quantite"))
        if m == "station" and est_station(sites[ident]["nom"], sites[ident]["activite"]):
            m = "eau"
        if not m or q is None or q <= 0:
            continue
        unit = norm(r.get("unite", "kg_an"))
        if unit.startswith("t"):
            q *= 1000
        pol = r.get("polluant", "").strip()
        agg[ident][m][pol] = agg[ident][m].get(pol, 0) + q

    pols = sorted({p for a in agg.values() for m in a.values() for p in m})
    print("substances PFAS/fluorées :", [p for p in pols if re.search(r"fluor|PF", p, re.I)])
    cols = ["id", "nom", "commune", "activite", "lon", "lat", "co2", "nox", "so2", "pm10", "nh3", "cov", "metaux", "pfas",
            "nair", "neau", "nstation", "metaux_station", "pfas_station", "top"]
    rows = []
    for ident, a in agg.items():
        s = sites[ident]
        vals = {}
        for key, (pat, milieu) in KEYS.items():
            tot = 0.0
            for m in ([milieu] if milieu else MILIEUX):
                for pol, q in a[m].items():
                    if re.search(pat, pol, re.I):
                        tot += q
            vals[key] = masse(tot)
        if not vals["co2"]:  # pas de total déclaré : fossile + biomasse
            vals["co2"] = round(sum(q for p, q in a["air"].items() if "CO2" in p and "total" not in p))
        top = sorted(((m, p, q) for m in a for p, q in a[m].items()), key=lambda t: -t[2])
        top = [[m, p[:70], round(q, 1) if q >= 1 else round(q, 4)] for m, p, q in top if "CO2" not in p][:8]
        rows.append([
            ident, s["nom"], s["commune"], s["activite"], s["pt"][0], s["pt"][1],
            *(vals[k] for k in ("co2", "nox", "so2", "pm10", "nh3", "cov", "metaux", "pfas")),
            len(a["air"]), len(a["eau"]), len(a["station"]),
            *(masse(sum(q for p, q in a["station"].items() if re.search(KEYS[k][0], p, re.I))) for k in ("metaux", "pfas")),
            top,
        ])
    ecartes = ecarter(cols, rows, ymax, historiques())
    rows.sort(key=lambda r: -(r[6] or 0))
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps({
        "source": f"Registre français des émissions polluantes (IREP, Géorisques), déclarations {ymax}",
        "annee": ymax,
        "unites": "kg/an",
        "columns": cols,
        "ecartes": ecartes,
        "rows": rows,
    }, ensure_ascii=False, separators=(",", ":")))
    print(f"OK : {len(rows)} établissements avec rejets {ymax} -> {OUT} ({OUT.stat().st_size // 1024} Ko)")


if __name__ == "__main__":
    main()
