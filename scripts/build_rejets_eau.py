#!/usr/bin/env python3
"""Rejets d'usines versés directement dans l'eau → public/data/rejets_eau.json (carte « Vannes » de la vue Industrie).

Part de fichiers déjà construits, sans réseau : industrie.json (registre IREP) et geo/reseau.json (HydroRIVERS).
On suit la demande chimique en oxygène (DCO) : c'est le rejet dans l'eau que le plus de grandes usines chiffrent.
Chaque site est rattaché à son cours d'eau, puis ses tonnes descendent jusqu'à la mer en s'ajoutant aux autres.
L'épuration naturelle en route n'est pas retirée : c'est un cumul des rejets, pas une mesure de la rivière."""
import json
import math
from pathlib import Path

from build_industrie import est_station

DATA = Path(__file__).resolve().parent.parent / "public" / "data"
SEUIL = 150_000  # kg par an : en dessous, le registre ne publie pas de quantité
AN = 31_557_600  # secondes
PETIT = 5  # m³/s : en dessous, le débit modélisé est trop incertain pour dire ce qu'ajoute une usine
PAPIER_AUSSI = {"0005200420"}  # papeterie de Biganos, classée « centrale thermique » par son activité principale

# eaux usées urbaines : des exploitants de stations d'épuration classés sous une autre activité dans le registre
URBAINS = {"0005800489", "0007004766", "0006512301", "0006503481"}
# Milieu lu dans le registre (route etablissement/{id}/milieu) : nom, puis débit (m³/s) sous lequel un tronçon
# voisin n'est pas le bon : un affluent ou un canal passe souvent plus près de l'usine que la rivière qui reçoit.
RIVIERE = {
    "0006000385": ("la Vienne", 40), "0005202000": ("le Retjons, puis la Midouze", 0), "0006802548": ("la Garonne", 30),
    "0006400874": ("le Rhône", 1000), "0006700538": ("le Grand Canal d'Alsace", 500), "0007002546": ("la Lys", 15), "0006104447": ("l'Isère", 50),
    "0006202274": ("la Moselle", 10), "0005800349": ("la Seine", 400), "0005503596": ("le Frémeur, puis la Rance", 0),
    "0006105221": ("le Rhône", 900), "0006300890": ("la Sarthe", 10), "0005801044": ("la Seine", 400), "0005800412": ("la Seine", 400),
    "0005800540": ("la Seine", 400), "0009069913": ("le Rhône", 400), "0006102585": ("le Rhône", 900), "0005200081": ("la Dordogne", 100),
    "0005100521": ("l'Oise", 5), "0051900162": ("le ruisseau d'Égletons", 0), "0005101887": ("la Somme", 10), "0007201384": ("la Dive du Nord", 0),
    "0006202307": ("la Vologne", 0), "0005501218": ("la Laïta", 5), "0006700668": ("le Rhin", 900), "0006802185": ("le Salat", 5),
    "0005800587": ("l'Iton", 0), "0005902723": ("le Doubs", 20), "0005100757": ("l'Aisne", 20), "0005902685": ("la Saône", 150),
    "0005702721": ("la Seine", 30), "0005100918": ("le Thérain", 0), "0005105788": ("l'Aisne", 30), "0007201539": ("le Gâteau, puis le Thouet", 0),
    "0006105223": ("le Rhône", 900), "0007000489": ("l'Aa", 5), "0006103723": ("le Rhône", 900),
}
# rejets en mer, dans un port ou un étang : nom, puis bout du tuyau (longitude, latitude)
MER = {
    "0007000956": ("le port de Dunkerque", (2.27, 51.056)), "0006401052": ("le golfe de Fos", (4.885, 43.405)),
    "0005800297": ("le canal du Havre", (0.205, 49.468)), "0006400955": ("le golfe de Fos", (4.985, 43.362)),
    "0005200420": ("l'océan Atlantique", (-1.262, 44.53)), "0005201691": ("l'océan Atlantique", (-1.31, 44.205)),
    "0005202016": ("l'océan Atlantique", (-1.345, 43.955)), "0006410871": ("l'étang de Berre", (5.155, 43.468)),
}


def dco(top):
    return sum(q for milieu, polluant, q in top if milieu == "eau" and "(DCO)" in polluant)


def usines(industrie):
    c = industrie["columns"].index
    out = []
    for r in industrie["rows"]:
        q = dco(r[c("top")])
        lon, lat = r[c("lon")], r[c("lat")]
        metropole = lon is not None and -6 < lon < 10 and lat > 41
        if q < SEUIL or not metropole or r[c("id")] in URBAINS or est_station(r[c("nom")], r[c("activite")]):
            continue
        out.append({"id": r[c("id")], "nom": r[c("nom")], "commune": r[c("commune")], "activite": r[c("activite")], "lon": lon, "lat": lat, "t": round(q / 1000)})
    return sorted(out, key=lambda o: -o["t"])


def troncons(reseau):
    out = {}
    for i, aval, _, debit, trace in reseau["troncons"]:
        x = y = 0
        pts = []
        for k in range(0, len(trace), 2):
            x, y = x + trace[k], y + trace[k + 1]
            pts.append((x / 1e4, y / 1e4))
        out[i] = (aval, debit, pts)
    return out


def km(a, b):
    return math.hypot((a[0] - b[0]) * 111.32 * math.cos(math.radians((a[1] + b[1]) / 2)), (a[1] - b[1]) * 110.57)


def rattacher(site, seg):
    """Tronçon et point les plus proches, parmi ceux qui ont assez d'eau : (id, rang du point, km)."""
    mini = RIVIERE.get(site["id"], ("", 0))[1]
    ici = (site["lon"], site["lat"])
    return min(((i, k, km(ici, p)) for i, (_, debit, pts) in seg.items() if debit >= mini and abs(pts[0][1] - ici[1]) < 0.6 for k, p in enumerate(pts)), key=lambda c: c[2])


def descente(i, seg):
    vus = []
    while i in seg and i not in vus:
        vus.append(i)
        i = seg[i][0]
    return vus


def adoucir(pts, portee, pas=1.5):
    """Tracé rééchantillonné et lissé (km) : de loin, les méandres d'un gros tuyau se toucheraient. Les bouts restent en place."""
    s = [0.0]
    for a, b in zip(pts, pts[1:]):
        s.append(s[-1] + km(a, b))
    if s[-1] < portee / 2:
        return pts, s
    n = max(3, int(s[-1] / pas))
    u, k = [], 0
    for j in range(n + 1):
        d = s[-1] * j / n
        while k < len(s) - 2 and s[k + 1] < d:
            k += 1
        t = (d - s[k]) / ((s[k + 1] - s[k]) or 1)
        u.append([pts[k][a] + (pts[k + 1][a] - pts[k][a]) * t for a in (0, 1)])
    pas = s[-1] / n
    w = int(3 * portee / pas)
    poids = [math.exp(-0.5 * (j * pas / portee) ** 2) for j in range(w + 1)]
    out = []
    for j in range(n + 1):
        m = min(j, n - j, w)  # la fenêtre se referme aux bouts
        tot = [0.0, 0.0, 0.0]
        for d in range(-m, m + 1):
            p = poids[abs(d)]
            tot = [tot[0] + p * u[j + d][0], tot[1] + p * u[j + d][1], tot[2] + p]
        out.append((tot[0] / tot[2], tot[1] / tot[2]))
    return out, [s[-1] * j / n for j in range(n + 1)]


def construire(industrie, reseau):
    seg = troncons(reseau)
    sites = usines(industrie)
    charge, pose = {}, {}
    for o in sites:
        if o["id"] in MER:
            continue
        i, k, d = rattacher(o, seg)
        pose[o["id"]] = (i, k, d)
        for j in descente(i, seg):
            charge[j] = charge.get(j, 0) + o["t"]
    mgl = {i: t * 1e9 / (seg[i][1] * AN * 1000) if seg[i][1] else 0 for i, t in charge.items()}

    # un tuyau par usine, de la vanne jusqu'à la mer ou jusqu'au tuyau déjà posé ; les plus longs d'abord
    tuyaux, faits, loin = [], set(), {}
    longueur = {o["id"]: sum(km(a, b) for j in descente(pose[o["id"]][0], seg) for a, b in zip(seg[j][2], seg[j][2][1:])) for o in sites if o["id"] in pose}
    for o in sorted((o for o in sites if o["id"] in pose), key=lambda o: -longueur[o["id"]]):
        i, k, _ = pose[o["id"]]
        pts, de = [(o["lon"], o["lat"])], []
        bout = None
        for rang, j in enumerate(descente(i, seg)):
            trace = seg[j][2][k:] if rang == 0 else seg[j][2]
            if j in faits:
                # l'affluent touche le tuyau principal là où celui-ci est dessiné, pas là où passe la rivière
                bout = min(loin[j], key=lambda p: km(p, trace[0]))
                pts.append(trace[0])
                de.append((len(pts) - 1, None))
                break
            faits.add(j)
            pts += trace
            de.append((len(pts) - 1, j))
        doux, s = adoucir(pts[:-1] + [bout] if bout else pts, 5.0)
        cumul = [0.0]
        for a, b in zip(pts, pts[1:]):
            cumul.append(cumul[-1] + km(a, b))
        f = s[-1] / cumul[-1] if cumul[-1] else 1
        debut, avant = 0, None
        for fin, j in de:
            j0 = j if j is not None else avant
            if j0 is None:  # le site débouche directement sur un tuyau déjà posé
                j0 = i
            a, b = cumul[debut] * f, cumul[fin] * f
            part = [p for p, d in zip(doux, s) if a - 1e-9 <= d <= b + 1e-9]
            avantp = [p for p, d in zip(doux, s) if d < a]
            part = ([avantp[-1]] if avantp else []) + part
            loin.setdefault(j0, []).extend(part or [pts[debut]])
            nous = {"t": round(charge[j0]) if j is not None else o["t"], "mgl": round(mgl[j0], 3)}
            # de près, juste assez de lissage pour effacer les marches de la grille du réseau (500 m)
            for niveau, trace in ((0, part), (1, adoucir(pts[debut : fin + 1], 0.5, 0.35)[0])):
                if len(trace) > 1:
                    tuyaux.append([niveau, nous["t"], nous["mgl"], [round(v, 4) for p in trace for v in p]])
            debut, avant = fin, j0
    for o in sites:
        if o["id"] in MER:
            nom, bout = MER[o["id"]]
            for niveau in (0, 1):
                tuyaux.append([niveau, o["t"], None, [o["lon"], o["lat"], *bout]])
            o |= {"riviere": nom, "mer": 1, "cumul": o["t"], "mgl": None}
        else:
            i = pose[o["id"]][0]
            o |= {"riviere": RIVIERE.get(o["id"], ("", 0))[0], "mer": 0, "cumul": round(charge[i]), "mgl": round(o["t"] * 1e9 / (seg[i][1] * AN * 1000), 3) if seg[i][1] >= PETIT else None}
    papier = [o for o in sites if o["id"] in PAPIER_AUSSI or "papier" in o["activite"].lower() or "pâte" in o["activite"].lower()]
    colonnes = ["id", "nom", "commune", "activite", "lon", "lat", "t", "riviere", "mer", "cumul", "mgl"]
    return {
        "source": f"{industrie['source']} ; tracé et débit moyen : {reseau['source']}",
        "annee": industrie["annee"],
        "seuil_t": SEUIL // 1000,
        "total_t": sum(o["t"] for o in sites),
        "papier": [len(papier), sum(o["t"] for o in papier)],
        "columns": colonnes,
        "rows": [[o[c] for c in colonnes] for o in sites],
        "tuyaux": tuyaux,
        "updated": industrie["updated"],
    }, pose


def main():
    lire = lambda f: json.loads((DATA / f).read_text())
    d, pose = construire(lire("industrie.json"), lire("geo/reseau.json"))
    (DATA / "rejets_eau.json").write_text(json.dumps(d, ensure_ascii=False, separators=(",", ":")))
    print(f"{len(d['rows'])} usines, {d['total_t']} t, papier {d['papier']}, {len(d['tuyaux'])} morceaux de tuyau")
    for r in d["rows"]:
        if r[0] in pose:
            print(f"  {r[2]} : {r[6]} t, {r[7] or 'cours d’eau non nommé'} à {pose[r[0]][2]:.1f} km, {r[10]} mg/L, cumul {r[9]} t")


if __name__ == "__main__":
    main()
