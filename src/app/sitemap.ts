import type { MetadataRoute } from "next";
import { allCommunes } from "@/lib/server-data";

const BASE = "https://pollutions-plus.vercel.app";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const communes = await allCommunes();
  return [
    { url: BASE, changeFrequency: "daily", priority: 1 },
    ...communes.map((c) => ({ url: `${BASE}/commune/${c}`, changeFrequency: "monthly" as const, priority: 0.6 })),
  ];
}
