import type { MetadataRoute } from "next";
import { JETONS_IA, ROBOTS_IA } from "@/lib/protection";

// Les moteurs de recherche restent bienvenus ; les robots d'IA sont refusés (et bloqués, voir src/lib/protection.ts)
export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      { userAgent: "*", allow: "/", disallow: "/api/" },
      { userAgent: [...ROBOTS_IA, ...JETONS_IA], disallow: "/" },
    ],
    sitemap: "https://pollutions-plus.vercel.app/sitemap.xml",
  };
}
