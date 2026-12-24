import { ImageResponse } from "next/og";
import { OgFrance } from "@/components/diffusion/OgFrance";
import { DOMAIN_KEYS, DOMAINS, GRADE_COLORS, indiceCommune } from "@/lib/indice";
import { departementsPaths, project } from "@/lib/og-map";
import { WATER, type WaterKey, fmt } from "@/lib/pollutants";
import { communeContext, communeSummary } from "@/lib/server-data";

export const alt = "Bilan des pollutions de la commune : indice Pollutions+, eau du robinet, industrie, sols";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const SHORT: Record<string, string> = { eau: "Eau du robinet", air: "Air" };

// Image de partage d'une commune : indice et ses cinq notes, chiffres clés, et la commune située sur la carte de France.
export default async function Image({ params }: { params: Promise<{ insee: string }> }) {
  const { insee } = await params;
  const [s, x, ctx, paths] = await Promise.all([communeSummary(insee), indiceCommune(insee), communeContext(insee), departementsPaths()]);
  const tiles: { v: string; l: string; alert: boolean }[] = [];
  if (s) {
    for (const k of ["pfas", "no3", "pest"] as WaterKey[]) {
      const e = s.eau[k];
      if (!e?.n) continue;
      const over = e.max > WATER[k].limit;
      tiles.push({
        v: e.max > 0 ? `${fmt(e.max, k === "no3" ? 0 : 3)} ${WATER[k].unit}` : "non détecté",
        l: `${WATER[k].short} au robinet${over ? ", au-dessus de la limite" : ""}`,
        alert: over,
      });
    }
    tiles.sort((a, b) => Number(b.alert) - Number(a.alert));
    tiles.splice(2);
    tiles.push({ v: String(s.industrie.length), l: "sites industriels déclarant des rejets à 10 km", alert: false });
  }
  const color = x ? GRADE_COLORS[x.grade] : "#5eead4";
  const metro = s && !s.code.startsWith("97");
  const pt = s && metro ? project(s.lon, s.lat, 1000) : null;
  const nom = s ? s.nom : "Commune";
  return new ImageResponse(
    (
      <div
        style={{
          position: "relative",
          width: "100%",
          height: "100%",
          display: "flex",
          color: "white",
          background: `radial-gradient(circle at 78% 30%, ${color}55, transparent 45%), radial-gradient(circle at 10% 100%, rgba(45,212,191,0.25), transparent 45%), #070a12`,
        }}
      >
        <div style={{ position: "absolute", left: 64, bottom: 18, display: "flex", fontSize: 17, opacity: 0.6 }}>{"Sources : Hub'Eau (ARS), LCSQA, Géorisques · contours IGN"}</div>
        {metro && (
          <div style={{ position: "absolute", right: 0, top: 30, display: "flex", opacity: 0.75 }}>
            <OgFrance paths={paths} highlight={ctx.dep ? [ctx.dep.code] : []} point={pt} color={color} size={400} />
          </div>
        )}
        <div style={{ display: "flex", flexDirection: "column", justifyContent: "space-between", padding: "56px 64px", width: "100%" }}>
          <div style={{ display: "flex", flexDirection: "column", maxWidth: 720 }}>
            <div style={{ display: "flex", fontSize: 30, fontWeight: 700, opacity: 0.85 }}>
              Pollutions<span style={{ color: "#5eead4" }}>+</span>
            </div>
            <div style={{ fontSize: nom.length > 24 ? 60 : nom.length > 14 ? 76 : 92, fontWeight: 700, letterSpacing: -2, marginTop: 14, lineHeight: 1 }}>{nom}</div>
            <div style={{ fontSize: 28, opacity: 0.65, marginTop: 12 }}>
              {`${ctx.dep ? `${ctx.dep.nom} · ` : ""}les données publiques, sans filtre`}
            </div>
          </div>

          {x && (
            <div style={{ display: "flex", alignItems: "center", gap: 22 }}>
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  width: 120,
                  height: 120,
                  borderRadius: 30,
                  background: color,
                  color: "#020617",
                  fontSize: 82,
                  fontWeight: 800,
                }}
              >
                {x.grade}
              </div>
              <div style={{ display: "flex", flexDirection: "column" }}>
                <div style={{ display: "flex", alignItems: "baseline", fontSize: 58, fontWeight: 700 }}>
                  {x.score}
                  <span style={{ fontSize: 28, opacity: 0.5, marginLeft: 6 }}>/ 100</span>
                </div>
                <div style={{ fontSize: 24, opacity: 0.7 }}>
                  {x.complet ? "Eau du robinet et air, seuils sanitaires" : `Note provisoire : ${x.manquants.includes("air") ? "air non mesuré" : x.manquants.includes("eau") ? "eau non mesurée" : "eau analysée en partie"}`}
                </div>
                <div style={{ display: "flex", gap: 10, marginTop: 12 }}>
                  {DOMAIN_KEYS.map((k) => {
                    const g = x.notes[k]?.grade;
                    return (
                      <div
                        key={k}
                        style={{ display: "flex", alignItems: "center", gap: 8, padding: "6px 12px 6px 6px", borderRadius: 14, background: "rgba(255,255,255,0.08)" }}
                      >
                        <div
                          style={{
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "center",
                            width: 30,
                            height: 30,
                            borderRadius: 8,
                            background: g ? GRADE_COLORS[g] : "rgba(255,255,255,0.15)",
                            color: "#020617",
                            fontSize: 20,
                            fontWeight: 800,
                          }}
                        >
                          {g ?? "?"}
                        </div>
                        <span style={{ fontSize: 19, opacity: 0.8 }}>{SHORT[k] ?? DOMAINS[k].label}</span>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          <div style={{ display: "flex", gap: 18 }}>
            {tiles.map((t) => (
              <div
                key={t.l}
                style={{
                  display: "flex",
                  flexDirection: "column",
                  padding: "16px 22px",
                  borderRadius: 22,
                  background: t.alert ? "rgba(244,63,94,0.2)" : "rgba(7,10,18,0.7)",
                  border: `1px solid ${t.alert ? "rgba(253,164,175,0.55)" : "rgba(255,255,255,0.15)"}`,
                  width: 300,
                }}
              >
                <div style={{ fontSize: 38, fontWeight: 700, color: t.alert ? "#fda4af" : "white" }}>{t.v}</div>
                <div style={{ fontSize: 19, opacity: 0.72 }}>{t.l}</div>
              </div>
            ))}
          </div>
        </div>
      </div>
    ),
    size,
  );
}
