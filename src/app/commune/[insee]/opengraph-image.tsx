import { ImageResponse } from "next/og";
import { WATER, type WaterKey, fmt } from "@/lib/pollutants";
import { communeSummary } from "@/lib/server-data";

export const alt = "Bilan des pollutions de la commune : eau du robinet, industrie, sols";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

// Image de partage d'une commune : son nom et trois chiffres tirés des mêmes données que la fiche.
export default async function Image({ params }: { params: Promise<{ insee: string }> }) {
  const { insee } = await params;
  const s = await communeSummary(insee);
  const tiles: { v: string; l: string; alert: boolean }[] = [];
  if (s) {
    for (const k of ["pfas", "no3", "pest"] as WaterKey[]) {
      const e = s.eau[k];
      if (!e?.n) continue;
      const over = e.max > WATER[k].limit;
      tiles.push({
        v: e.max > 0 ? `${fmt(e.max, k === "no3" ? 0 : 3)} ${WATER[k].unit}` : "non détecté",
        l: `${WATER[k].short} au robinet, pire analyse sur 12 mois${over ? " : au-dessus de la limite" : ""}`,
        alert: over,
      });
    }
    tiles.splice(2);
    tiles.push({ v: String(s.industrie.length), l: "sites industriels déclarant des rejets à moins de 10 km", alert: false });
    if (tiles.length < 3) tiles.push({ v: String(s.sols.length), l: "sols pollués recensés à moins de 3 km", alert: false });
  }
  const alerte = tiles.some((t) => t.alert);
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: 72,
          color: "white",
          background: `radial-gradient(circle at 80% 25%, ${alerte ? "rgba(244,63,94,0.55)" : "rgba(56,189,248,0.4)"}, transparent 42%), radial-gradient(circle at 60% 90%, rgba(45,212,191,0.4), transparent 45%), #0b0f17`,
        }}
      >
        <div style={{ display: "flex", flexDirection: "column" }}>
          <div style={{ display: "flex", fontSize: 36, fontWeight: 700, opacity: 0.85 }}>
            Pollutions<span style={{ color: "#5eead4" }}>+</span>
          </div>
          <div style={{ fontSize: s && s.nom.length > 22 ? 68 : 92, fontWeight: 700, letterSpacing: -2, marginTop: 20, maxWidth: 1050 }}>
            {s ? s.nom : "Commune"}
          </div>
          <div style={{ fontSize: 34, opacity: 0.75, marginTop: 8 }}>Eau du robinet, industrie, sols : les données publiques, sans filtre.</div>
        </div>
        <div style={{ display: "flex", gap: 24 }}>
          {tiles.map((t) => (
            <div
              key={t.l}
              style={{
                display: "flex",
                flexDirection: "column",
                padding: "24px 28px",
                borderRadius: 28,
                background: t.alert ? "rgba(244,63,94,0.18)" : "rgba(255,255,255,0.08)",
                border: `1px solid ${t.alert ? "rgba(253,164,175,0.5)" : "rgba(255,255,255,0.15)"}`,
                width: 336,
              }}
            >
              <div style={{ fontSize: 50, fontWeight: 700, color: t.alert ? "#fda4af" : "white" }}>{t.v}</div>
              <div style={{ fontSize: 22, opacity: 0.75 }}>{t.l}</div>
            </div>
          ))}
        </div>
      </div>
    ),
    size,
  );
}
