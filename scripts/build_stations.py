#!/usr/bin/env python3
"""Construit public/data/stations.json : stations de mesure de la qualité de l'air
(code, nom, commune, typologie, lon, lat, influence) à partir du « Dataset D » du LCSQA (XML INSPIRE).
Bibliothèque standard uniquement."""
import json
import re
import urllib.request
from pathlib import Path

DATASET = "https://www.data.gouv.fr/api/1/datasets/5b98b648634f415309d52a50/"
OUT = Path(__file__).resolve().parent.parent / "public" / "data" / "stations.json"
UA = {"User-Agent": "pollutions-plus-data-build"}


def get(url):
    with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=300) as r:
        return r.read()


def main():
    meta = json.loads(get(DATASET))
    xml_res = [
        r for r in meta["resources"]
        if r.get("format", "").lower() == "xml" and "Dataset D" in r.get("title", "")
    ]
    xml_res.sort(key=lambda r: r.get("last_modified", ""), reverse=True)
    url = xml_res[0]["url"]
    print("Dataset D :", url)
    text = get(url).decode("utf-8", "replace")

    # Influence de la station (fond, trafic, industrielle) : portée par les points de prélèvement
    # (AQD_SamplingPoint, aqd:stationClassification) qui renvoient à leur station par ef:broader.
    # L'indice Pollutions+ ne retient que les stations de fond pour l'exposition d'une commune.
    gml_code = {}
    for block in re.findall(r"<aqd:AQD_Station\b.*?</aqd:AQD_Station>", text, re.S):
        gid = re.search(r'gml:id="([^"]+)"', block)
        code = re.search(r"<aqd:natlStationCode>([^<]+)<", block)
        if gid and code:
            gml_code[gid.group(1)] = code.group(1).strip()
    influence = {}
    for block in re.findall(r"<aqd:AQD_SamplingPoint\b.*?</aqd:AQD_SamplingPoint>", text, re.S):
        cl = re.search(r"stationclassification/([a-z]+)", block)
        br = re.search(r'<ef:broader[^>]*xlink:href="([^"]+)"', block)
        if not (cl and br):
            continue
        ref = re.split(r"[/#]", br.group(1))[-1]
        code = gml_code.get(ref)
        if not code:
            m = re.search(r"FR\d{5}", ref)
            code = m.group(0) if m else None
        if code:
            influence.setdefault(code, set()).add(cl.group(1))

    def infl(code):
        s = influence.get(code, set())
        # une station qui porte au moins un point « trafic » ou « industriel » n'est pas une station de fond
        for k in ("traffic", "industrial", "background"):
            if k in s:
                return k
        return ""

    stations = []
    for block in re.findall(r"<aqd:AQD_Station\b.*?</aqd:AQD_Station>", text, re.S):
        code = re.search(r"<aqd:natlStationCode>([^<]+)<", block)
        name = re.search(r"<ef:name>([^<]+)<", block)
        pos = re.search(r"<gml:pos[^>]*>\s*([-\d.]+)\s+([-\d.]+)\s*<", block)
        end = re.search(r"<ef:operationalActivityPeriod>.*?<gml:endPosition([^>]*)>([^<]*)<", block, re.S)
        if not (code and pos):
            continue
        # station fermée : endPosition renseignée
        if end and end.group(2).strip():
            continue
        commune = re.search(r"<aqd:municipality>([^<]+)<", block)
        area = re.search(r"areaclassification/([a-z-]+)", block)
        stations.append([
            code.group(1).strip(),
            (name.group(1).strip() if name else code.group(1)),
            (commune.group(1).strip().title() if commune else ""),
            (area.group(1) if area else ""),
            round(float(pos.group(2)), 5),
            round(float(pos.group(1)), 5),
            infl(code.group(1).strip()),
        ])

    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps({
        "source": "LCSQA, Dataset D (métadonnées des stations), Licence Ouverte 2.0",
        "columns": ["code", "nom", "commune", "zone", "lon", "lat", "influence"],
        "rows": stations,
    }, ensure_ascii=False, separators=(",", ":")))
    n_inf = sum(1 for r in stations if r[6])
    print(f"OK : {len(stations)} stations actives ({n_inf} avec leur influence) -> {OUT}")


if __name__ == "__main__":
    main()
