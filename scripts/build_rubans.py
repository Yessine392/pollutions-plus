#!/usr/bin/env python3
"""Rivières en rubans : projette les stations de mesure sur le tracé des grands cours d'eau et
colore chaque tronçon avec les mesures des stations qui l'encadrent.

Entre deux stations, la valeur est interpolée le long du cours d'eau (jamais sur plus de 60 km) ;
au-delà de 15 km de la dernière station, le tronçon est marqué « non mesuré ».
Aucune requête réseau : lit public/data/rivieres.json et public/data/geo/cours_eau.json.
Sortie : public/data/rubans.json"""
import json
import math
import re
import unicodedata
from collections import Counter
from pathlib import Path

DATA = Path(__file__).resolve().parent.parent / "public" / "data"
PARAMS = ["no3", "gly", "ampa"]
REFS = {"no3": 50, "gly": 0.1, "ampa": 0.1}
PAS_KM = 4  # longueur d'un tronçon
PROCHE_KM = 3.5  # distance maximale d'une station au tracé (le tracé au 1:10m est approximatif)
BOUT_KM = 15  # prolongement au-delà de la première et de la dernière station
TROU_KM = 60
ACCENTS = {"isere": "Isère", "ariege": "Ariège", "somme canalisee": "Somme", "somme riviere": "Somme", "gave de pau": "Gave de Pau"}  # pas d'interpolation entre deux stations plus éloignées


def km(a, b):
    k = math.cos(math.radians((a[1] + b[1]) / 2))
    return math.hypot((a[0] - b[0]) * 111.32 * k, (a[1] - b[1]) * 110.57)


def norm(t):
    t = unicodedata.normalize("NFD", t.lower())
    return "".join(c for c in t if unicodedata.category(c) != "Mn")


def nom_riviere(label):
    """« La Seine A Tancarville 1 » -> « seine »"""
    t = norm(label)
    t = re.sub(r"^(le |la |les |l')", "", t)
    m = re.match(r"(.+?) (a|au|aux|en|a l'|sur|dans|pres|amont|aval) ", t + " ")
    return (m.group(1) if m else t).strip()


def project(line, cum, p):
    """Abscisse curviligne (km) et distance (km) du point p au tracé."""
    best = (1e9, 0.0)
    k = math.cos(math.radians(p[1]))
    px, py = p[0] * 111.32 * k, p[1] * 110.57
    for i in range(len(line) - 1):
        ax, ay = line[i][0] * 111.32 * k, line[i][1] * 110.57
        bx, by = line[i + 1][0] * 111.32 * k, line[i + 1][1] * 110.57
        dx, dy = bx - ax, by - ay
        L2 = dx * dx + dy * dy
        t = 0 if L2 == 0 else max(0, min(1, ((px - ax) * dx + (py - ay) * dy) / L2))
        d = math.hypot(px - ax - t * dx, py - ay - t * dy)
        if d < best[0]:
            best = (d, cum[i] + t * (cum[i + 1] - cum[i]))
    return best[1], best[0]


def at(line, cum, s):
    for i in range(len(line) - 1):
        if cum[i + 1] >= s:
            L = cum[i + 1] - cum[i]
            t = 0 if L == 0 else (s - cum[i]) / L
            return [round(line[i][0] + t * (line[i + 1][0] - line[i][0]), 4), round(line[i][1] + t * (line[i + 1][1] - line[i][1]), 4)]
    return [round(line[-1][0], 4), round(line[-1][1], 4)]


def main():
    riv = json.loads((DATA / "rivieres.json").read_text(encoding="utf-8"))
    cours = json.loads((DATA / "geo" / "cours_eau.json").read_text(encoding="utf-8"))["cours"]
    c = riv["columns"]
    stations = [
        {"nom": r[1], "riv": nom_riviere(r[1]), "p": (r[2], r[3]), **{k: (r[c.index(f"{k}_moy")] if r[c.index(f"{k}_n")] else None) for k in PARAMS}, **{f"{k}_max": r[c.index(f"{k}_max")] for k in PARAMS}}
        for r in riv["rows"]
    ]
    troncons = []
    fleuves = []
    for co in cours:
        line = co["ligne"]
        xs = [p[0] for p in line]
        ys = [p[1] for p in line]
        cum = [0.0]
        for i in range(1, len(line)):
            cum.append(cum[-1] + km(line[i - 1], line[i]))
        proches = []
        for st in stations:
            if not (min(xs) - 0.1 < st["p"][0] < max(xs) + 0.1 and min(ys) - 0.1 < st["p"][1] < max(ys) + 0.1):
                continue
            s, d = project(line, cum, st["p"])
            if d <= PROCHE_KM:
                proches.append((s, st))
        if not proches:
            continue
        # le nom du cours d'eau est celui que portent ses stations (le tracé peut porter le nom d'un affluent)
        compte = Counter(st["riv"] for _, st in proches)
        principal, n_principal = compte.most_common(1)[0]
        noms = {n for n, k in compte.items() if k >= 3 and k >= 0.2 * n_principal}
        if n_principal < 3:
            continue
        sur = sorted(((s, st) for s, st in proches if st["riv"] in noms), key=lambda x: x[0])
        # nom affiché : celui du tracé s'il correspond (il porte les accents), sinon celui des stations
        grands = [n for n, k in compte.most_common() if n in noms and k >= 0.6 * n_principal][:2]
        nom = " et ".join(dict.fromkeys(co["nom"] if norm(co["nom"]) == n else ACCENTS.get(n, n.title()) for n in grands))
        bilan = {}
        for k in PARAMS:
            pts = [(s, st[k], st[f"{k}_max"]) for s, st in sur if st[k] is not None]
            bilan[k] = {
                "n": len(pts),
                "moy": round(sum(v for _, v, _ in pts) / len(pts), 4) if pts else None,
                "over": sum(1 for _, _, mx in pts if (mx or 0) > REFS[k]),
            }
        n_seg = max(1, round(cum[-1] / PAS_KM))
        for j in range(n_seg):
            s0, s1 = cum[-1] * j / n_seg, cum[-1] * (j + 1) / n_seg
            mid = (s0 + s1) / 2
            vals = []
            for k in PARAMS:
                pts = [(s, st[k]) for s, st in sur if st[k] is not None]
                before = [x for x in pts if x[0] <= mid]
                after = [x for x in pts if x[0] > mid]
                v = None
                if before and after:
                    (sa, va), (sb, vb) = before[-1], after[0]
                    if sb - sa <= TROU_KM:
                        v = va + (vb - va) * (mid - sa) / (sb - sa) if sb > sa else va
                    elif mid - sa <= BOUT_KM:
                        v = va
                    elif sb - mid <= BOUT_KM:
                        v = vb
                elif before and mid - before[-1][0] <= BOUT_KM:
                    v = before[-1][1]
                elif after and after[0][0] - mid <= BOUT_KM:
                    v = after[0][1]
                vals.append(None if v is None else round(v / REFS[k], 3))
            if all(v is None for v in vals) and (mid < sur[0][0] - 40 or mid > sur[-1][0] + 40):
                continue  # loin de toute station (souvent hors de France) : on ne dessine pas
            pts_seg = [at(line, cum, s0)] + [[round(line[i][0], 4), round(line[i][1], 4)] for i in range(len(line)) if s0 < cum[i] < s1] + [at(line, cum, s1)]
            troncons.append([len(fleuves), pts_seg, *vals])
        fleuves.append({"nom": nom, "sens": co["sens"], "km": round(sur[-1][0] - sur[0][0]), "stations": len(sur), **bilan})
        print(f"{co['nom']:14s} -> {nom:16s} {len(sur):3d} stations  {dict(compte.most_common(3))}")
    out = {
        "source": "Stations Hub'Eau projetées sur le tracé Natural Earth 1:10m ; valeurs interpolées entre stations",
        "refs": REFS,
        "fleuves": fleuves,
        "colonnes": ["fleuve", "ligne", "no3", "gly", "ampa"],
        "troncons": troncons,
    }
    dest = DATA / "rubans.json"
    dest.write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(len(fleuves), "cours d'eau,", len(troncons), "tronçons ->", dest, dest.stat().st_size // 1024, "Ko")


if __name__ == "__main__":
    main()
