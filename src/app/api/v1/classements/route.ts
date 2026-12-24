import type { NextRequest } from "next/server";
import { tropVite } from "@/lib/debit";
import { apiJson, preflight } from "@/lib/api";
import { classements } from "@/lib/usages";
import { CLASSEMENTS_SOURCES } from "@/lib/sources";

// Classement des départements selon l'indice Pollutions+ moyen de leurs communes : /api/v1/classements
export async function GET(req: NextRequest) {
  const stop = tropVite(req);
  if (stop) return stop;
  const c = await classements();
  return apiJson(
    {
      methode: "Moyenne de l'indice Pollutions+ des communes du département (100 = le moins exposé). Méthode : https://pollutions-plus.vercel.app/classements",
      communes_notees: c.total,
      repartition_des_notes: Object.fromEntries(["A", "B", "C", "D", "E"].map((g, i) => [g, c.repartition[i]])),
      departements: [...c.deps]
        .sort((a, b) => a.score - b.score)
        .map((d) => ({
          code: d.code,
          nom: d.nom,
          score: d.score,
          note: d.grade,
          communes: d.communes,
          pfas_communes_au_dessus: d.pfas[0],
          nitrates_communes_au_dessus: d.no3[0],
          pesticides_communes_au_dessus: d.pest[0],
          sites_industriels: d.ind,
          sols_pollues: d.sols,
        })),
      communes_les_plus_exposees: c.pires.map((x) => ({ code: x.code, nom: x.nom, score: x.score, note: x.grade })),
    },
    CLASSEMENTS_SOURCES,
    { pretty: req.nextUrl.searchParams.has("pretty") },
  );
}

export const OPTIONS = preflight;
