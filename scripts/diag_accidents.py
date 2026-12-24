"""Diagnostic temporaire : quelles adresses de fiches ARIA répondent."""
import csv
import json
import sys
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import build_seveso as bs

ids = [21329, 11657, 1, 3969, 54441, 4998, 5132, 8781, 24361, 25669, 5009, 14730, 14745, 161, 4999, 6478, 5692, 2914, 23030, 49736, 60243, 51652, 30269, 2257, 14734, 6805, 38858, 67660, 58245]


def code(u):
    try:
        with urllib.request.urlopen(urllib.request.Request(u, headers=bs.UA), timeout=25) as r:
            return r.status, r.geturl()
    except Exception as e:
        return getattr(e, "code", str(e)[:40]), ""


urls = [(n, k, f"https://www.aria.developpement-durable.gouv.fr/{k}/{n}/") for n in ids for k in ("accident", "fiche_detaillee")]
with ThreadPoolExecutor(6) as p:
    for (n, k, u), c in zip(urls, p.map(lambda x: code(x[2]), urls)):
        print("&&", n, k, c)
rows = bs.parse_aria(bs.aria_csv()[0])
print("&&", [r["URL"] for r in rows if r["ARIA Number"] in ("21329", "1", "54441", "2257", "11657")])
