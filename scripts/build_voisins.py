#!/usr/bin/env python3
"""Construit public/data/voisins.json, voisins-fin.json et geo/voisins.json : la France face à ses voisins,
pour les particules fines (PM2,5) et les eaux de baignade.

Sources
  - SatPM V6.GL.03 (ACAG, université Washington à Saint-Louis, CC BY 4.0) : moyenne annuelle à 0,01°, calculée de la
    même façon pour tous les pays à partir de satellites, d'un modèle et de stations. C'est une ESTIMATION.
    La version V5.GL.07.02 de la même équipe sert à dire de combien un pays bouge d'un calcul à l'autre.
  - Agence européenne pour l'environnement : mesures validées des stations (médiane par pays, nombre, rythme).
  - Eurostat : eaux de baignade « excellentes » (sdg_14_40) et population (tps00001).
  - Natural Earth : contours des pays et villes (domaine public).

Pourquoi pas les nitrates des nappes : Eurostat écrit que leur comparabilité entre pays est « limitée ».

Chaque filtre est un hexagone d'une grille posée sur une projection équivalente ; quatre finesses emboîtées
(60, 30, 15 et 7,5 km). src/lib/voisins.ts refait la même projection : les deux doivent rester d'accord.

Dépendances : numpy h5py shapely pyarrow pyshp. Lancé par .github/workflows/data-voisins.yml.
Un dossier donné en argument sert de cache pour les gros fichiers.
"""
import csv
import io
import json
import re
import statistics
import sys
import time
import urllib.request
import zipfile
from concurrent.futures import ThreadPoolExecutor
from datetime import date, datetime
from pathlib import Path

import numpy as np

RACINE = Path(__file__).resolve().parent.parent
DATA = RACINE / "public" / "data"
S3 = "https://s3.us-east-1.amazonaws.com/satpmdata/"
AEE = "https://eeadmz1-downloads-api-appservice.azurewebsites.net/ParquetFile/urls"
EUROSTAT = "https://ec.europa.eu/eurostat/api/dissemination/statistics/1.0/data/"
NATURAL_EARTH = "https://naciscdn.org/naturalearth/10m/cultural/ne_10m_{}.zip"
UA = {"User-Agent": "Mozilla/5.0 (compatible; data-build)"}

# code Eurostat, nom français, nom dans les tableaux SatPM ; l'ordre est repris par le site
PAYS = [("FR", "France", "France"), ("UK", "Royaume-Uni", "United Kingdom"), ("BE", "Belgique", "Belgium"), ("LU", "Luxembourg", "Luxembourg"),
        ("DE", "Allemagne", "Germany"), ("CH", "Suisse", "Switzerland"), ("IT", "Italie", "Italy"), ("ES", "Espagne", "Spain")]
ISO3 = {"FR": "FRA", "UK": "GBR", "BE": "BEL", "LU": "LUX", "DE": "DEU", "CH": "CHE", "IT": "ITA", "ES": "ESP"}
AUTOUR = ("PRT", "IRL", "NLD", "AUT", "DNK", "CZE", "POL", "SVN", "HRV", "SVK", "HUN", "BIH", "MNE", "SRB", "ALB", "LIE", "IMN", "JEY", "GGY", "SMR", "VAT", "MCO", "AND")
CADRE = (-14.0, 35.5, 24.0, 61.0)
LAT0, LON0, TERRE = 46.5, 4.0, 6371.0
RAYONS = (30.0, 15.0, 7.5, 3.75)  # demi-écart entre deux filtres, en km
COUVERT = (0.42, 0.45, 0.5, 0.5)  # part de terre du pays qu'il faut sous un filtre pour le poser


def lire(url, data=None, essais=4, delai=180):
    entetes = {**UA, **({"Content-Type": "application/json"} if data else {})}
    for i in range(essais):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, data=data, headers=entetes), timeout=delai) as r:
                return r.read()
        except OSError:
            if i == essais - 1:
                raise
            time.sleep(5 * (i + 1))


def garder(url, cache):
    """Fichier lourd, repris du cache s'il y est"""
    f = cache / url.rsplit("/", 1)[1] if cache else None
    if f and f.exists():
        return f.read_bytes()
    b = lire(url)
    if f:
        f.write_bytes(b)
    return b


def projeter(lon, lat):
    """Azimutale équivalente de Lambert, sphère, centre 46,5° N 4° E ; km"""
    p, l, p0 = np.radians(lat), np.radians(np.asarray(lon) - LON0), np.radians(LAT0)
    k = np.sqrt(2 / (1 + np.sin(p0) * np.sin(p) + np.cos(p0) * np.cos(p) * np.cos(l)))
    return TERRE * k * np.cos(p) * np.sin(l), TERRE * k * (np.cos(p0) * np.sin(p) - np.sin(p0) * np.cos(p) * np.cos(l))


def maille(x, y, r):
    """Rang (ligne, colonne) de l'hexagone le plus proche ; r : demi-écart entre deux centres"""
    h = r * 3 ** 0.5
    q = np.round(y / h).astype(int)
    d0 = l0 = c0 = None
    for e in (-1, 0, 1):
        l = q + e
        o = np.where(l % 2, r, 0)
        c = np.round((x - o) / (2 * r)).astype(int)
        d = (x - (2 * r * c + o)) ** 2 + (y - l * h) ** 2
        if d0 is None:
            d0, l0, c0 = d, l, c
        else:
            m = d < d0
            d0, l0, c0 = np.where(m, d, d0), np.where(m, l, l0), np.where(m, c, c0)
    return l0, c0


def grille_satpm(octets, champ):
    import h5py

    h = h5py.File(io.BytesIO(octets))
    la, lo = h["lat"][:], h["lon"][:]
    i, j = np.where((la > 36.002) & (la < 60.95))[0], np.where((lo > -10) & (lo < 19))[0]
    a = h[champ][i[0]:i[-1] + 1, j[0]:j[-1] + 1].astype("f4")
    a[a < 0] = np.nan  # -999 : pas de valeur
    return la[i], lo[j], a


def pays_des_pixels(formes, lo, la):
    from shapely import contains_xy, prepare

    LO, LA = np.meshgrid(lo, la)
    p = np.full(LO.shape, -1, "i1")
    for n, (code, *_ ) in enumerate(PAYS):
        g = formes[code]
        prepare(g)
        x0, y0, x1, y1 = g.bounds
        s = np.ix_(np.where((la > y0) & (la < y1))[0], np.where((lo > x0) & (lo < x1))[0])
        t = p[s]
        t[contains_xy(g, LO[s], LA[s])] = n
        p[s] = t
    return p


def filtres(a, pays, x, y, poids, r, couvert, pixel):
    """Lignes [ligne, première colonne, pays (un chiffre par filtre, « . » sans filtre), valeurs × 10]"""
    ok = (pays >= 0) & ~np.isnan(a)
    l, c = maille(x[ok], y[ok], r)
    u, iv = np.unique((l + 5000) * 100000 + (c + 5000), return_inverse=True)
    s = np.zeros((len(u), len(PAYS)))
    v = s.copy()
    np.add.at(s, (iv, pays[ok]), poids[ok])
    np.add.at(v, (iv, pays[ok]), (a * poids)[ok])
    plein = 2 * 3 ** 0.5 * r * r / pixel
    n = s.argmax(1)
    lux = [p[0] for p in PAYS].index("LU")
    n[s[:, lux] > 0.25 * plein] = lux  # à 60 km, le Luxembourg n'aurait sinon aucun filtre
    garde = s.sum(1) >= couvert * plein
    par_ligne = {}
    for k in np.where(garde)[0]:
        par_ligne.setdefault(int(u[k] // 100000 - 5000), {})[int(u[k] % 100000 - 5000)] = (int(n[k]), round(10 * v[k, n[k]] / s[k, n[k]]))
    out = []
    for li in sorted(par_ligne, reverse=True):
        d = par_ligne[li]
        c0, c1 = min(d), max(d)
        out.append([li, c0, "".join(str(d[c][0]) if c in d else "." for c in range(c0, c1 + 1)), [d[c][1] for c in sorted(d)]])
    return out


def stations(annee):
    """{ code : (médiane, nombre de points, part rendant une valeur par jour) }, points couvrant 75 % de l'année"""
    import pyarrow.compute as pc
    import pyarrow.parquet as pq

    debut, fin = datetime(annee, 1, 1), datetime(annee + 1, 1, 1)
    jours = (fin - debut).days
    travaux = []
    for code, *_ in PAYS:
        for pas in ("hour", "day"):
            q = {"countries": [code], "cities": [], "pollutants": ["PM2.5"], "dataset": 2, "source": "API", "dateTimeStart": f"{annee}-01-01T00:00:00Z",
                 "dateTimeEnd": f"{annee}-12-31T23:00:00Z", "aggregationType": pas}
            for u in re.findall(r"https://\S+\.parquet", lire(AEE, json.dumps(q).encode()).decode()) if code != "UK" else []:
                travaux.append((code, pas, u))

    def moyenne(t):
        code, pas, u = t
        tab = pq.read_table(io.BytesIO(lire(u, delai=60)), columns=["Start", "Value", "Validity"],
                            filters=[("Start", ">=", debut), ("Start", "<", fin), ("Validity", ">=", 1)])
        if len(tab) < 0.75 * jours * (24 if pas == "hour" else 1):
            return None
        return code, u, pas, float(pc.mean(tab["Value"]).as_py())

    with ThreadPoolExecutor(24) as ex:
        res = [m for m in ex.map(moyenne, travaux) if m]
    out = {}
    for code, *_ in PAYS:
        r = {u: (pas, m) for c, u, pas, m in res if c == code}
        if r:
            out[code] = (round(statistics.median(m for _, m in r.values()), 1), len(r), round(sum(p == "day" for p, _ in r.values()) / len(r), 2))
    return out


def eurostat(jeu, **filtres_):
    q = "&".join(f"{k}={v}" for k, vs in filtres_.items() for v in (vs if isinstance(vs, (list, tuple)) else [vs]))
    d = json.loads(lire(f"{EUROSTAT}{jeu}?format=JSON&{q}"))
    dims, tailles = d["id"], d["size"]
    noms = [sorted(d["dimension"][k]["category"]["index"], key=d["dimension"][k]["category"]["index"].get) for k in dims]
    out = {}
    for rang, v in d["value"].items():
        r, cle = int(rang), []
        for t, n in zip(reversed(tailles), reversed(noms)):
            cle.append(n[r % t])
            r //= t
        out[tuple(reversed(cle))] = v
    return dims, out


def baignade():
    dims, v = eurostat("sdg_14_40", geo=[p[0] for p in PAYS], unit="NR", lastTimePeriod=1)
    a, g, t = dims.index("aquaenv"), dims.index("geo"), dims.index("time")
    annee = max(k[t] for k in v)
    return int(annee), {(k[g], k[a]): int(x) for k, x in v.items() if k[t] == annee}


def natural_earth(couche):
    """[(attributs, géométrie GeoJSON)]"""
    import shapefile

    z = zipfile.ZipFile(io.BytesIO(lire(NATURAL_EARTH.format(couche))))
    base = next(n for n in z.namelist() if n.endswith(".shp"))[:-4]
    r = shapefile.Reader(shp=io.BytesIO(z.read(base + ".shp")), dbf=io.BytesIO(z.read(base + ".dbf")), encoding="utf-8")
    return [({k.lower(): v for k, v in s.record.as_dict().items()}, s.shape.__geo_interface__) for s in r.iterShapeRecords()]


def villes(formes):
    from shapely.geometry import Point

    fr = {"Milan": "Milan", "Rome": "Rome", "London": "Londres", "Turin": "Turin", "Venice": "Venise", "Naples": "Naples", "Genoa": "Gênes", "Florence": "Florence", "Bologna": "Bologne",
          "Barcelona": "Barcelone", "Seville": "Séville", "Valencia": "Valence", "Córdoba": "Cordoue", "Zaragoza": "Saragosse", "Munich": "Munich", "Cologne": "Cologne", "Hamburg": "Hambourg",
          "Frankfurt": "Francfort", "Nürnberg": "Nuremberg", "Dresden": "Dresde", "Hannover": "Hanovre", "Brussels": "Bruxelles", "Antwerpen": "Anvers", "Bern": "Berne", "Geneva": "Genève",
          "Zürich": "Zurich", "Edinburgh": "Édimbourg", "Marseille": "Marseille", "Padova": "Padoue", "Verona": "Vérone", "Parma": "Parme", "Málaga": "Malaga", "Palma": "Palma", "Cádiz": "Cadix",
          "Granada": "Grenade", "La Coruña": "La Corogne", "Gent": "Gand", "Brugge": "Bruges", "Mainz": "Mayence", "Freiburg": "Fribourg-en-Brisgau", "Basel": "Bâle", "Siracusa": "Syracuse",
          "Cagliari": "Cagliari", "Taranto": "Tarente", "Burgos": "Burgos", "Trento": "Trente", "Perugia": "Pérouse", "Modena": "Modène", "Ravenna": "Ravenne",
          "Palermo": "Palerme", "Hanover": "Hanovre", "Bremen": "Brême", "Saarbrücken": "Sarrebruck", "Catania": "Catane", "Livorno": "Livourne", "Messina": "Messine", "Luzern": "Lucerne", "Koblenz": "Coblence", "Regensburg": "Ratisbonne", "Augsburg": "Augsbourg", "Murcia": "Murcie", "Pamplona": "Pampelune", "San Sebastián": "Saint-Sébastien", "Magdeburg": "Magdebourg", "Salerno": "Salerne", "Bergamo": "Bergame", "Ferrara": "Ferrare", "Treviso": "Trévise", "Como": "Côme", "Pisa": "Pise", "Salamanca": "Salamanque", "Tarragona": "Tarragone", "Cartagena": "Carthagène", "Castello": "Castellón", "Ancona": "Ancône", "Novara": "Novare", "Würzburg": "Wurtzbourg", "Duisburg": "Duisbourg"}
    out = []
    for d, g in natural_earth("populated_places_simple"):
        lon, lat = g["coordinates"][:2]
        n = next((i for i, p in enumerate(PAYS) if d["adm0_a3"] == ISO3[p[0]]), None)
        if n is None or d["pop_max"] < 100_000 or not formes[PAYS[n][0]].buffer(0.1).contains(Point(lon, lat)):
            continue
        nom = d["name"].strip("\u200e ")
        out.append([fr.get(nom, nom), round(lon, 2), round(lat, 2), n, int(d["pop_max"])])
    return sorted(out, key=lambda v: -v[4])


def contours():
    from shapely import make_valid
    from shapely.geometry import box, shape

    cadre = box(*CADRE)
    code = {v: k for k, v in ISO3.items()}
    tout = {d["adm0_a3"]: g for d, g in natural_earth("admin_0_countries")}
    fin = {code.get(k, k): make_valid(shape(g)).intersection(cadre) for k, g in tout.items() if k in code or k in AUTOUR}
    feats = []
    for code, g in fin.items():
        nous = code in ISO3
        s = g.simplify(0.003 if nous else 0.012)
        polys = [p for p in getattr(s, "geoms", [s]) if p.geom_type == "Polygon" and p.area > (0.0004 if nous else 0.002)]
        co = [[[[round(x, 3), round(y, 3)] for x, y in a.coords] for a in (p.exterior, *p.interiors)] for p in polys]
        if co:
            feats.append({"type": "Feature", "properties": {"id": code, "nous": int(nous)}, "geometry": {"type": "MultiPolygon", "coordinates": co}})
    return fin, {"type": "FeatureCollection", "features": feats}


def dernier(prefixe):
    """Dernier fichier annuel sous un préfixe : (année, clé)"""
    cles = re.findall(r"<Key>([^<]+\.nc)</Key>", lire(f"{S3}?list-type=2&max-keys=1000&prefix={prefixe}").decode())
    return {int(re.search(r"\.(\d{4})01-\d{4}12\.nc$", k).group(1)): k for k in cles}


def main():
    cache = Path(sys.argv[1]) if len(sys.argv) > 1 else None
    v6, v5 = dernier("V6GL03/CNNPM25/Annual/EU/"), dernier("V5GL0702/GWRPM25/Annual/Europe/")
    annee = max(v6)
    formes, geo = contours()
    la, lo, a = grille_satpm(garder(S3 + v6[annee], cache), "PM25")
    _, _, b = grille_satpm(garder(S3 + v5[annee], cache), "GWRPM25")
    if a.shape[1] != b.shape[1] or a.shape[0] < b.shape[0]:
        raise SystemExit(f"grilles différentes : {a.shape} et {b.shape}")
    pays = pays_des_pixels(formes, lo, la)
    LO, LA = np.meshgrid(lo, la)
    x, y = projeter(LO, LA)
    poids = np.cos(np.radians(LA))
    pixel = (TERRE * np.radians(0.01)) ** 2
    niveaux = [{"r": r, "lignes": filtres(a, pays, x, y, poids, r, c, pixel)} for r, c in zip(RAYONS, COUVERT)]

    def surface(g, n):
        nl = len(b)  # la V5 s'arrête à 59° N, avant les Shetland
        m = (pays[:nl] == n) & ~np.isnan(a[:nl]) & ~np.isnan(b)
        return float((g[:nl] * poids[:nl])[m].sum() / poids[:nl][m].sum())

    ecarts = sorted(round(abs(surface(a, n) - surface(b, n)), 1) for n in range(len(PAYS)))
    region = {r["Region"]: r for r in csv.DictReader(io.StringIO(lire(S3 + f"V6GL03/RegionSummaries/GlobalPM25-V6GL03-Annual-1998-{annee}-wThresFrac.csv").decode())) if r["Year"] == str(annee)}
    st = stations(annee)
    an_bain, bain = baignade()
    dims, popu = eurostat("tps00001", geo=[p[0] for p in PAYS], time=annee)
    habitants = {k[dims.index("geo")]: v for k, v in popu.items()}
    fiches = []
    for code, nom, satpm in PAYS:
        med, nb, jour = st.get(code, (None, 0, None))
        fiches.append({"id": code, "nom": nom, "moy": float(region[satpm]["Population-Weighted PM2.5 [ug/m3]"]), "med": med, "stations": nb, "jour": jour,
                       "densite": round(nb / habitants[code] * 1e6, 1) if nb else None,
                       "mer": [bain.get((code, "CST_EXC")), bain.get((code, "CST"))] if bain.get((code, "CST")) else None,
                       "lac": [bain.get((code, "INL_EXC")), bain.get((code, "INL"))] if bain.get((code, "INL")) else None})
    jour = date.today().isoformat()
    source = "SatPM V6.GL.03 (ACAG, Washington University in St. Louis), Agence européenne pour l'environnement, Eurostat"
    ecrire = lambda f, d: f.write_text(json.dumps(d, ensure_ascii=False, separators=(",", ":")), "utf-8")  # noqa: E731
    ecrire(DATA / "voisins.json", {"source": source, "updated": jour, "annee": annee, "baignade": an_bain, "ecart": [ecarts[0], ecarts[-1]], "pays": fiches, "niveaux": niveaux[:2], "villes": villes(formes)})
    ecrire(DATA / "voisins-fin.json", {"source": source, "updated": jour, "annee": annee, "niveaux": niveaux[2:]})
    ecrire(DATA / "geo" / "voisins.json", geo)
    for p in fiches:
        print(p)
    print("écart V5/V6", ecarts, [sum(len(l[3]) for l in n["lignes"]) for n in niveaux])


if __name__ == "__main__":
    main()
