import type { Metadata } from "next";
import { preload } from "react-dom";
import App from "@/components/App";

const TITLE = "Pollutions+ · L'air et l'eau en France, sans filtre";
const DESCRIPTION =
  "Carte interactive de la pollution de l'air et de l'eau du robinet en France et des rejets industriels (PFAS, nitrates, pesticides, particules, NO₂, ozone), à partir des données publiques.";

export const metadata: Metadata = {
  alternates: { canonical: "/" },
  openGraph: { title: TITLE, description: DESCRIPTION, url: "/" },
  twitter: { title: TITLE, description: DESCRIPTION },
};

// Données structurées : le site comme application web gratuite, et ses jeux de données sources
const jsonLd = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "WebSite",
      "@id": "https://pollutions-plus.vercel.app/#site",
      url: "https://pollutions-plus.vercel.app/",
      name: "Pollutions+",
      inLanguage: "fr-FR",
      description: DESCRIPTION,
    },
    {
      "@type": "WebApplication",
      name: "Pollutions+",
      url: "https://pollutions-plus.vercel.app/",
      applicationCategory: "HealthApplication",
      operatingSystem: "Tous (navigateur web)",
      inLanguage: "fr-FR",
      isAccessibleForFree: true,
      offers: { "@type": "Offer", price: "0", priceCurrency: "EUR" },
      description: DESCRIPTION,
      isPartOf: { "@id": "https://pollutions-plus.vercel.app/#site" },
    },
  ],
};

export default function Page() {
  // Le champ d'air est la donnée la plus lente de l'accueil : sa requête part avec le HTML,
  // sans attendre que le JavaScript de la carte soit chargé (fetch("/api/air") la reprend).
  preload("/api/air", { as: "fetch", crossOrigin: "anonymous" });
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }} />
      <App />
    </>
  );
}
