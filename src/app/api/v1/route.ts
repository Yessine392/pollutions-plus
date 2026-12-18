import { API_BASE, API_VERSION, apiJson, preflight } from "@/lib/api";

// Point d'entrée de l'API : la liste des routes disponibles
export function GET() {
  const r = (path: string, description: string, exemple: string) => ({ route: `${API_BASE}${path}`, description, exemple: `https://pollutions-plus.vercel.app${API_BASE}${exemple}` });
  return apiJson(
    {
      nom: "API publique Pollutions+",
      version: API_VERSION,
      description:
        "Les données publiques sur la pollution de l'eau, des sols, de l'air et les rejets industriels en France, agrégées par commune et par territoire. Libre, sans clé, ouverte à tous les sites (CORS).",
      openapi: `https://pollutions-plus.vercel.app${API_BASE}/openapi.json`,
      routes: [
        r("/communes?q={nom}", "Rechercher une commune par son nom ou son code postal approximatif (code INSEE)", "/communes?q=lyon"),
        r("/communes/{insee}", "Fiche complète d'une commune : indice, eau du robinet, rivière, industrie, sols", "/communes/69123"),
        r("/eau/{pfas|no3|pest}", "Eau du robinet de toutes les communes pour un paramètre (pire valeur sur 12 mois)", "/eau/pfas?depasse=1"),
        r("/industrie", "Sites industriels déclarant des rejets (registre IREP), filtrables par département", "/industrie?dep=13"),
        r("/territoires/{dep|reg}/{code}", "Bilan d'un département ou d'une région", "/territoires/dep/38"),
        r("/classements", "Classement des départements selon l'indice Pollutions+", "/classements"),
        r("/sources", "Sources des données, licences et mentions à reprendre", "/sources"),
      ],
    },
    ["eau", "rivieres", "industrie", "sols", "no2_sat", "datacenters"],
    { pretty: true },
  );
}

export const OPTIONS = preflight;
