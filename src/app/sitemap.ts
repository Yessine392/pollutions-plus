import type { MetadataRoute } from "next";
import { allCommunes, allTerritoires } from "@/lib/server-data";

const BASE = "https://pollutions-plus.vercel.app";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const communes = await allCommunes();
  const terr = await allTerritoires();
  return [
    { url: BASE, changeFrequency: "daily", priority: 1 },
    ...["/ma-commune", "/recits/pfas", "/classements", "/comparer"].map((p) => ({ url: `${BASE}${p}`, changeFrequency: "monthly" as const, priority: 0.9 })),
    { url: `${BASE}/donnees`, changeFrequency: "weekly", priority: 0.5 },
    ...terr.map((t) => ({ url: `${BASE}/territoire/${t.type}/${t.code}`, changeFrequency: "monthly" as const, priority: 0.8 })),
    ...communes.map((c) => ({ url: `${BASE}/commune/${c}`, changeFrequency: "monthly" as const, priority: 0.6 })),
  ];
}
