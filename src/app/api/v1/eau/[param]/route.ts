import type { NextRequest } from "next/server";
import { tropVite } from "@/lib/debit";
import { apiError, apiJson, preflight } from "@/lib/api";
import { depOf, loadData } from "@/lib/indice";
import { WATER, type WaterKey } from "@/lib/pollutants";

// Eau du robinet de toutes les communes pour un paramètre : /api/v1/eau/pfas?dep=69&depasse=1
// Format compact (colonnes + lignes) : 35 000 communes tiennent en quelques centaines de Ko compressés.
export async function GET(req: NextRequest, ctx: RouteContext<"/api/v1/eau/[param]">) {
  const stop = tropVite(req);
  if (stop) return stop;
  const k = (await ctx.params).param as WaterKey;
  if (!(k in WATER)) return apiError(404, "Paramètre inconnu : pfas, no3 (nitrates) ou pest (pesticides).");
  const eau = await loadData("eau");
  if (!eau) return apiError(503, "Données de l'eau indisponibles pour le moment.");
  const sp = req.nextUrl.searchParams;
  const dep = (sp.get("dep") ?? "").toUpperCase();
  const depasse = sp.get("depasse") === "1";
  const c = eau.columns;
  const [iMax, iLast, iDate, iN] = ["max", "last", "date", "n"].map((s) => c.indexOf(`${k}_${s}`));
  const w = WATER[k];
  const rows = [];
  for (const r of eau.rows) {
    if (!r[iN]) continue;
    if (dep && depOf(r[0] as string) !== dep) continue;
    const max = (r[iMax] as number) ?? 0;
    if (depasse && !(max > w.limit)) continue;
    rows.push([r[0], r[1], r[2], r[3], max, r[iLast], r[iDate], r[iN]]);
  }
  return apiJson(
    {
      parametre: k,
      libelle: w.label,
      unite: w.unit,
      limite: w.limit,
      periode: eau.period ?? null,
      mis_a_jour: eau.updated ?? null,
      total: rows.length,
      colonnes: ["code", "nom", "lon", "lat", "max_12_mois", "derniere_valeur", "derniere_date", "analyses"],
      communes: rows,
    },
    ["eau"],
    { pretty: sp.has("pretty") },
  );
}

export const OPTIONS = preflight;
