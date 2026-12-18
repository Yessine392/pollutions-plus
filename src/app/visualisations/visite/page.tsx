import type { Metadata } from "next";
import Visite from "@/components/viz/Visite";
import { escales } from "@/lib/depviz";

const title = "Visite guidée des records de pollution en France · Pollutions+";
const description = "PFAS et nitrates au robinet, CO₂ industriel, pesticides achetés, glyphosate dans les rivières, anciens sites industriels : un survol animé des records des données publiques.";
export const metadata: Metadata = { title, description, alternates: { canonical: "/visualisations/visite" }, openGraph: { title, description, url: "/visualisations/visite" } };

export default async function Page() {
  return <Visite escales={await escales()} />;
}
