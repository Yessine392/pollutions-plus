import type { MetadataRoute } from "next";
import { allCommunes, allTerritoires, eauUpdated } from "@/lib/server-data";

const BASE = "https://pollutions-plus.vercel.app";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const [communes, terr, updated] = await Promise.all([allCommunes(), allTerritoires(), eauUpdated()]);
  const lastModified = updated ? new Date(updated) : undefined;
  return [
    { url: BASE, changeFrequency: "daily", priority: 1 },
    ...["/ma-commune", "/mes-lieux", "/recits", "/recits/pfas", "/recits/nitrates", "/recits/pesticides", "/recits/friches", "/recits/niveau-de-vie", "/recits/air-no2", "/recits/nuit", "/recits/sols", "/comprendre", "/classements", "/comparer", "/tendances", "/historique", "/visualisations", "/visualisations/voisins", "/visualisations/bulles", "/visualisations/rideau", "/visualisations/calendrier", "/visualisations/visite", "/visualisations/tuiles", "/visualisations/cretes", "/visualisations/gaufres", "/visualisations/essaim", "/visualisations/mosaique", "/visualisations/fleuve", "/visualisations/classement", "/visualisations/nuage"].map((p) => ({ url: `${BASE}${p}`, changeFrequency: "monthly" as const, priority: 0.9 })),
    { url: `${BASE}/donnees`, changeFrequency: "weekly", priority: 0.5 },
    ...["/api", "/integrer", "/licences", "/methode/indice"].map((p) => ({ url: `${BASE}${p}`, changeFrequency: "monthly" as const, priority: 0.5 })),
    { url: `${BASE}/territoires`, changeFrequency: "monthly", priority: 0.9, lastModified },
    ...terr.map((t) => ({ url: `${BASE}/territoire/${t.type}/${t.code}`, changeFrequency: "monthly" as const, priority: 0.8, lastModified })),
    ...communes.map((c) => ({ url: `${BASE}/commune/${c}`, changeFrequency: "monthly" as const, priority: 0.6, lastModified })),
  ];
}
