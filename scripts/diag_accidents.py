"""Diagnostic temporaire : accidents graves d'ARIA absents de accidents.json."""
import json
import sys
from collections import Counter
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import build_seveso as bs

rows = bs.parse_aria(bs.aria_csv()[0])
deja = {r[0] for r in json.loads((bs.DATA / "accidents.json").read_text())["rows"]}
fr = [r for r in rows if (r.get("Pays") or "").strip().upper() == "FRANCE"]
print("France", len(fr), Counter(r.get("Accident type") for r in fr).most_common(25))
out = []
for r in fr:
    n = int("".join(c for c in r.get("ARIA Number") or "0" if c.isdigit()) or 0)
    e = bs.echelle(r.get("European scale"))
    if n in (21329,) or max(e["H"], e["En"], e["Ec"]) >= 4 or e["H"] >= 3:
        out.append((max(e["H"], e["En"], e["Ec"]), n in deja, n, r))
print("seuils", Counter((g, d) for g, d, _, _ in out))
for g, d, n, r in sorted(out, key=lambda x: (-x[0], x[2])):
    if d:
        continue
    c = " ".join((r.get("Contenu") or "").split())
    print("@@" + json.dumps([n, r.get("Date"), r.get("Department"), r.get("Town"), r.get("Accident type"), r.get("NAF Code"), r.get("European scale"), r.get("Titre"), r.get("Consequences"), c[: 1500 if n == 21329 else 260]], ensure_ascii=False))
