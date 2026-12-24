import { ImageResponse } from "next/og";
import { OgFrance } from "@/components/diffusion/OgFrance";
import { departementsPaths } from "@/lib/og-map";
import { territoire } from "@/lib/server-data";

export const alt = "Bilan des pollutions du territoire : eau du robinet, industrie, sols pollués";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

// Image de partage d'un département ou d'une région : le territoire allumé sur la carte de France et ses chiffres clés.
export default async function Image({ params }: { params: Promise<{ type: string; code: string }> }) {
  const { type, code } = await params;
  const [s, paths] = await Promise.all([territoire(type, code), departementsPaths()]);
  const t = s?.t;
  const highlight = type === "dep" ? [code] : (s?.deps ?? []).map((d) => d.code);
  const pfasOver = t?.eau.pfas[1] ?? 0;
  const color = pfasOver > 0 ? "#f43f5e" : "#38bdf8";
  const nb = (n: number) => n.toLocaleString("fr-FR").replace(/\u202f/g, " ");
  const tiles: { v: string; l: string; alert?: boolean }[] = t
    ? [
        { v: nb(pfasOver), l: `communes au-dessus de la limite PFAS, sur ${nb(t.eau.pfas[0])} testées`, alert: pfasOver > 0 },
        { v: nb(t.ind.n ?? 0), l: "sites industriels déclarant des rejets" },
        { v: nb(t.sols), l: "sols pollués recensés par l'État" },
      ]
    : [];
  const nom = t?.nom ?? "Territoire";
  return new ImageResponse(
    (
      <div
        style={{
          position: "relative",
          width: "100%",
          height: "100%",
          display: "flex",
          color: "white",
          background: `radial-gradient(circle at 80% 40%, ${color}40, transparent 45%), #070a12`,
        }}
      >
        <div style={{ position: "absolute", left: 64, bottom: 18, display: "flex", fontSize: 17, opacity: 0.6 }}>{"Sources : Hub'Eau (ARS), Géorisques · contours IGN"}</div>
        <div style={{ position: "absolute", right: 20, top: 40, display: "flex" }}>
          <OgFrance paths={paths} highlight={highlight} color={color} size={550} />
        </div>
        <div style={{ display: "flex", flexDirection: "column", justifyContent: "space-between", padding: "56px 64px", width: "100%" }}>
          <div style={{ display: "flex", flexDirection: "column", maxWidth: 700 }}>
            <div style={{ display: "flex", fontSize: 30, fontWeight: 700, opacity: 0.85 }}>
              Pollutions<span style={{ color: "#5eead4" }}>+</span>
            </div>
            <div style={{ fontSize: 24, opacity: 0.6, marginTop: 18, textTransform: "uppercase", letterSpacing: 4 }}>
              {type === "dep" ? `Département ${code}` : "Région"}
            </div>
            <div style={{ fontSize: nom.length > 16 ? 56 : 86, fontWeight: 700, letterSpacing: -2, lineHeight: 1.05, marginTop: 6 }}>{nom}</div>
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            {tiles.map((x) => (
              <div key={x.l} style={{ display: "flex", alignItems: "center", gap: 18 }}>
                <div style={{ fontSize: 60, fontWeight: 700, color: x.alert ? "#fda4af" : "white", minWidth: 150 }}>{x.v}</div>
                <div style={{ fontSize: 24, opacity: 0.72, maxWidth: 440 }}>{x.l}</div>
              </div>
            ))}
          </div>
        </div>
      </div>
    ),
    size,
  );
}
