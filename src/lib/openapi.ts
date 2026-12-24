// Description OpenAPI 3.1 de l'API publique, servie sur /api/v1/openapi.json et lue par la page /api.
import { API_VERSION } from "@/lib/api";

const str = { type: "string" } as const;
const meta = { $ref: "#/components/schemas/Meta" };
const ok = (description: string) => ({
  "200": { description, content: { "application/json": { schema: { type: "object", properties: { _meta: meta } } } } },
  "4XX": { description: "Paramètre invalide ou élément introuvable", content: { "application/json": { schema: { $ref: "#/components/schemas/Erreur" } } } },
});
const pretty = { name: "pretty", in: "query", description: "Indente le JSON (lecture humaine)", schema: { type: "boolean" } };

export type Endpoint = { path: string; titre: string; description: string; exemple: string; params: { nom: string; ou: "chemin" | "requête"; desc: string }[] };

export const ENDPOINTS: Endpoint[] = [
  {
    path: "/api/v1/communes",
    titre: "Rechercher une commune",
    description: "Par nom (sans tenir compte des accents ni des tirets), par code INSEE, ou toutes les communes d'un département.",
    exemple: "/api/v1/communes?q=fos-sur-mer",
    params: [
      { nom: "q", ou: "requête", desc: "nom ou code INSEE de la commune" },
      { nom: "dep", ou: "requête", desc: "code du département (01 à 976, 2A, 2B)" },
      { nom: "limit", ou: "requête", desc: "nombre de résultats (20 par défaut, 100 au plus, 1 000 avec dep)" },
    ],
  },
  {
    path: "/api/v1/communes/{insee}",
    titre: "Fiche d'une commune",
    description:
      "Indice Pollutions+ (notes de l'eau du robinet et de l'air, contexte), eau du robinet (PFAS, nitrates, pesticides : pire valeur et dernière analyse sur 12 mois), rivière la plus proche, sites industriels à moins de 10 km, sols pollués à moins de 3 km, data centers.",
    exemple: "/api/v1/communes/13039",
    params: [{ nom: "insee", ou: "chemin", desc: "code INSEE de la commune (5 caractères)" }],
  },
  {
    path: "/api/v1/eau/{parametre}",
    titre: "Eau du robinet, toutes les communes",
    description: "Pour un paramètre, la pire valeur sur 12 mois, la dernière valeur et le nombre d'analyses de chaque commune, au format compact colonnes + lignes.",
    exemple: "/api/v1/eau/pfas?depasse=1",
    params: [
      { nom: "parametre", ou: "chemin", desc: "pfas, no3 (nitrates) ou pest (pesticides)" },
      { nom: "dep", ou: "requête", desc: "limiter à un département" },
      { nom: "depasse", ou: "requête", desc: "1 : seulement les communes au-dessus de la limite" },
    ],
  },
  {
    path: "/api/v1/industrie",
    titre: "Sites industriels",
    description: "Les établissements qui déclarent des rejets polluants (registre IREP), leurs rejets annuels et leurs principaux polluants. Le milieu vaut « air », « eau » (rejet direct dans la rivière ou la mer), « station » (envoyé à une station d'épuration) ou « sol ». JSON ou GeoJSON.",
    exemple: "/api/v1/industrie?dep=13&polluant=pfas",
    params: [
      { nom: "dep", ou: "requête", desc: "limiter à un département" },
      { nom: "polluant", ou: "requête", desc: "co2, nox, so2, pm10, nh3, cov, metaux ou pfas : seulement les sites qui en déclarent" },
      { nom: "format", ou: "requête", desc: "geojson pour une FeatureCollection prête pour une carte" },
    ],
  },
  {
    path: "/api/v1/territoires/{type}/{code}",
    titre: "Bilan d'un département ou d'une région",
    description: "Communes testées et au-dessus des limites dans l'eau du robinet, stations de rivières et de nappes, rejets industriels cumulés, sols pollués, et la liste des communes.",
    exemple: "/api/v1/territoires/dep/69",
    params: [
      { nom: "type", ou: "chemin", desc: "dep ou reg" },
      { nom: "code", ou: "chemin", desc: "code du département ou de la région (INSEE)" },
    ],
  },
  {
    path: "/api/v1/classements",
    titre: "Classement des départements",
    description: "Indice Pollutions+ moyen par département, du plus exposé au moins exposé, et les 30 communes les plus exposées.",
    exemple: "/api/v1/classements",
    params: [],
  },
  {
    path: "/api/v1/sources",
    titre: "Sources et licences",
    description: "Chaque jeu de données, son producteur, sa licence et la mention à reprendre.",
    exemple: "/api/v1/sources",
    params: [],
  },
];

export function openapi() {
  const paths: Record<string, unknown> = {};
  for (const e of ENDPOINTS) {
    paths[e.path] = {
      get: {
        summary: e.titre,
        description: e.description,
        parameters: [
          ...e.params.map((p) => ({ name: p.nom, in: p.ou === "chemin" ? "path" : "query", required: p.ou === "chemin", description: p.desc, schema: str })),
          pretty,
        ],
        responses: ok(e.description),
      },
    };
  }
  return {
    openapi: "3.1.0",
    info: {
      title: "API Pollutions+",
      version: API_VERSION,
      description:
        "Données publiques sur la pollution de l'eau, des sols, de l'air et les rejets industriels en France, agrégées par commune et par territoire. Sans clé, ouverte à tous les sites (CORS), mise en cache une heure. Chaque réponse contient un bloc _meta avec les sources, les licences et la mention à reprendre.",
      license: { name: "Licence Ouverte, ODbL et licence Copernicus selon les sources (voir /api/v1/sources)", url: "https://pollutions-plus.vercel.app/licences" },
      contact: { name: "Pollutions+", url: "https://github.com/yessine392/pollutions-plus" },
    },
    servers: [{ url: "https://pollutions-plus.vercel.app" }],
    paths,
    components: {
      schemas: {
        Meta: {
          type: "object",
          properties: {
            attribution: { ...str, description: "Mention à afficher avec les données" },
            sources: { type: "array", items: { type: "object" } },
            licences: { type: "array", items: { type: "object" } },
            odbl: { ...str, description: "Présent si une partie des données vient d'OpenStreetMap" },
          },
        },
        Erreur: { type: "object", properties: { erreur: str, aide: str, documentation: str } },
      },
    },
  };
}
