import type { NextRequest } from "next/server";
import { tropVite } from "@/lib/debit";
import { apiError, apiJson, preflight } from "@/lib/api";
import { TERRITOIRE_SOURCES } from "@/lib/sources";
import { INDUS, type IndusKey, RIVER, type RiverKey, WATER, type WaterKey } from "@/lib/pollutants";
import { communesOfDep, territoire } from "@/lib/server-data";

// Bilan d'un département ou d'une région : /api/v1/territoires/dep/38 · /api/v1/territoires/reg/84
export async function GET(req: NextRequest, ctx: RouteContext<"/api/v1/territoires/[type]/[code]">) {
  const stop = tropVite(req);
  if (stop) return stop;
  const { type, code } = await ctx.params;
  if (type !== "dep" && type !== "reg") return apiError(404, "Type de territoire : dep (département) ou reg (région).");
  const s = await territoire(type, code.toUpperCase());
  if (!s) return apiError(404, `Territoire ${type}/${code} introuvable.`, "/api/v1/territoires/dep/38");
  const { t, deps, region, annee } = s;
  const communes = type === "dep" ? await communesOfDep(code.toUpperCase()) : [];
  return apiJson(
    {
      type,
      code: code.toUpperCase(),
      nom: t.nom,
      region,
      departements: deps,
      page: `https://pollutions-plus.vercel.app/territoire/${type}/${code.toUpperCase()}`,
      eau_du_robinet: Object.fromEntries(
        (Object.keys(WATER) as WaterKey[]).map((k) => {
          const [testees, depassent, max] = t.eau[k];
          return [k, { libelle: WATER[k].label, unite: WATER[k].unit, limite: WATER[k].limit, communes_testees: testees, communes_au_dessus: depassent, max }];
        }),
      ),
      rivieres_et_nappes: Object.fromEntries(
        (Object.keys(t.riv) as RiverKey[])
          .filter((k) => k in RIVER)
          .map((k) => {
            const [stations, detecte, depasse] = t.riv[k] ?? [0, 0, 0];
            return [k, { libelle: RIVER[k].label, unite: RIVER[k].unit, repere: RIVER[k].ref, stations, avec_detection: detecte, au_dessus_du_repere: depasse }];
          }),
      ),
      industrie: {
        annee_declarations: annee,
        sites: t.ind.n ?? 0,
        rejets_kg_an: Object.fromEntries((Object.keys(INDUS) as IndusKey[]).map((k) => [k, t.ind[k] ?? 0])),
        plus_gros_emetteurs_co2: t.topInd.map(([nom, commune, co2]) => ({ nom, commune, co2_kg_an: co2 })),
      },
      sols_pollues: t.sols,
      sols_pollues_clotures: t.sols_clos ?? null,
      data_centers: t.dc,
      communes_les_plus_touchees: t.topEau.map(([c, nom, k, max, ratio]) => ({ code: c, nom, parametre: k, max, fois_la_limite: ratio })),
      ...(type === "dep" ? { communes: communes.map((c) => ({ code: c.code, nom: c.nom, depasse_une_limite: c.over })) } : {}),
    },
    TERRITOIRE_SOURCES,
    { pretty: req.nextUrl.searchParams.has("pretty") },
  );
}

export const OPTIONS = preflight;
