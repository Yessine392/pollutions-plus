// Parcours utilisateur : la carte est le point de départ et de retour de toutes les pages.
// Ce module relie chaque vue de la carte aux récits et visualisations qui la prolongent, et inversement.

export type Lien = { href: string; label: string; note?: string };

/** Menu complet du site, rangé par intention. La carte est toujours en tête. */
export const SECTIONS: { titre: string; liens: Lien[] }[] = [
  {
    titre: "Chez moi",
    liens: [
      { href: "/?autour=1", label: "Autour de chez moi", note: "Ce qui se trouve à côté de votre adresse" },
      { href: "/ma-commune", label: "Ma commune", note: "Le bilan de votre commune en une page" },
      { href: "/mes-lieux", label: "Mes lieux", note: "Les communes que vous suivez, avec alertes" },
      { href: "/comparer", label: "Comparer", note: "Deux à quatre communes côte à côte" },
    ],
  },
  {
    titre: "Explorer",
    liens: [
      { href: "/classements", label: "Classements", note: "Les départements, du plus exposé au moins exposé" },
      { href: "/territoires", label: "Territoires", note: "Régions et départements, puis leurs communes" },
      { href: "/tendances", label: "Tendances", note: "Vingt-cinq ans de mesures" },
      { href: "/historique", label: "Historique", note: "L'air jour par jour, archivé chaque matin" },
    ],
  },
  {
    titre: "Comprendre",
    liens: [
      { href: "/recits", label: "Récits", note: "Les données racontées, en faisant défiler" },
      { href: "/visualisations", label: "Visualisations", note: "La même France, sous d'autres formes" },
      { href: "/comprendre", label: "Repères santé", note: "Ce que signifient les seuils" },
    ],
  },
  {
    titre: "Réutiliser",
    liens: [
      { href: "/integrer", label: "Intégrer", note: "Une carte ou une fiche dans votre site" },
      { href: "/api", label: "API", note: "Les données en JSON ou CSV" },
      { href: "/donnees", label: "État des données", note: "Fraîcheur et contrôles de chaque source" },
    ],
  },
];

/** Libellé court d'une vue de la carte, pour « Retour à la carte · Robinet ». */
export const VUE_LABEL: Record<string, string> = {
  air: "Air",
  eau: "Robinet",
  rivieres: "Rivières",
  nappes: "Nappes",
  industrie: "Industrie",
  territoire: "Territoire",
};

/** Clé de session où la carte range sa dernière adresse (vue, polluant, lieu). */
export const CARTE_KEY = "pp-carte";

/**
 * Ce qui prolonge une vue de la carte : un récit, une visualisation, une page.
 * `vue` est la valeur du paramètre ?vue= (nappes séparé de rivieres), `p` le polluant ou la couche.
 */
export function suites(vue: string, p: string): Lien[] {
  const L = (href: string, label: string): Lien => ({ href, label });
  switch (vue) {
    case "air":
      return [L("/recits/air-no2", "Récit : le NO₂ des villes"), L("/visualisations/voisins", "La France et ses voisins"), L("/tendances", "Tendances")];
    case "eau":
      if (p === "pfas") return [L("/recits/pfas", "Récit : les PFAS"), L("/visualisations/gaufres", "Sur 1 000 communes"), L("/classements", "Classements")];
      if (p === "pest") return [L("/recits/pesticides", "Récit : les pesticides"), L("/visualisations/cretes", "Les crêtes du robinet"), L("/classements", "Classements")];
      return [L("/recits/nitrates", "Récit : les nitrates"), L("/visualisations/cretes", "Les crêtes du robinet"), L("/tendances", "Tendances")];
    case "rivieres":
      if (p === "gly" || p === "ampa")
        return [L("/recits/pesticides", "Récit : les pesticides"), L("/visualisations/rideau", "Rideau : avant, après"), L("/visualisations/nuage", "Achats et rivières")];
      return [L("/recits/nitrates", "Récit : les nitrates"), L("/visualisations/calendrier", "Calendrier des rivières"), L("/visualisations/rideau", "Rideau : avant, après")];
    case "nappes":
      return [L("/tendances", "Tendances des nappes"), L("/recits/nitrates", "Récit : les nitrates")];
    case "industrie":
      return [L("/visualisations/essaim", "L'essaim des sites"), L("/visualisations/mosaique", "La mosaïque des rejets"), L("/visualisations/fleuve", "Vingt ans de rejets")];
    case "territoire":
      if (p === "ges") return [L("/visualisations/fleuve", "Vingt ans de rejets"), L("/visualisations/mosaique", "La mosaïque des rejets"), L("/tendances", "Tendances")];
      if (p === "casias") return [L("/recits/friches", "Récit : les friches"), L("/visualisations/bulles", "Bulles par département")];
      if (p.startsWith("lumiere")) return [L("/recits/nuit", "Récit : la nuit revient"), L("/comprendre#lumiere", "Repères : la lumière la nuit")];
      if (p.startsWith("artif")) return [L("/recits/sols", "Récit : des champs aux villes"), L("/comprendre#artif", "Repères : les sols artificialisés")];
      if (p === "radon") return [L("/comprendre", "Repères santé : le radon")];
      if (p === "nitrates") return [L("/recits/nitrates", "Récit : les nitrates"), L("/tendances", "Tendances")];
      if (p.startsWith("evolution")) return [L("/recits/nitrates", "Récit : les nitrates"), L("/tendances", "Tendances"), L("/visualisations/rideau", "Rideau : avant, après")];
      if (p === "baignade") return [L("/classements", "Classements")];
      if (p === "navires") return [L("/tendances", "Tendances"), L("/comprendre", "Repères santé")];
      if (p === "plages") return [L("/tendances", "Tendances")];
      if (p === "radio") return [L("/comprendre", "Repères santé : le radon")];
      if (p === "steu") return [L("/visualisations/calendrier", "Calendrier des rivières"), L("/tendances", "Tendances")];
      if (p === "medicaments") return [L("/visualisations/calendrier", "Calendrier des rivières"), L("/recits/pfas", "Récit : les PFAS")];
      if (p === "mines") return [L("/recits/friches", "Récit : les friches"), L("/comprendre", "Repères santé")];
      if (p === "niveau") return [L("/recits/niveau-de-vie", "Récit : qui vit à côté des usines ?"), L("/visualisations/essaim", "L'essaim des sites")];
      if (p === "algues") return [L("/recits/nitrates", "Récit : les nitrates"), L("/tendances", "Tendances")];
      if (p === "chlordecone") return [L("/comprendre", "Repères santé")];
      return [L("/recits/pesticides", "Récit : les pesticides"), L("/visualisations/nuage", "Achats et rivières"), L("/visualisations/bulles", "Bulles par département")];
  }
  return [];
}

/** La vue de la carte qui correspond à un récit ou une visualisation. */
export const CARTE_DE: Record<string, { href: string; label: string }> = {
  "/recits/pfas": { href: "/?vue=eau&p=pfas&echelle=communes", label: "Les PFAS, commune par commune" },
  "/recits/nitrates": { href: "/?vue=eau&p=no3&echelle=communes", label: "Les nitrates au robinet" },
  "/recits/pesticides": { href: "/?vue=territoire&p=pesticides", label: "Les pesticides achetés" },
  "/recits/niveau-de-vie": { href: "/?vue=territoire&p=niveau", label: "Les maisons, commune par commune" },
  "/recits/friches": { href: "/?vue=territoire&p=casias", label: "Les anciens sites industriels" },
  "/recits/air-no2": { href: "/?vue=air&p=nitrogen_dioxide&sat=1", label: "Le NO₂, heure par heure" },
  "/recits/nuit": { href: "/?vue=territoire&p=lumiere", label: "La lumière la nuit" },
  "/recits/sols": { href: "/?vue=territoire&p=artif", label: "Les sols artificialisés" },
  "/visualisations/voisins": { href: "/?vue=air&p=pm2_5", label: "Les particules fines, heure par heure" },
  "/visualisations/tuiles": { href: "/?vue=eau&p=no3&echelle=dep", label: "Les nitrates par département" },
  "/visualisations/cretes": { href: "/?vue=eau&p=no3&echelle=communes", label: "Le robinet, commune par commune" },
  "/visualisations/essaim": { href: "/?vue=industrie&p=co2", label: "Les sites industriels" },
  "/visualisations/mosaique": { href: "/?vue=industrie&p=co2", label: "Les sites industriels" },
  "/visualisations/fleuve": { href: "/?vue=industrie&p=co2&echelle=reg", label: "Les rejets par région" },
  "/visualisations/nuage": { href: "/?vue=territoire&p=pesticides", label: "Les pesticides achetés" },
  "/visualisations/classement": { href: "/?vue=eau&p=no3&echelle=reg", label: "Les nitrates par région" },
  "/visualisations/gaufres": { href: "/?vue=eau&p=pfas&echelle=communes", label: "Les PFAS, commune par commune" },
  "/visualisations/bulles": { href: "/?vue=eau&p=pfas&echelle=dep", label: "Les PFAS par département" },
  "/visualisations/rideau": { href: "/?vue=rivieres&p=no3", label: "Les nitrates des rivières" },
  "/visualisations/calendrier": { href: "/?vue=rivieres&p=no3", label: "Les nitrates des rivières" },
  "/visualisations/visite": { href: "/?vue=eau&p=pfas", label: "La carte complète" },
};
