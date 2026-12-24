import type { Metadata } from "next";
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

// Les données de la vue demandée partent avec le HTML, sans attendre le JavaScript de la carte :
// ce petit script lit ?vue=…&p=… et ajoute un <link rel="preload"> par fichier ; les fetch() de
// App.tsx reprennent ensuite ces réponses. Priorité basse : la feuille de style et les polices passent
// d'abord (premier affichage), les données ensuite. Mêmes noms de fichiers que le chargeur de App.tsx.
const PRELOAD = `(function(){try{
var q=new URLSearchParams(location.search),v=q.get("vue")||"air",p=q.get("p")||"";
if(p.indexOf("metaux-")===0)p="metaux";
var k=function(l,d){return l.indexOf(p)>=0?p:d};
var f={
air:["/api/air","/data/stations.json","/api/stations"],
eau:(function(){var e=q.get("echelle"),l=[];if(!e||e=="gouttes")l.push("/data/carte/robinet.json");if(k(["pfas","no3","pest","tfa"])||l.length<1)l.push("/data/carte/eau-"+k(["pfas","no3","pest","tfa"],"pfas")+".json");return l})(),
rivieres:["/data/carte/rivieres-"+k(["no3","gly","ampa"],"no3")+".json","/data/rivieres_mois.json"],
nappes:["/data/carte/nappes-"+k(["nno3","ades","npfas"],"nno3")+".json","/data/rivieres_mois.json"],
industrie:["/data/industrie.json","/data/carte/sols-carte.json","/data/datacenters.json"],
territoire:{ges:["/data/ges.json"],pesticides:["/data/pesticides.json"],casias:["/data/casias.json","/data/sis.json"],radon:["/data/radon.json"],baignade:["/data/baignade.json"],artif:["/data/artif.json"],"artif-ocs":["/data/artif.json"],"artif-imp":["/data/artif.json"],littoral:["/data/rocch.json"],metaux:["/data/metaux.json"],steu:["/data/steu.json"],navires:["/data/navires.json"],plages:["/data/plages.json"],medicaments:["/data/medicaments.json"],mines:["/data/mines.json"],niveau:["/data/niveau_vie.json"],algues:["/data/algues.json","/data/algues_grille.json"],radio:["/data/radio.json"],evolution:["/data/carte/evolution.json"],"evolution-nap":["/data/carte/evolution.json"],lumiere:["/data/lumiere.json"],"lumiere-evol":["/data/lumiere.json"],"lumiere-ext":["/data/lumiere.json"]}
}[v];
if(!f)f=["/api/air","/data/stations.json","/api/stations"];
if(!f.push)f=f[p]||f.pesticides;
if(v==="industrie"&&q.get("usines"))f=f.concat(["/data/rejets_eau.json"]);
if(v==="industrie"&&q.get("dechets"))f=f.concat(["/data/dechets.json"]);
if(v!=="air"&&q.get("lat"))f=f.concat(["/api/air","/data/rivieres.json"]);
f.forEach(function(u){var l=document.createElement("link");l.rel="preload";l.as="fetch";l.crossOrigin="anonymous";l.fetchPriority="low";l.href=u;document.head.appendChild(l)});
}catch(e){}})()`;

export default function Page() {
  return (
    <>
      <script dangerouslySetInnerHTML={{ __html: PRELOAD }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }} />
      <App />
    </>
  );
}
