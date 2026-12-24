import type { NextRequest } from "next/server";
import { CORS } from "@/lib/api";
import type { RadioDirect } from "@/lib/territoire";

// Dernières 24 heures d'une balise Téléray (ASNR), une mesure toutes les dix minutes, de la plus récente à la plus
// ancienne. L'API publique ne garde qu'une journée ; la semaine passée est dans /data/radio.json.
const API = "https://api.teleray.asnr.fr/wfs/collections/measures/items";

export async function GET(_req: NextRequest, ctx: RouteContext<"/api/radioactivite/[code]">) {
  const { code } = await ctx.params;
  if (!/^\d{1,5}$/.test(code)) return Response.json(null, { status: 400, headers: CORS });
  try {
    const q = new URLSearchParams({ irsnId: code, sortby: "-time", limit: "150" });
    const res = await fetch(`${API}?${q}`, { headers: { accept: "application/geo+json" }, signal: AbortSignal.timeout(8000) });
    if (!res.ok) throw new Error(`Téléray ${res.status}`);
    const json = (await res.json()) as { features?: { properties: { doseRateRaw: number | null; validation: string; measurementDate: string } }[] };
    const mesures: RadioDirect["mesures"] = (json.features ?? [])
      .map((f) => f.properties)
      .filter((p) => typeof p.doseRateRaw === "number")
      .map((p) => [p.measurementDate, p.doseRateRaw!, p.validation === "valide"]);
    return Response.json({ mesures } satisfies RadioDirect, { headers: { "Cache-Control": "public, s-maxage=600, stale-while-revalidate=600", ...CORS } });
  } catch (e) {
    return Response.json({ error: String(e) }, { status: 502, headers: { "Cache-Control": "no-store", ...CORS } });
  }
}
