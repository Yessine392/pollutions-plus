import { ImageResponse } from "next/og";
import { readFile } from "node:fs/promises";
import { join } from "node:path";

export const alt = "Pollutions+ : l'air, l'eau du robinet et les rejets industriels en France, sans filtre";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

async function stats() {
  try {
    const dir = join(process.cwd(), "public", "data");
    const eau = JSON.parse(await readFile(join(dir, "eau.json"), "utf8"));
    const ind = JSON.parse(await readFile(join(dir, "industrie.json"), "utf8"));
    const c: string[] = eau.columns;
    const iMax = c.indexOf("pfas_max");
    const iN = c.indexOf("pfas_n");
    let over = 0;
    for (const r of eau.rows) if (r[iN] && r[iMax] > 0.1) over++;
    return { pfas: over, communes: eau.rows.length as number, sites: ind.rows.length as number };
  } catch {
    return null;
  }
}

export default async function Image() {
  const s = await stats();
  const nb = (n: number) => n.toLocaleString("fr-FR").replace(/\u202f/g, " ");
  const tiles = s
    ? [
        [nb(s.communes), "communes : eau du robinet analysée"],
        [nb(s.pfas), "communes au-dessus de la limite PFAS"],
        [nb(s.sites), "sites industriels et leurs rejets"],
      ]
    : [];
  return new ImageResponse(
    (
      <div
        style={{
          position: "relative",
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: 72,
          color: "white",
          background:
            "radial-gradient(circle at 78% 30%, rgba(244,63,94,0.55), transparent 40%), radial-gradient(circle at 60% 85%, rgba(45,212,191,0.45), transparent 45%), radial-gradient(circle at 92% 80%, rgba(249,115,22,0.5), transparent 35%), #0b0f17",
        }}
      >
        <div style={{ position: "absolute", left: 64, bottom: 18, display: "flex", fontSize: 17, opacity: 0.6 }}>{"Sources : Hub'Eau (ARS), Géorisques"}</div>
        <div style={{ display: "flex", flexDirection: "column" }}>
          <div style={{ display: "flex", fontSize: 96, fontWeight: 700, letterSpacing: -3 }}>
            Pollutions<span style={{ color: "#5eead4" }}>+</span>
          </div>
          <div style={{ fontSize: 40, opacity: 0.8, marginTop: 12, maxWidth: 900 }}>
            Ce que vous respirez. Ce que vous buvez. Les données publiques, sans filtre.
          </div>
        </div>
        <div style={{ display: "flex", gap: 24 }}>
          {tiles.map(([v, l]) => (
            <div
              key={l}
              style={{
                display: "flex",
                flexDirection: "column",
                padding: "24px 28px",
                borderRadius: 28,
                background: "rgba(255,255,255,0.08)",
                border: "1px solid rgba(255,255,255,0.15)",
                width: 330,
              }}
            >
              <div style={{ fontSize: 56, fontWeight: 700 }}>{v}</div>
              <div style={{ fontSize: 24, opacity: 0.7 }}>{l}</div>
            </div>
          ))}
        </div>
      </div>
    ),
    size,
  );
}
