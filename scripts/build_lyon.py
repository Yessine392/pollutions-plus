"""Lyon rue par rue : immeubles, relief, air, bruit de nuit et sols pollués, pour la ville en 3D (src/lib/lyon.ts).

À relancer à la main une fois par an, quand Atmo Auvergne-Rhône-Alpes publie la carte annuelle suivante :
    pip install numpy rasterio shapely pyproj scipy
    python scripts/build_lyon.py [--annee 2025] [--cache dossier]

Sources :
- Air : cartes annuelles de NO2 au pas de 10 m, Atmo Auvergne-Rhône-Alpes (ODbL), service WCS. C'est un modèle.
- Bruit : carte stratégique du bruit routier de nuit (Ln), Métropole de Lyon, raster de 10 m (Licence Ouverte), modèle ;
  mesures quotidiennes du réseau Acoucité (Licence Ouverte), années validées seulement.
- Sols : secteurs d'information sur les sols et servitudes, API Géorisques (Licence Ouverte). CASIAS est écarté : une
  centaine de sites y sont empilés sur un même point, faute d'adresse.
- Immeubles, eau, ponts, rues, relief : BD TOPO et RGE ALTI de l'IGN (Licence Ouverte).

Sorties : public/data/lyon.json (repères, chiffres, stations, secteurs, rues) et public/data/lyon/ville.bin (gzip).
Tout est en mètres autour d'un centre, sur la projection de la carte (Mercator, à l'échelle de la latitude du centre).
"""
import argparse
import csv
import gzip
import io
import json
import math
import re
import statistics
import struct
import urllib.parse
import urllib.request
import zipfile
from concurrent.futures import ThreadPoolExecutor
from datetime import date
from pathlib import Path

RACINE = Path(__file__).resolve().parent.parent
BOITE = (838600, 6516600, 847200, 6524900)  # Lambert 93 : Lyon, du parc de Gerland à Caluire
CENTRE = (4.8445, 45.7600)
MARGE = 60
PAS_SOL, PAS_CHAMP, PAS_MASQUE = 20, 10, 5
QUART = 4  # les sommets des immeubles sont au quart de mètre
AIR = "https://sig.atmo-auvergnerhonealpes.fr/geoserver/ows"
IGN = "https://data.geopf.fr/wfs/ows"
LYON = "https://download.data.grandlyon.com"
MESURES = "https://data.grandlyon.com/fr/datapusher/ws/timeseries/bruit.mesures_observatoire_acoustique/all.csv?maxfeatures=-1&separator=;"
QUARTIERS = [  # repères posés à la main
    ("Fourvière", 4.8226, 45.7623), ("Croix-Rousse", 4.8310, 45.7745), ("Vieux Lyon", 4.8272, 45.7610), ("Bellecour", 4.8322, 45.7578),
    ("Part-Dieu", 4.8590, 45.7605), ("Perrache", 4.8262, 45.7490), ("Confluence", 4.8180, 45.7405), ("Guillotière", 4.8430, 45.7550),
    ("Jean Macé", 4.8425, 45.7460), ("Parc de la Tête d'Or", 4.8530, 45.7790), ("Brotteaux", 4.8570, 45.7685), ("Vaise", 4.8050, 45.7745),
]
TUNNELS = [("Tunnel de Fourvière", 4.8205, 45.7493), ("Tunnel de Fourvière", 4.8030, 45.7613)]


# ── formes simples, testées sans réseau ──
def varint(sortie: bytearray, v: int):
    v = (v << 1) ^ (v >> 63)  # zigzag
    while v > 127:
        sortie.append((v & 127) | 128)
        v >>= 7
    sortie.append(v)


def coder_batiments(polys) -> bytes:
    """[(anneaux de points entiers, pied en dm, hauteur en dm)] : écarts d'un sommet à l'autre, en varint."""
    s, px, py = bytearray(), 0, 0
    for anneaux, pied, haut in polys:
        varint(s, len(anneaux))
        varint(s, pied)
        varint(s, haut)
        for a in anneaux:
            varint(s, len(a))
            for x, y in a:
                varint(s, x - px)
                varint(s, y - py)
                px, py = x, y
    return bytes(s)


def ecarts(a):
    """Chaque case moins sa voisine de gauche (modulo 256 ou 65536) : la grille se compresse bien mieux."""
    import numpy as np

    d = a.copy()
    d[:, 1:] = a[:, 1:] - a[:, :-1]
    return np.ascontiguousarray(d).tobytes()


def mediane_nuits(lignes, station: str, mini: int = 200):
    """Dernière année validée d'une balise de bruit, avec assez de nuits : (année, nuit médiane, nuits)."""
    ans: dict[int, list[float]] = {}
    for l in lignes:
        if l["id_capteur"] == station and l["validee"] == "True" and l["lnight"]:
            ans.setdefault(int(l["date"][:4]), []).append(float(l["lnight"].replace(",", ".")))
    for an in sorted(ans, reverse=True):
        if len(ans[an]) >= mini:
            return an, round(statistics.median(ans[an]), 1), len(ans[an])
    return None


# ── lecture ──
def lire(url: str, cache: Path | None, nom: str) -> bytes:
    f = cache / nom if cache else None
    if f and f.exists():
        return f.read_bytes()
    err = None
    for _ in range(4):
        try:
            with urllib.request.urlopen(url, timeout=120) as r:
                b = r.read()
            if b[:15].lower().startswith(b"<!doctype html"):  # page de maintenance (Géorisques), servie avec un code 200
                raise OSError("une page web à la place des données")
            if f:
                f.write_bytes(b)
            return b
        except OSError as e:
            err = e
    raise SystemExit(f"{nom} : {err}")


def wfs(couche: str, cache, bbox=BOITE):
    q = {"service": "WFS", "version": "2.0.0", "request": "GetFeature", "typeNames": couche, "srsName": "EPSG:2154", "bbox": ",".join(map(str, bbox)) + ",EPSG:2154"}
    n = int(re.search(rb'numberMatched="(\d+)"', lire(f"{IGN}?{urllib.parse.urlencode({**q, 'resultType': 'hits'})}", None, couche))[1])
    page = lambda i: json.loads(lire(f"{IGN}?{urllib.parse.urlencode({**q, 'outputFormat': 'application/json', 'startIndex': i, 'count': 5000})}", cache, f"{couche.split(':')[1]}-{i}.json"))["features"]
    with ThreadPoolExecutor(5) as t:
        r = [f for p in t.map(page, range(0, n, 5000)) for f in p]
    if len({f["id"] for f in r}) != n:
        raise SystemExit(f"{couche} : {len(r)} objets reçus sur {n}")
    return r


def main():
    import numpy as np
    import rasterio
    import shapely
    from pyproj import Transformer
    from rasterio.features import rasterize
    from rasterio.transform import from_origin
    from scipy.ndimage import gaussian_filter, map_coordinates
    from shapely.geometry import shape

    ap = argparse.ArgumentParser()
    ap.add_argument("--annee", type=int, default=2025)
    ap.add_argument("--cache", type=Path)
    o = ap.parse_args()
    if o.cache:
        o.cache.mkdir(parents=True, exist_ok=True)

    k = math.cos(math.radians(CENTRE[1]))
    vers3857 = Transformer.from_crs(2154, 3857, always_xy=True)
    de3857 = Transformer.from_crs(3857, 2154, always_xy=True)
    wgs = Transformer.from_crs(4326, 3857, always_xy=True)
    cx, cy = wgs.transform(*CENTRE)

    def local(x, y):
        a, b = vers3857.transform(x, y)
        return (np.asarray(a) - cx) * k, (np.asarray(b) - cy) * k

    def lieu(lon, lat):
        a, b = wgs.transform(lon, lat)
        return round((a - cx) * k), round((b - cy) * k)

    # emprise : le plus grand rectangle de la projection contenu dans la boîte, arrondi à 100 m
    x0, y0, x1, y1 = BOITE
    coins = [local(x, y) for x, y in ((x0, y0), (x0, y1), (x1, y0), (x1, y1))]
    gx, dx = (100 * round(sorted(float(c[0]) for c in coins)[i] / 100) for i in (1, 2))
    by, hy = (100 * round(sorted(float(c[1]) for c in coins)[i] / 100) for i in (1, 2))
    print("emprise", gx, by, dx, hy)

    def grille(pas):
        """Centres des cases, du nord-ouest au sud-est, en Lambert 93."""
        X, Y = np.meshgrid(np.arange(gx + pas / 2, dx, pas), np.arange(hy - pas / 2, by, -pas))
        return de3857.transform(X / k + cx, Y / k + cy)

    # relief
    demi = 5
    w, h = (x1 - x0 + 2 * MARGE) // demi, (y1 - y0 + 2 * MARGE) // demi
    q = f"SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&LAYERS=ELEVATION.ELEVATIONGRIDCOVERAGE.HIGHRES&STYLES=&CRS=EPSG:2154&BBOX={x0 - MARGE},{y0 - MARGE},{x1 + MARGE},{y1 + MARGE}&WIDTH={w}&HEIGHT={h}&FORMAT=image/x-bil;bits=32"
    dem = np.frombuffer(lire(f"https://data.geopf.fr/wms-r?{q}", o.cache, "relief.bil"), "<f4").reshape(h, w)
    if not 100 < dem.min() < dem.max() < 500:
        raise SystemExit("relief : altitudes hors de Lyon")
    au_sol = lambda x, y: map_coordinates(dem, [(y1 + MARGE - np.asarray(y)) / demi - 0.5, (np.asarray(x) - x0 + MARGE) / demi - 0.5], order=1, mode="nearest")

    # champs de 10 m
    def lire_tif(b):
        with rasterio.open(io.BytesIO(b)) as r:
            return r.read(1).astype("f4"), r.transform

    q = f"service=WCS&version=2.0.1&request=GetCoverage&coverageId=mod_aura_region_{o.annee}__mod_aura_{o.annee}_no2_moyan&format=image/tiff&subset=X({x0 - 500},{x1 + 500})&subset=Y({y0 - 500},{y1 + 500})"
    no2, tn = lire_tif(lire(f"{AIR}?{q}", o.cache, f"no2-{o.annee}.tif"))
    z = zipfile.ZipFile(io.BytesIO(lire(f"{LYON}/files/grandlyon/imagerie/noi2022/ROUTE2022/GL_Rte_Ln.zip", o.cache, "bruit.zip")))
    ln, tb = lire_tif(z.read("GL_Rte_Ln.tif"))
    ln = np.where(ln < 0, 30, ln)
    prendre = lambda a, t, x, y, ordre=1: map_coordinates(a, [(t.f - np.asarray(y)) / 10 - 0.5, (np.asarray(x) - t.c) / 10 - 0.5], order=ordre, mode="nearest")
    X, Y = grille(PAS_CHAMP)
    # adouci d'une demi-case : le fichier est arrondi à l'unité et ferait des marches
    champ_no2 = np.clip(np.rint(prendre(gaussian_filter(no2, 0.7), tn, X, Y) * 5), 0, 255).astype("u1")
    champ_ln = np.clip(np.rint(prendre(ln, tb, X, Y) * 3), 0, 255).astype("u1")
    print("champs", champ_no2.shape, "NO2", no2.min(), no2.max(), "nuit", ln.max())

    # immeubles
    brut = wfs("BDTOPO_V3:batiment", o.cache)
    g = shapely.force_2d(np.array([shape(f["geometry"]) for f in brut]))
    haut = np.array([f["properties"]["hauteur"] or 0 for f in brut], float)
    logts = np.array([f["properties"]["nombre_de_logements"] or 0 for f in brut])
    c = shapely.centroid(g)
    lyon = shape(json.loads(lire("https://geo.api.gouv.fr/communes/69123?fields=nom&format=geojson&geometry=contour", o.cache, "lyon.geojson"))["geometry"])
    l93 = Transformer.from_crs(4326, 2154, always_xy=True)
    lyon = shapely.transform(lyon, l93.transform, interleaved=False)

    polys, emprises = [], []
    for p0, hm, ce in zip(shapely.simplify(g, 0.7), haut, c):
        if hm <= 0:
            continue
        for p in getattr(p0, "geoms", [p0]):
            if p.is_empty or p.area < 25:
                continue
            p = shapely.geometry.polygon.orient(p)
            anneaux = []
            for r in [p.exterior, *(t for t in p.interiors if shapely.Polygon(t).area > 12)]:
                a = np.asarray(r.coords)[:-1]
                u, v = local(a[:, 0], a[:, 1])
                pts = []
                for s in zip(np.rint(u * QUART).astype(int).tolist(), np.rint(v * QUART).astype(int).tolist()):
                    if not pts or pts[-1] != s:
                        pts.append(s)
                if len(pts) > 1 and pts[0] == pts[-1]:
                    pts.pop()
                anneaux.append(pts)
            anneaux = [a for i, a in enumerate(anneaux) if len(a) > 2 or i == 0]
            if len(anneaux[0]) < 3:
                continue
            xs, ys = zip(*anneaux[0])
            mx, my = (min(xs) + max(xs)) / 2 / QUART, (min(ys) + max(ys)) / 2 / QUART
            if not (gx < min(xs) / QUART and max(xs) / QUART < dx and by < min(ys) / QUART and max(ys) / QUART < hy):
                continue
            e = np.asarray(p.exterior.coords)
            alt = au_sol(e[:, 0], e[:, 1])
            pied = float(alt.min()) - 1
            polys.append(((int((my - by) // 500), int((mx - gx) // 500), my, mx), anneaux, round(pied * 10), round((float(np.median(alt)) + hm - pied) * 10)))
            emprises.append(p)
    ordre = sorted(range(len(polys)), key=lambda i: polys[i][0])
    polys = [polys[i][1:] for i in ordre]
    print("immeubles", len(polys), "sommets", sum(len(a) for p in polys for a in p[0]))

    # part des logements de la commune dont l'immeuble touche une case au-dessus d'un seuil (cases à moins de 5 m)
    # l'emprise coupe un bout de la commune : le chiffre porte sur toute la ville, avec son propre appel
    lb = [int(v) for v in lyon.bounds]
    ville = o.cache / "ville" if o.cache else None
    if ville:
        ville.mkdir(exist_ok=True)
    tous = wfs("BDTOPO_V3:batiment", ville, (lb[0] - 20, lb[1] - 20, lb[2] + 20, lb[3] + 20))
    q2 = q.split("&subset")[0] + f"&subset=X({lb[0] - 200},{lb[2] + 200})&subset=Y({lb[1] - 200},{lb[3] + 200})"
    nv, tv = lire_tif(lire(f"{AIR}?{q2}", o.cache, f"no2-ville-{o.annee}.tif"))
    gv = shapely.force_2d(np.array([shape(f["geometry"]) for f in tous]))
    lv = np.array([f["properties"]["nombre_de_logements"] or 0 for f in tous])
    shapely.prepare(lyon)
    dedans = shapely.contains(lyon, shapely.centroid(gv)) & (lv > 0)
    bo = shapely.bounds(gv)

    def bord(a, t, i):
        j0, j1 = int((bo[i, 0] - 5 - t.c) // 10), int((bo[i, 2] + 5 - t.c) // 10)
        i0, i1 = int((t.f - bo[i, 3] - 5) // 10), int((t.f - bo[i, 1] + 5) // 10)
        return a[i0 : i1 + 1, j0 : j1 + 1].max()

    idx = np.where(dedans)[0]
    air_b, nuit_b, lo = np.array([bord(nv, tv, i) for i in idx]), np.array([bord(ln, tb, i) for i in idx]), lv[idx]
    part = lambda m: round(float(lo[m].sum() / lo.sum()), 4)
    ty, tx = np.mgrid[0 : nv.shape[0], 0 : nv.shape[1]]
    en_ville = shapely.contains_xy(lyon, tv.c + 10 * (tx + 0.5), tv.f - 10 * (ty + 0.5))
    chiffres = {"logements": int(lo.sum()), "no2_min": float(nv[en_ville].min()), "no2_20": part(air_b > 20), "nuit_45": part(nuit_b > 45), "nuit_62": part(nuit_b > 62)}
    print(chiffres)

    # masques de 5 m : eau, secteurs aux sols pollués, ombre au pied des immeubles
    tm = from_origin(gx, hy, PAS_MASQUE, PAS_MASQUE)
    forme = (int((hy - by) / PAS_MASQUE), int((dx - gx) / PAS_MASQUE))
    en_local = lambda geo: shapely.transform(geo, local, interleaved=False)

    def masque(geos):
        """Part couverte de chaque case, comptée sur 5 x 5 points."""
        f = rasterize([(x, 1) for x in geos], (forme[0] * 5, forme[1] * 5), transform=from_origin(gx, hy, PAS_MASQUE / 5, PAS_MASQUE / 5), dtype="uint8")
        return np.rint(f.reshape(forme[0], 5, forme[1], 5).mean((1, 3)) * 255).astype("u1")

    eaux = [en_local(shapely.force_2d(shape(f["geometry"]))) for f in wfs("BDTOPO_V3:surface_hydrographique", o.cache)]
    eau = masque([e for e in eaux if e.area > 300])
    ombre = gaussian_filter(masque([en_local(p) for p in emprises]).astype("f4"), 1.6)
    ombre = (np.rint(ombre / 16) * 16).clip(0, 240).astype("u1")

    secteurs, vus = [], set()
    vers = Transformer.from_crs(4326, 3857, always_xy=True)
    for sorte in ("conclusions_sis", "conclusions_sup"):
        for arr in range(69381, 69390):
            # réponse vide (204) : aucun secteur dans cet arrondissement
            d = json.loads(lire(f"https://www.georisques.gouv.fr/api/v1/ssp/{sorte}?code_insee={arr}&page_size=100", o.cache, f"{sorte}-{arr}.json") or b'{"total_pages": 0, "data": []}')
            if d["total_pages"] > 1:
                raise SystemExit(f"{sorte} {arr} : plus d'une page")
            for s in d["data"]:
                if s["identifiant_ssp"] in vus or not s.get("geom"):
                    continue
                vus.add(s["identifiant_ssp"])
                geo = shapely.transform(shape(s["geom"]), lambda a, b: tuple((np.asarray(t) - c0) * k for t, c0 in zip(vers.transform(a, b), (cx, cy))), interleaved=False).buffer(0)
                p = geo.representative_point()
                if not (gx < p.x < dx and by < p.y < hy):
                    continue
                nom = re.sub(r"\s+", " ", s["nom"]).strip()
                secteurs.append({
                    "nom": nom.title() if nom.isupper() else nom, "adresse": re.sub(r"\s+", " ", s.get("adresse") or "").strip().lower(), "sorte": "sis" if sorte.endswith("sis") else "sup",
                    "ha": round(geo.area / 1e4, 2), "url": s["fiche_risque"], "maj": s["date_maj"], "x": round(p.x), "y": round(p.y),
                    "z": [[[round(a), round(b)] for a, b in r.exterior.coords[:-1]] for r in getattr(geo.simplify(1), "geoms", [geo.simplify(1)])],
                    "_g": geo,
                })
    sols = masque([s.pop("_g") for s in secteurs])
    print("secteurs", len(secteurs))

    # ponts : le relief de l'IGN ne les a pas ; [largeur, x, y, altitude, …]
    ponts, rues = [], {}
    for f in wfs("BDTOPO_V3:troncon_de_route", o.cache):
        p, l = f["properties"], np.asarray(f["geometry"]["coordinates"], float)
        if l.ndim != 2 or l.shape[1] < 3:
            continue
        u, v = local(l[:, 0], l[:, 1])
        if u.min() < gx or u.max() > dx or v.min() < by or v.max() > hy:
            continue
        if str(p["position_par_rapport_au_sol"]).isdigit() and int(p["position_par_rapport_au_sol"]) > 0 and l[:, 2].min() > 100:
            ponts.append([round(max(p["largeur_de_chaussee"] or 4, 4) + 3, 1), *(round(float(t), 1) for s in zip(u, v, l[:, 2]) for t in s)])
        # noms de la Base adresse nationale, avec leurs accents ; les autoroutes n'y sont pas
        nom = p.get("nom_voie_ban_gauche") or p.get("nom_voie_ban_droite") or (p.get("cpx_numero") if p["importance"] == "1" else None)
        if nom and p["position_par_rapport_au_sol"] == "0":
            r = rues.setdefault(nom, {"l": 0.0, "i": 9, "t": []})
            r["l"] += float(np.hypot(np.diff(u), np.diff(v)).sum())
            r["i"] = min(r["i"], int(p["importance"]) if str(p["importance"]).isdigit() else 6)
            r["t"].append((float(u.mean()), float(v.mean())))
    # le nom se pose sur le tronçon le plus central de la rue
    noms = []
    for nom, r in rues.items():
        if r["l"] < 120:
            continue
        a = np.array(r["t"])
        m = a[np.hypot(*(a - a.mean(0)).T).argmin()]
        noms.append([nom, round(float(m[0])), round(float(m[1])), r["i"], round(r["l"])])
    noms.sort(key=lambda n: (n[3], -n[4]))
    print("ponts", len(ponts), "rues", len(noms))

    # stations
    air = json.loads((RACINE / "public/data/tendances/dep/69.json").read_text())
    rang = air["annees"]["air"].index(o.annee)
    stations = []
    for code, s in air["air"].items():
        x, y = lieu(s["lon"], s["lat"])
        v = (s.get("no2") or [None] * (rang + 1))[rang]
        if v is not None and gx < x < dx and by < y < hy:
            a = l93.transform(s["lon"], s["lat"])
            stations.append({"quoi": "air", "id": code, "nom": s["nom"].title(), "x": x, "y": y, "mesure": v, "modele": float(prendre(no2, tn, [a[0]], [a[1]], 0)[0]), "annee": o.annee})
    lignes = list(csv.DictReader(io.StringIO(lire(MESURES, o.cache, "mesures.csv").decode("utf-8-sig")), delimiter=";"))
    balises = json.loads(lire(f"{LYON}/wfs/grandlyon?SERVICE=WFS&VERSION=2.0.0&request=GetFeature&typename=acoucite:bruit.stations_observatoire_acoustique&outputFormat=application/json&SRSNAME=EPSG:4326", o.cache, "balises.json"))
    for b in balises["features"]:
        lon, lat = b["geometry"]["coordinates"]
        x, y = lieu(lon, lat)
        m = mediane_nuits(lignes, b["properties"]["id_station"])
        if m and m[0] >= 2020 and gx < x < dx and by < y < hy:
            stations.append({"quoi": "bruit", "id": b["properties"]["id_station"], "nom": re.sub(r"^Lyon |^\d+ | ?_Lyon 7| Lyon 69007", "", b["properties"]["nom_localisation"]).strip(), "x": x, "y": y, "mesure": m[1], "nuits": m[2], "annee": m[0], "modele": round(float(prendre(ln, tb, *([t] for t in l93.transform(lon, lat)), 0)[0]), 1)})
    for s in stations:
        print("  ", s)

    alt = np.rint(au_sol(*grille(PAS_SOL)) * 10).astype("<i2")
    immeubles = coder_batiments(polys)
    blocs = [ecarts(alt), ecarts(champ_no2), ecarts(champ_ln), ecarts(eau), ecarts(sols), ecarts(ombre), immeubles]
    # en-tête : sept longueurs, puis le nombre d'immeubles
    brut_ = struct.pack("<8I", *(len(b) for b in blocs), len(polys)) + b"".join(blocs)
    (RACINE / "public/data/lyon").mkdir(exist_ok=True)
    f = RACINE / "public/data/lyon/ville.bin"
    f.write_bytes(gzip.compress(brut_, 9, mtime=0))
    print("blocs", [len(b) for b in blocs], "fichier", f.stat().st_size)
    sortie = {
        "source": "Atmo Auvergne-Rhône-Alpes, Métropole de Lyon, Acoucité, Géorisques, IGN", "updated": date.today().isoformat(), "annee": o.annee, "annee_bruit": 2022,
        "centre": CENTRE, "emprise": [gx, by, dx, hy], "pas": {"sol": PAS_SOL, "champ": PAS_CHAMP, "masque": PAS_MASQUE}, "immeubles": len(polys), "chiffres": chiffres,
        "stations": stations, "secteurs": secteurs, "quartiers": [[n, *lieu(a, b)] for n, a, b in QUARTIERS], "tunnels": [[n, *lieu(a, b)] for n, a, b in TUNNELS], "ponts": ponts, "rues": noms,
    }
    (RACINE / "public/data/lyon.json").write_text(json.dumps(sortie, ensure_ascii=False, separators=(",", ":")))


if __name__ == "__main__":
    main()
