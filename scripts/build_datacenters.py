#!/usr/bin/env python3
"""Construit public/data/datacenters.json : centres de données en France (métropole et DROM)
recensés dans OpenStreetMap (telecom=data_center ou building=data_center), via l'API Overpass.
Données © contributeurs OpenStreetMap, licence ODbL. Bibliothèque standard uniquement."""
import json
import time
import urllib.parse
import urllib.request
from pathlib import Path

OUT = Path(__file__).resolve().parent.parent / "public" / "data" / "datacenters.json"
UA = {"User-Agent": "pollutions-plus-data-build"}
ENDPOINTS = ["https://overpass-api.de/api/interpreter", "https://overpass.kumi.systems/api/interpreter"]
QUERY = """
[out:json][timeout:300];
area["ISO3166-1"="FR"][admin_level=2]->.fr;
(
  nwr["telecom"="data_center"](area.fr);
  nwr["building"="data_center"](area.fr);
  nwr["industrial"="data_center"](area.fr);
);
out center tags;
"""


def fetch():
    body = urllib.parse.urlencode({"data": QUERY}).encode()
    for url in ENDPOINTS:
        for k in range(3):
            try:
                req = urllib.request.Request(url, data=body, headers=UA)
                with urllib.request.urlopen(req, timeout=400) as r:
                    return json.loads(r.read())
            except Exception as exc:  # noqa: BLE001
                print("échec", url, exc)
                time.sleep(20 * (k + 1))
    raise SystemExit("Overpass indisponible")


def main():
    data = fetch()
    rows = []
    seen = set()
    for el in data.get("elements", []):
        if el["type"] == "node":
            lon, lat = el.get("lon"), el.get("lat")
        else:
            c = el.get("center") or {}
            lon, lat = c.get("lon"), c.get("lat")
        if lon is None or lat is None:
            continue
        t = el.get("tags", {})
        key = (round(lon, 3), round(lat, 3))  # un bâtiment et son nœud décrivent souvent le même site
        if key in seen:
            continue
        seen.add(key)
        rows.append([
            (t.get("name") or t.get("operator") or "").strip()[:80],
            (t.get("operator") or "").strip()[:60],
            round(lon, 5),
            round(lat, 5),
            f"{el['type'][0]}{el['id']}",
        ])
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps({
        "source": "OpenStreetMap (telecom=data_center), © contributeurs OpenStreetMap, ODbL",
        "columns": ["nom", "operateur", "lon", "lat", "osm"],
        "rows": rows,
    }, ensure_ascii=False, separators=(",", ":")))
    print(f"OK : {len(rows)} centres de données -> {OUT}")


if __name__ == "__main__":
    main()
