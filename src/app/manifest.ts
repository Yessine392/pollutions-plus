import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "Pollutions+ · L'air et l'eau en France",
    short_name: "Pollutions+",
    description:
      "Carte de la pollution de l'air, de l'eau du robinet, des rivières, des nappes et des rejets industriels en France, d'après les données publiques.",
    lang: "fr",
    dir: "ltr",
    start_url: "/?source=pwa",
    scope: "/",
    display: "standalone",
    display_override: ["standalone", "minimal-ui"],
    orientation: "any",
    background_color: "#0b0f17",
    theme_color: "#0b0f17",
    categories: ["health", "utilities", "weather", "education"],
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [
      { name: "Mes lieux et alertes", short_name: "Mes lieux", url: "/mes-lieux?source=pwa", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
      { name: "L'air en direct", short_name: "Air", url: "/?vue=air&p=nitrogen_dioxide&source=pwa", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
      { name: "L'eau du robinet (PFAS)", short_name: "Robinet", url: "/?vue=eau&p=pfas&source=pwa", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
      { name: "Les territoires", short_name: "Territoires", url: "/territoires", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
    ],
  };
}
