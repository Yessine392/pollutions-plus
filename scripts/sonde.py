import io, sys, time, urllib.request, zipfile
from pathlib import Path
for y in range(2025, 2015, -1):
    for k in range(4):
        try:
            d = urllib.request.urlopen(urllib.request.Request(f"https://files.georisques.fr/irep/{y}.zip", headers={"User-Agent": "data-build"}), timeout=60).read(); break
        except Exception as e:
            print(y, e, flush=True); d = None; time.sleep(4)
    if not d: continue
    z = zipfile.ZipFile(io.BytesIO(d)); o = Path("irep")/str(y); o.mkdir(parents=True, exist_ok=True)
    for n in z.namelist():
        print(y, n, z.getinfo(n).file_size, z.read(n)[:300] if y in (2025, 2018) else "", flush=True)
        if n.lower().endswith(".csv") and "rod" not in n.lower().split("/")[-1][:4]: (o/n.split("/")[-1]).write_bytes(z.read(n))
