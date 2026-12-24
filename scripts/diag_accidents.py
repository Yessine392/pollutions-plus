"""Diagnostic temporaire : résumés complets d'ARIA et effet de la règle."""
import json
import sys
from collections import Counter
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import build_seveso as bs

VUS = {1, 3969, 21329, 54441, 11657, 4998, 5132, 8781, 24361, 25669, 5009, 14730, 14745, 161, 4999, 6478, 5692, 2914, 23030, 49736, 60243, 51652, 30269, 2257, 14734, 6805, 38858, 48009, 28543, 11654, 29552, 4960, 14732, 1388, 24303, 6116, 3137}
rows = bs.parse_aria(bs.aria_csv()[0])
naf = bs.naf_divisions()
deja = {r[0] for r in json.loads((bs.DATA / "accidents.json").read_text())["rows"]}
c = Counter()
for r in rows:
    n = int("".join(x for x in r.get("ARIA Number") or "0" if x.isdigit()) or 0)
    if n in VUS:
        print("##" + json.dumps([n, n in deja, r["Date"], r["Town"], r["NAF Code"], naf.get(bs.norm(r["NAF Code"])), r["European scale"], r["Event type"], r["Titre"], " ".join((r["Contenu"] or "").split())], ensure_ascii=False))
    e = bs.echelle(r.get("European scale"))
    if (r["Pays"] or "").upper() == "FRANCE" and "IC" in (r["Accident type"] or "").split(",") and n not in deja and max(e["H"], e["En"], e["Ec"]) >= 4:
        c[naf.get(bs.norm(r["NAF Code"])) or "?" + (r["NAF Code"] or "")] += 1
print("%%", c.most_common())
