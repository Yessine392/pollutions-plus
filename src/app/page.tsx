import { preload } from "react-dom";
import App from "@/components/App";

export default function Page() {
  // Le champ d'air est la donnée la plus lente de l'accueil : sa requête part avec le HTML,
  // sans attendre que le JavaScript de la carte soit chargé (fetch("/api/air") la reprend).
  preload("/api/air", { as: "fetch", crossOrigin: "anonymous" });
  return <App />;
}
