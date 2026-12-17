#!/usr/bin/env python3
"""Construit public/data/stations.json : stations de mesure de la qualité de l'air
(code, nom, commune, typologie, lon, lat) à partir du « Dataset D » du LCSQA (XML INSPIRE).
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
        ])

    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps({
        "source": "LCSQA, Dataset D (métadonnées des stations), Licence Ouverte 2.0",
        "columns": ["code", "nom", "commune", "zone", "lon", "lat"],
        "rows": stations,
    }, ensure_ascii=False, separators=(",", ":")))
    print(f"OK : {len(stations)} stations actives -> {OUT}")


if __name__ == "__main__":
    main()
