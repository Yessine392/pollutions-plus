#!/usr/bin/env python3
"""Contrôle la position des sites affichés sur la carte. Bibliothèque standard uniquement.

Chaque point est comparé au contour de la commune que la source déclare. Une position n'est changée
que si un registre officiel, la carte de l'IGN ou l'adresse déclarée en donne une meilleure ; sinon le point reste où
il est, et la colonne « precis » dit ce qu'il vaut (libellés affichés : src/lib/positions.ts) :

  1  position de la source, cohérente avec la commune déclarée
  0  centre de la commune (la source ne donne rien de plus précis)
  2  retrouvée d'après l'adresse déclarée (Base adresse nationale, service de géocodage de l'IGN)
  3  le point de la source tombe à plus de 2 km de la commune déclarée, sans preuve de l'erreur
  4  la source donne le même point à au moins trois sites différents de la commune
  5  deux registres officiels placent le même site à plus d'un kilomètre d'écart, et rien ne les départage

Utilisé par build_sols.py et build_territoire.py (sols, SIS, baignade). Les usines, elles, sont recoupées après
coup avec le registre des installations classées (même numéro AIOT) :

  python scripts/positions.py industrie            # relit et corrige public/data/industrie.json
  python scripts/positions.py seveso plastique     # et les accidents posés sur ces sites
  python scripts/positions.py --icpe registre.json industrie   # registre déjà téléchargé (essais)
"""
from __future__ import annotations

import csv
import io
import json
import math
import re
import sys
import time
import unicodedata
import urllib.error
import urllib.parse
import urllib.request
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

DATA = Path(__file__).resolve().parent.parent / "public" / "data"
UA = {"User-Agent": "pollutions-plus-data-build"}
GEO = "https://geo.api.gouv.fr"
ICPE = "https://georisques.gouv.fr/api/v1/installations_classees"
BAN = "https://data.geopf.fr/geocodage/search/csv"
TOPO = "https://data.geopf.fr/wfs/ows"

EXACT, CENTRE, ADRESSE, HORS_COMMUNE, POINT_COMMUN, DESACCORD = 1, 0, 2, 3, 4, 5

# Les contours servis par le site sont simplifiés (quelques centaines de mètres) et une usine peut déborder sur
# la commune voisine : on ne dit rien en dessous de DOUTE_KM, on ne déplace qu'au-delà de FAUX_KM.
DOUTE_KM, FAUX_KM = 2, 5
CENTRE_KM = 0.03  # à moins de 30 m du centre géométrique d'une commune : ce n'est pas un hasard
ECART_KM = 1  # deux registres en désaccord
# Fiches d'essai publiées par erreur dans les registres
FACTICE = re.compile(r"\bAIOT TEST\b|^FICHE A R[EÉ]CUP[EÉ]RER$", re.I)


def fetch(url, data=None, headers=None, tries=5, timeout=180):
    for k in range(tries):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, data=data, headers={**UA, **(headers or {})}), timeout=timeout) as r:
                return r.read()
        except Exception as e:  # noqa: BLE001
            if k == tries - 1 or getattr(e, "code", None) == 404:
                raise
            time.sleep(3 * (k + 1))


def en_france(lon, lat) -> bool:
    from check_data import en_france as dans  # une seule liste de territoires, partagée avec le contrôle qualité

    return dans(lon, lat)


def km(a, b) -> float:
    k = math.cos(math.radians((a[1] + b[1]) / 2))
    return math.hypot((a[0] - b[0]) * 111.32 * k, (a[1] - b[1]) * 110.57)


def cle_nom(nom) -> str:
    """« ST GERMAIN S/ L'ISLE CEDEX 2 » et « Saint-Germain » se comparent sans casse, accents ni article."""
    s = str(nom or "").replace("œ", "oe").replace("Œ", "OE")
    s = unicodedata.normalize("NFKD", s).encode("ascii", "ignore").decode().upper()
    s = re.sub(r"\(.*?\)", " ", s)
    s = re.sub(r"[^A-Z0-9]+", " ", s).strip()
    s = re.sub(r"\bCEDEX\b.*| \d+( ?(ER|E|EME))?( ARRONDISSEMENT)?$", "", s)
    s = re.sub(r"\bSTE\b", "SAINTE", re.sub(r"\bST\b", "SAINT", s))
    s = re.sub(r"^(LE|LA|LES|L) ", "", s.strip())
    return s.replace(" ", "")


def departement(insee) -> str:
    return insee[:3] if insee.startswith("97") else insee[:2]


def departement_cp(cp) -> str:
    if cp.startswith("97"):
        return cp[:3]
    if cp.startswith("20"):
        return "2A" if cp[:3] in ("200", "201") else "2B"
    return cp[:2]


def distance_anneau(lon, lat, anneau) -> float:
    """Distance en km d'un point au tracé d'un anneau."""
    kx, ky = 111.32 * math.cos(math.radians(lat)), 110.57
    mini = math.inf
    ax, ay = (anneau[0][0] - lon) * kx, (anneau[0][1] - lat) * ky
    for q in anneau[1:]:
        bx, by = (q[0] - lon) * kx, (q[1] - lat) * ky
        dx, dy = bx - ax, by - ay
        n = dx * dx + dy * dy
        t = max(0.0, min(1.0, -(ax * dx + ay * dy) / n)) if n else 0.0
        mini = min(mini, math.hypot(ax + t * dx, ay + t * dy))
        ax, ay = bx, by
    return mini


def dans_anneau(lon, lat, anneau) -> bool:
    dedans = False
    for (x1, y1), (x2, y2) in zip(anneau, anneau[1:]):
        if (y1 > lat) != (y2 > lat) and lon < (x2 - x1) * (lat - y1) / (y2 - y1) + x1:
            dedans = not dedans
    return dedans


class Communes:
    """Contours, noms, codes postaux, centres et mairies des communes."""

    interroger = staticmethod(fetch)

    def __init__(self, contours, communes, anciennes=()):
        """`contours` : {insee: [polygones]} ; `communes` et `anciennes` : réponses de geo.api.gouv.fr."""
        self.contours = contours
        self.officiels = {}
        self.boites = {
            c: (min(p[0] for a in polys for p in a[0]), min(p[1] for a in polys for p in a[0]), max(p[0] for a in polys for p in a[0]), max(p[1] for a in polys for p in a[0]))
            for c, polys in contours.items()
            if polys
        }
        self.nom, self.centre, self.mairie = {}, {}, {}
        self.cp, self.par_nom = defaultdict(set), defaultdict(set)
        for c in communes:
            code = c["code"]
            self.nom[code] = c["nom"]
            for champ, cible in (("centre", self.centre), ("mairie", self.mairie)):
                if c.get(champ):
                    cible[code] = tuple(round(v, 5) for v in c[champ]["coordinates"])
            for p in c.get("codesPostaux") or []:
                self.cp[p].add(code)
            self.par_nom[cle_nom(c["nom"])].add(code)
        self.chef_lieu = {}
        for a in anciennes:
            if a.get("chefLieu") in self.nom:
                self.chef_lieu.setdefault(a["code"], a["chefLieu"])
                self.par_nom[cle_nom(a["nom"])].add(a["chefLieu"])

    @classmethod
    def charger(cls):
        contours = defaultdict(list)
        for f in json.loads((DATA / "geo" / "communes.geojson").read_text(encoding="utf-8"))["features"]:
            g = f["geometry"]
            if g:
                contours[f["properties"]["code_insee"]] += [p for p in (g["coordinates"] if g["type"] == "MultiPolygon" else [g["coordinates"]]) if p and p[0]]
        communes = json.loads(fetch(f"{GEO}/communes?fields=code,nom,centre,mairie,codesPostaux&format=json"))
        anciennes = json.loads(fetch(f"{GEO}/communes_associees_deleguees?fields=code,nom,chefLieu&format=json"))
        return cls(dict(contours), communes, anciennes)

    @staticmethod
    def jusqu_a(lon, lat, polys) -> float:
        """Distance (km) d'un point à une commune : 0 s'il est dedans."""
        if any(dans_anneau(lon, lat, p[0]) and not any(dans_anneau(lon, lat, t) for t in p[1:]) for p in polys):
            return 0.0
        return min(distance_anneau(lon, lat, p[0]) for p in polys)

    def distance(self, lon, lat, code) -> float | None:
        """Distance du point au contour simplifié de la commune, None si ce contour est inconnu."""
        polys = self.contours.get(code)
        return self.jusqu_a(lon, lat, polys) if polys else None

    def contour_officiel(self, code) -> list:
        """Contour complet : le nôtre, simplifié, a perdu les petites îles et les presqu'îles (Porquerolles, Giens…)."""
        if code not in self.officiels:
            try:
                g = json.loads(self.interroger(f"{GEO}/communes/{code}?fields=contour&format=json")).get("contour")
            except urllib.error.HTTPError as e:
                if e.code != 404:
                    raise
                g = None
            self.officiels[code] = [] if not g else g["coordinates"] if g["type"] == "MultiPolygon" else [g["coordinates"]]
        return self.officiels[code]

    def sous(self, lon, lat) -> str | None:
        """La commune où tombe le point, ou None (en mer, à l'étranger)."""
        for c, (x0, y0, x1, y1) in self.boites.items():
            if x0 <= lon <= x1 and y0 <= lat <= y1 and self.distance(lon, lat, c) == 0:
                return c
        return None

    def exacte(self, lon, lat) -> str | None:
        """Comme `sous`, d'après les contours officiels complets : pour écrire un nom de commune sur la carte."""
        rep = json.loads(self.interroger(f"{GEO}/communes?lon={lon}&lat={lat}&fields=code&format=json"))
        return rep[0]["code"] if rep else None

    def actuelle(self, insee) -> str:
        """Code de la commune actuelle (communes fusionnées, arrondissements)."""
        if re.match(r"751\d\d$", insee):
            return "75056"
        if re.match(r"6938\d$", insee):
            return "69123"
        if re.match(r"132\d\d$", insee):
            return "13055"
        return self.chef_lieu.get(insee, insee)

    def declarees(self, nom, cp) -> list[str]:
        """Communes que désignent un nom et un code postal : le département lève les homonymes
        (Montauban du Tarn-et-Garonne, Montauban-de-Bretagne)."""
        cp = (cp or "").strip()
        if len(cp) != 5:
            return []
        dep = departement_cp(cp)
        codes = sorted(c for c in self.par_nom.get(cle_nom(nom), ()) if departement(c) == dep)
        return [c for c in codes if c in self.cp.get(cp, ())] or codes

    def ecart(self, point, codes) -> float | None:
        """Distance du point à la plus proche des communes `codes`. Un écart n'est retenu que si le contour officiel
        complet le confirme."""
        ds = [d for d in (self.distance(*point, c) for c in codes) if d is not None]
        if ds and min(ds) > DOUTE_KM:
            ds += [self.jusqu_a(*point, polys) for polys in map(self.contour_officiel, codes) if polys]
        return min(ds) if ds else None

    def au_centre(self, point, codes) -> bool:
        return any(c in self.centre and km(point, self.centre[c]) < CENTRE_KM for c in codes)


def geocoder(demandes) -> dict:
    """{clé: (lon, lat, insee, score, type)} pour des adresses {clé: (adresse, code postal, commune)}.
    Seuls les numéros et les rues reconnus sont gardés : un lieu-dit ou une commune ne vaut pas une adresse."""
    demandes = {k: v for k, v in demandes.items() if (v[0] or "").strip()}
    out = {}
    cles = list(demandes)
    for i in range(0, len(cles), 1000):
        t = io.StringIO()
        w = csv.writer(t)
        w.writerow(["cle", "adresse", "cp", "commune"])
        for j, k in enumerate(cles[i:i + 1000]):
            w.writerow([i + j, *(re.sub(r"\s+", " ", x or "") for x in demandes[k])])
        sep = "pollutionsplus"
        champs = [("columns", "adresse"), ("columns", "commune"), ("postcode", "cp")]
        corps = "".join(f'--{sep}\r\nContent-Disposition: form-data; name="{n}"\r\n\r\n{v}\r\n' for n, v in champs)
        corps += f'--{sep}\r\nContent-Disposition: form-data; name="data"; filename="a.csv"\r\nContent-Type: text/csv\r\n\r\n{t.getvalue()}\r\n--{sep}--\r\n'
        rep = fetch(BAN, corps.encode(), {"Content-Type": f"multipart/form-data; boundary={sep}"})
        for r in csv.DictReader(io.StringIO(rep.decode("utf-8"))):
            if r.get("result_type") in ("housenumber", "street") and float(r["result_score"] or 0) >= 0.6:
                out[cles[int(r["cle"])]] = (round(float(r["longitude"]), 5), round(float(r["latitude"]), 5), r["result_citycode"], float(r["result_score"]), r["result_type"])
    return out


def replacer(communes, codes, geo):
    """Position de repli d'un site mal placé : son adresse si elle est dans la commune déclarée, sinon le centre
    de la commune. Rend (point, précision, commune) ou None."""
    codes = [communes.actuelle(c) for c in codes]
    if geo and communes.actuelle(geo[2]) in codes:
        return (geo[0], geo[1]), ADRESSE, communes.actuelle(geo[2])
    for c in codes:
        if c in communes.centre:
            return communes.centre[c], CENTRE, c
    return None


# ── Sols pollués, SIS ───────────────────────────────────────────────────────────────────────

def controler_sols(sites, communes, geocode=geocoder):
    """`sites` : [{code, nom, lon, lat, insee: [codes], cp, adresse, polygone}]. Rend {indice: correction}, où une
    correction vaut {precis} et, si le site bouge ou change de commune, {point} et {insee}."""
    out, a_placer = {}, []
    for i, s in enumerate(sites):
        point = (s["lon"], s["lat"])
        codes = [c if c in communes.contours else communes.actuelle(c) for c in s["insee"]]
        ecart = communes.ecart(point, codes)
        if not en_france(*point):
            a_placer.append(i)
            continue
        if ecart is None:
            continue
        if ecart > DOUTE_KM:
            ici = communes.exacte(*point)
            cps = communes.cp.get(s["cp"], set())
            nomme = ici in communes.nom and len(cle_nom(communes.nom[ici])) > 5 and cle_nom(communes.nom[ici]) in cle_nom(s["nom"])
            if ici in communes.nom and (nomme or (ici in cps and not cps & {communes.actuelle(c) for c in codes})):
                # le code postal, ou le nom du site, désigne la commune où se trouve le point : c'est le code de
                # commune qui est faux
                out[i] = {"precis": EXACT, "insee": ici}
            elif ecart > FAUX_KM and cps & {communes.actuelle(c) for c in codes}:
                a_placer.append(i)
            else:
                out[i] = {"precis": HORS_COMMUNE}
        elif not s["polygone"] and communes.au_centre(point, codes):
            out[i] = {"precis": CENTRE}
    memes = defaultdict(list)
    for i, s in enumerate(sites):
        if not s["polygone"] and i not in out:
            memes[(s["lon"], s["lat"])].append(i)
    for l in memes.values():
        if len({cle_nom(sites[i]["nom"]) for i in l}) >= 3:
            out.update({i: {"precis": POINT_COMMUN} for i in l if i not in a_placer})
    geo = geocode({i: (sites[i]["adresse"], sites[i]["cp"], sites[i].get("commune", "")) for i in a_placer})
    for i in a_placer:
        r = replacer(communes, sites[i]["insee"], geo.get(i))
        # un terrain dessiné par l'administration ne cède sa place qu'à une adresse, pas au centre de la commune
        if r and (r[1] == ADRESSE or not (sites[i]["polygone"] and en_france(sites[i]["lon"], sites[i]["lat"]))):
            out[i] = {"precis": r[1], "point": r[0], "insee": r[2]}
        elif not en_france(sites[i]["lon"], sites[i]["lat"]):
            out[i] = {"perdu": True}
        else:
            out[i] = {"precis": HORS_COMMUNE}
    return out


# ── Usines : deux registres officiels ───────────────────────────────────────────────────────

def registre_icpe(chemin=None) -> dict:
    """Adresse et position de chaque installation classée, par numéro AIOT."""
    if chemin:
        return {r["codeAIOT"]: r for r in json.loads(Path(chemin).read_text())}
    champs = ("codeAIOT", "raisonSociale", "adresse1", "adresse2", "adresse3", "codePostal", "commune", "longitude", "latitude")

    def page(n):
        j = json.loads(fetch(f"{ICPE}?page={n}&page_size=100"))
        return j["total_pages"], [{k: d.get(k) for k in champs} for d in j["data"]]

    total, lignes = page(1)
    with ThreadPoolExecutor(4) as ex:
        for _, l in ex.map(page, range(2, total + 1)):
            lignes += l
    print(f"registre des installations classées : {len(lignes)}")
    return {r["codeAIOT"]: r for r in lignes}


def adresse_icpe(r):
    return " ".join(x.strip() for x in (r["adresse1"], r["adresse2"], r["adresse3"]) if x), r["codePostal"], r["commune"]


# Mots trop courants pour dire qu'une zone de la BD TOPO porte le nom de l'usine
BANALS = set("FRANCE USINE SOCIETE ZONE INDUSTRIELLE INDUSTRIEL INDUSTRIE INDUSTRIES SITE STATION PARC CENTRE GROUPE ACTIVITES CENTRALE SYNDICAT "
             "EARL SCEA GAEC MIXTE DEPARTEMENTAL ETABLISSEMENT ETABLISSEMENTS FRERES NORD SUD EST OUEST SAINT SAINTE EUROPE SERVICES SERVICE EAUX EPURATION "
             "DECHETS DECHETERIE TRAITEMENT TRANSPORT TRANSPORTS ENERGIE AGRICOLE COOPERATIVE CARRIERE CARRIERES LOGISTIQUE".split())


def mots(nom) -> set:
    return set(re.findall(r"[A-Z]{4,}", unicodedata.normalize("NFKD", str(nom or "")).encode("ascii", "ignore").decode().upper())) - BANALS


def zones_topo(points) -> dict:
    """{point: [(catégorie, toponyme)]} : zones d'activité de la BD TOPO de l'IGN à moins de 150 m."""

    def lire(p):
        rep = json.loads(fetch(f"{TOPO}?" + urllib.parse.urlencode({
            "SERVICE": "WFS", "VERSION": "2.0.0", "REQUEST": "GetFeature", "TYPENAMES": "BDTOPO_V3:zone_d_activite_ou_d_interet",
            "OUTPUTFORMAT": "application/json", "COUNT": 20, "PROPERTYNAME": "categorie,toponyme",
            "CQL_FILTER": f"DWITHIN(geometrie,POINT({p[1]} {p[0]}),150,meters)",
        }), timeout=60))
        return p, [(f["properties"].get("categorie"), f["properties"].get("toponyme")) for f in rep["features"]]

    with ThreadPoolExecutor(8) as ex:
        return dict(ex.map(lire, sorted(set(points))))


def indice_topo(zones, nom, commune) -> int:
    """2 : une zone d'activité voisine porte le nom de l'usine ; 1 : le point est dans une zone industrielle ; 0 : rien."""
    cherches = mots(nom) - mots(commune)
    actives = [z for z in zones if z[0] in ("Industriel et commercial", "Gestion des eaux")]
    if any(cherches & mots(z[1]) for z in actives):
        return 2
    return 1 if actives else 0


def juger_usine(communes, codes, icpe, irep, indice, geo=None):
    """Meilleure position d'une usine selon ses deux registres : (point, précision).

    `codes` : communes déclarées ; `indice(point)` : ce qu'en dit la BD TOPO (voir indice_topo) ; `geo` : adresse
    géocodée. À preuves égales, le registre des installations classées l'emporte : quand les deux divergent de plus
    d'un kilomètre, son point tombe 335 fois dans une zone industrielle et l'autre non, 92 fois l'inverse
    (vérifié le 2026-12-24, et 92 contre 15 entre 250 m et 1 km) ; celui des rejets est souvent la mairie ou l'église."""
    ecarts = {p: communes.ecart(p, codes) for p in (icpe, irep) if p and en_france(*p)}
    if ecarts and all(e is None for e in ecarts.values()):
        return next(iter(ecarts)), EXACT  # contour inconnu : rien à comparer
    # un point en mer ou à l'étranger, loin de la commune déclarée, ne vaut rien
    pts = [p for p, e in ecarts.items() if e <= DOUTE_KM or communes.sous(*p)]
    if not pts:
        r = replacer(communes, codes, geo)
        return (r[0], r[1]) if r else (icpe or irep, HORS_COMMUNE)
    if len(pts) == 1 or km(*pts) <= ECART_KM:
        # d'accord, ou presque : le registre des installations classées, plus fin, sauf s'il donne le centre de la commune
        p = next((p for p in pts if not communes.au_centre(p, codes)), pts[0])
        if ecarts[p] <= DOUTE_KM:
            return p, CENTRE if communes.au_centre(p, codes) and not indice(p) else EXACT
        return p, EXACT if len(pts) == 2 or indice(p) == 2 else HORS_COMMUNE
    a, b = pts
    ia, ib = indice(a), indice(b)
    if (ia == 2) != (ib == 2):
        return (a if ia == 2 else b), EXACT
    dedans = [p for p in pts if ecarts[p] <= DOUTE_KM]
    if len(dedans) == 1:
        p, autre = dedans[0], b if dedans[0] == a else a
        if indice(p) >= max(1, indice(autre)):
            return p, EXACT
        if indice(autre) > indice(p) and ecarts[autre] <= FAUX_KM:
            return autre, HORS_COMMUNE
        return p, DESACCORD
    if not dedans:
        return min(pts, key=lambda p: ecarts[p]), HORS_COMMUNE
    if ia != ib:
        return (a if ia > ib else b), EXACT
    if geo and geo[4] == "housenumber":
        for p, autre in ((a, b), (b, a)):
            if km(p, geo) < 0.5 and km(autre, geo) > 3 * km(p, geo) + 0.5:
                return p, EXACT
    return a, DESACCORD


def corriger_usines(d, nom, communes, registre, connues=None, geocode=geocoder, topo=zones_topo):
    """Corrige sur place un fichier { columns, rows } d'usines. `connues` : {AIOT: (point, précision)}, positions déjà
    jugées dans industrie.json, reprises telles quelles : une même usine n'a qu'un point, quelle que soit la carte."""
    if (d.get("controle") or {}).get("positions"):
        print(f"{nom} : positions déjà contrôlées, relancer la collecte pour recommencer")
        return {}
    connues = connues or {}
    c = {k: i for i, k in enumerate(d["columns"])}
    if "precis" not in c:
        c["precis"] = len(d["columns"])
        d["columns"].append("precis")
        for r in d["rows"]:
            r.append(EXACT)
    cle = c.get("aiot", 0)
    avant = len(d["rows"])
    d["rows"][:] = [r for r in d["rows"] if not FACTICE.search(str(r[c["nom"]]))]
    cas, demandes, a_voir = [], {}, set()
    for i, r in enumerate(d["rows"]):
        x = registre.get(r[cle])
        codes = communes.declarees(x["commune"], x["codePostal"]) if x else []
        if not codes:
            continue
        ici = (r[c["lon"]], r[c["lat"]])
        icpe = (round(x["longitude"], 5), round(x["latitude"], 5)) if x["longitude"] is not None else None
        irep = ici if nom == "industrie" else None
        cas.append((i, x, codes, icpe, irep, ici))
        sur = [p for p in (icpe, irep) if p]
        if r[cle] in connues:
            continue
        a_voir.update(p for p in sur if communes.au_centre(p, codes))
        if any((communes.ecart(p, codes) or 0) > DOUTE_KM for p in sur) or (len(sur) == 2 and km(*sur) > ECART_KM):
            demandes[i] = adresse_icpe(x)
            a_voir.update(p for p in sur if en_france(*p))
    geo, zones = geocode(demandes), topo(a_voir)
    bilan = {"deplaces": 0, "signales": 0, "factices": avant - len(d["rows"])}
    bouges = {}
    for i, x, codes, icpe, irep, ici in cas:
        r = d["rows"][i]
        if r[cle] in connues:
            point, precis = connues[r[cle]]
        else:
            etiquette = f"{r[c['nom']]} {x['raisonSociale']}"
            point, precis = juger_usine(communes, codes, icpe, irep, lambda p: indice_topo(zones.get(p, []), etiquette, x["commune"]), geo.get(i))
        if "insee" in c:
            # Géorisques déduit le code de la commune du point : faux avec lui, il se corrige avec lui
            if km(point, ici) > ECART_KM and precis != HORS_COMMUNE:
                r[c["commune"]], r[c["insee"]] = communes.nom[codes[0]], codes[0]
            elif not r[c["insee"]]:
                r[c["insee"]] = codes[0]
        r[c["lon"]], r[c["lat"]], r[c["precis"]] = point[0], point[1], precis
        bilan["signales"] += precis != EXACT
        if km(point, ici) > 0.05:
            bilan["deplaces"] += 1
            bouges[r[cle]] = (point, r[c["insee"]] if "insee" in c else None, r[c["commune"]])
            print(f"  {nom} {r[cle]} {r[c['nom']][:40]} ({r[c['commune']]}) : déplacé de {km(point, ici):.1f} km, précision {precis}")
    d.setdefault("controle", {})["positions"] = bilan
    print(f"{nom} : {bilan}")
    return bouges


def suivre(accidents, bouges):
    """Les accidents posés sur une usine bougent avec elle."""
    c = {k: i for i, k in enumerate(accidents["columns"])}
    n = 0
    for r in accidents["rows"]:
        if r[c["aiot"]] in bouges:
            (r[c["lon"]], r[c["lat"]]), insee, commune = bouges[r[c["aiot"]]]
            r[c["insee"]], r[c["commune"]] = insee, commune
            n += 1
    return n


def main(argv):
    chemin = argv.pop(argv.index("--icpe") + 1) if "--icpe" in argv else None
    noms = [a for a in argv if a != "--icpe"]
    if not noms or set(noms) - {"industrie", "seveso", "plastique"}:
        raise SystemExit(__doc__)
    lire = lambda n: json.loads((DATA / f"{n}.json").read_text(encoding="utf-8"))  # noqa: E731
    ecrire = lambda n, d: (DATA / f"{n}.json").write_text(json.dumps(d, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")  # noqa: E731
    communes, registre = Communes.charger(), registre_icpe(chemin)
    for nom in noms:
        d, ind = lire(nom), lire("industrie")
        ci = {k: i for i, k in enumerate(ind["columns"])}
        connues = {} if nom == "industrie" or "precis" not in ci else {r[0]: ((r[ci["lon"]], r[ci["lat"]]), r[ci["precis"]]) for r in ind["rows"]}
        bouges = corriger_usines(d, nom, communes, registre, connues)
        if nom == "plastique":
            suivre(d["accidents"], bouges)
        if nom == "seveso" and bouges and (DATA / "accidents.json").exists():
            acc = lire("accidents")
            if suivre(acc, bouges):
                ecrire("accidents", acc)
        ecrire(nom, d)


if __name__ == "__main__":
    sys.path.insert(0, str(Path(__file__).resolve().parent))
    main(sys.argv[1:])
