#!/usr/bin/env python3
"""Construit public/data/sols.json : sites et sols pollués (ou potentiellement pollués)
appelant une action des pouvoirs publics (ex-BASOL), via le service WFS de Géorisques
(couche ms:SSP_INSTR_GE_POINT). Bibliothèque standard uniquement."""
import json
import re
import time
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
from pathlib import Path

WFS = "https://www.georisques.gouv.fr/services"
OUT = Path(__file__).resolve().parent.parent / "public" / "data" / "sols.json"
UA = {"User-Agent": "pollutions-plus-data-build"}
MS = "{http://mapserver.gis.umn.edu/mapserver}"
PAGE = 500  # plafond du serveur WFS

# Polluants repérés dans les descriptions (libellé court, motif)
POLLUANTS = [
    ("Hydrocarbures", r"hydrocarbure|HCT|HAP\b"),
    ("Solvants chlorés", r"solvants? chlor|COHV|trichlor|tétrachlor|tetrachlor|PCE\b|TCE\b"),
    ("Métaux", r"métaux|plomb|arsenic|mercure|cadmium|chrome|nickel|zinc|cuivre"),
    ("BTEX / benzène", r"BTEX|benz[eè]ne"),
    ("PCB", r"PCB|pyral[eè]ne"),
    ("PFAS", r"PFAS|PFOS|PFOA|perfluor"),
    ("Cyanures", r"cyanure"),
    ("Pesticides", r"pesticide|phytosanitaire"),
]


def get(params, tries=4):
    url = WFS + "?" + urllib.parse.urlencode(params)
    for k in range(tries):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=180) as r:
                return r.read()
        except Exception as exc:  # noqa: BLE001
            if k == tries - 1:
                raise
            print("nouvel essai :", exc)
            time.sleep(5 * (k + 1))


def text(el, tag):
    t = el.find(MS + tag)
    return (t.text or "").strip() if t is not None and t.text else ""


def fusionner(rows):
    """Le WFS renvoie un même site une fois par commune concernée, et la pagination sans tri
    renvoie parfois deux fois la même ligne : on garde un point par site (code et position),
    avec la liste de ses communes."""
    out, index = [], {}
    for r in rows:
        key = (r[0], r[4], r[5])
        if key not in index:
            index[key] = len(out)
            out.append(list(r))
            continue
        kept = out[index[key]]
        communes = kept[2].split(", ") if kept[2] else []
        if r[2] and r[2] not in communes:
            kept[2] = ", ".join(communes + [r[2]])
    return out


def main():
    rows = []
    start = 0
    while True:
        raw = get({
            "service": "WFS", "version": "2.0.0", "request": "GetFeature",
            "typeNames": "ms:SSP_INSTR_GE_POINT", "count": PAGE, "startIndex": start,
            "sortBy": "id",  # sans tri, l'ordre change d'une page à l'autre (doublons et oublis)
        })
        # certaines descriptions contiennent des caractères de contrôle interdits en XML
        clean = re.sub(r"[\x00-\x08\x0b\x0c\x0e-\x1f]", " ", raw.decode("utf-8", "replace"))
        try:
            root = ET.fromstring(clean.encode("utf-8"))
            if not root.tag.endswith("FeatureCollection"):
                raise SystemExit(f"réponse WFS inattendue : {' '.join(root.itertext()).strip()[:200]}")
        except ET.ParseError as exc:
            print(f"startIndex={start} : XML illisible ({exc}), page ignorée")
            start += PAGE
            if start > 50000:
                break
            continue
        feats = [m[0] for m in root.iter("{http://www.opengis.net/wfs/2.0}member") if len(m)]
        for f in feats:
            try:
                lon = float(text(f, "x_wgs84"))
                lat = float(text(f, "y_wgs84"))
            except ValueError:
                continue
            desc = text(f, "description")
            pols = [name for name, pat in POLLUANTS if re.search(pat, desc, re.I)]
            # premier extrait lisible de la description
            snippet = re.sub(r"\s+", " ", desc)[:160]
            if len(desc) > 160:
                snippet = snippet.rsplit(" ", 1)[0] + "…"
            rows.append([
                text(f, "code_metier"),
                text(f, "nom_etablissement").strip()[:80],
                text(f, "nom_commune").title(),
                text(f, "statut_instruction"),
                round(lon, 5),
                round(lat, 5),
                pols,
                snippet,
            ])
        print(f"startIndex={start} : {len(feats)} sites")
        # la fin est une page vide : le serveur renvoie parfois une page incomplète au milieu de la couche
        if not feats:
            break
        start += PAGE
    avant = len(rows)
    rows = fusionner(rows)
    print(f"{avant - len(rows)} doublons fusionnés (même site, plusieurs communes ou page répétée)")
    statuts = {}
    for r in rows:
        statuts[r[3]] = statuts.get(r[3], 0) + 1
    print("statuts :", statuts)
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps({
        "source": "Géorisques, information de l'administration concernant une pollution suspectée ou avérée (ex-BASOL)",
        "columns": ["code", "nom", "commune", "statut", "lon", "lat", "polluants", "extrait"],
        "rows": rows,
    }, ensure_ascii=False, separators=(",", ":")))
    print(f"OK : {len(rows)} sites -> {OUT} ({OUT.stat().st_size // 1024} Ko)")


if __name__ == "__main__":
    main()
