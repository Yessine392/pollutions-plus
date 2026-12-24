import { apiJson, preflight } from "@/lib/api";
import { LICENCES, SOURCES, attribution, type SourceId } from "@/lib/sources";

// Toutes les sources des données et leurs licences : /api/v1/sources
export function GET() {
  const ids = Object.keys(SOURCES) as SourceId[];
  return apiJson(
    {
      licence_pollutions_plus:
        "Les agrégats produits par Pollutions+ suivent la licence de leurs sources : Licence Ouverte pour les données publiques françaises, ODbL pour ce qui vient d'OpenStreetMap et pour l'indice ATMO, conditions Copernicus pour le satellite. La base ARIA (BARPI) est réservée aux usages non commerciaux. Citez « Pollutions+ » et les sources.",
      mention_complete: attribution(ids.filter((i) => i !== "fond")),
      sources: ids.map((id) => ({ id, ...SOURCES[id], licence: LICENCES[SOURCES[id].licence].nom })),
      licences: LICENCES,
    },
    ids,
    { pretty: true },
  );
}

export const OPTIONS = preflight;
