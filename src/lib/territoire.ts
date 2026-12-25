// Vue « Territoire » : ce que le sol, l'agriculture et la géologie laissent autour de nous.
// Aplats par commune (pesticides achetés, anciens sites industriels, radon) et points (baignade, SIS).
// Fichiers construits par scripts/build_territoire.py, chargés seulement quand la vue est ouverte.
import { MEDIC_CLASSES, type MedicData, encresMedic, paliersMedic } from "./medicaments.ts";
import { MAISON } from "./maison.ts";
import { couleurCommune } from "./tableCommunes.ts";
import { SEUILS_NAVIRES, couleursNavires, type NaviresData } from "./navires.ts";

import { encresPlages, PLAGES_CLASSES, type PlagesData } from "./plages.ts";
import { epciParCommune, somme, type GesData } from "./ges.ts";
import type { DechetsData } from "./dechets.ts";
import type { RejetsEau } from "./usines.ts";
import type { EvolutionData } from "./evolution.ts";

export type TerrKey = "ges" | "pesticides" | "casias" | "radon" | "baignade" | "nitrates" | "chlordecone" | "littoral" | "plages" | "steu" | "navires" | "medicaments" | "mines" | "niveau" | "algues" | "radio" | ArtifKey | LumKey | BruitKey | MetalKey | EvolutionKey | BivKey;
/** Vingt ans de nitrates : rivières, puis nappes. */
export type EvolutionKey = "evolution" | "evolution-nap";
export type MetalKey = "metaux" | "metaux-pb" | "metaux-cd" | "metaux-hg" | "metaux-as" | "metaux-zn" | "metaux-ni" | "metaux-cr";
export type BruitKey = "bruit" | "bruit-nuit" | "bruit-rail" | "bruit-rail-nuit";
export type LumKey = "lumiere" | "lumiere-evol" | "lumiere-ext";
export type ArtifKey = "artif" | "artif-ocs" | "artif-imp";
export type BivKey = "x-pest" | "x-no3" | "x-pfas";

export const TERR: Record<TerrKey, { label: string; short: string; blurb: string; files: TerrFile[] }> = {
  pesticides: {
    label: "Pesticides achetés",
    short: "Pesticides",
    blurb:
      "Kilos de substances actives achetés par les agriculteurs et les professionnels, rapportés à la surface des communes de leur code postal. Le lieu d'achat n'est pas forcément le lieu d'épandage, mais il dessine les grands bassins agricoles.",
    files: ["pesticides"],
  },
  ges: {
    label: "Gaz à effet de serre",
    short: "Gaz à effet de serre",
    blurb:
      "Ce que chaque territoire émet en un an, tous gaz comptés en équivalent CO₂ : transports, industrie, logements et bureaux, agriculture, déchets, énergie. C'est une estimation, pas une mesure : le Citepa répartit le total national selon les routes, les emplois, les cheptels ou les logements, et seuls les grands sites industriels y entrent avec leurs émissions déclarées. L'électricité est comptée là où on la consomme.",
    files: ["ges"],
  },
  casias: {
    label: "Anciens sites industriels",
    short: "Friches",
    blurb:
      "Garages, usines à gaz, pressings, décharges, dépôts de carburant : l'inventaire historique des activités qui ont pu polluer le sol, compté par commune. Un site recensé n'est pas forcément pollué. En points : les secteurs où l'État impose des précautions avant de construire (SIS).",
    files: ["casias", "sis"],
  },
  radon: {
    label: "Radon",
    short: "Radon",
    blurb:
      "Gaz radioactif naturel qui remonte des sols granitiques et volcaniques et s'accumule dans les maisons mal aérées. Deuxième cause de cancer du poumon après le tabac. Catégorie 3 : mesure du radon recommandée dans les logements.",
    files: ["radon"],
  },
  baignade: {
    label: "Eaux de baignade",
    short: "Baignade",
    blurb:
      "Classement sanitaire de chaque plage, lac et rivière surveillés par les ARS, établi sur les quatre dernières saisons (bactéries d'origine fécale : E. coli et entérocoques).",
    files: ["baignade"],
  },
  nitrates: {
    label: "Zones vulnérables aux nitrates",
    short: "Nitrates",
    blurb:
      "Territoires où les nitrates d'origine agricole (engrais, lisiers) menacent les rivières, les nappes ou l'eau potable, ou nourrissent les algues vertes. L'État y impose un programme d'action aux agriculteurs : périodes d'épandage, couverture des sols, bandes enherbées.",
    files: ["nitrates_zv"],
  },
  chlordecone: {
    label: "Chlordécone aux Antilles",
    short: "Chlordécone",
    blurb:
      "Insecticide des bananeraies de Guadeloupe et de Martinique, autorisé jusqu'en 1993. Il imprègne encore les sols pour des siècles et ruisselle vers les rivières et les nappes. Plus de 90 % des Antillais en ont dans le sang. Points : maximum mesuré dans chaque rivière et chaque captage d'eau souterraine.",
    files: ["chlordecone"],
  },
  littoral: {
    label: "Coquillages du littoral",
    short: "Littoral",
    blurb:
      "Moules et huîtres filtrent l'eau de mer et concentrent ce qu'elle charrie. L'Ifremer y mesure chaque année plomb, mercure, cadmium, PCB, HAP, dioxines et, depuis 2023, des PFAS, sur une centaine de points de la côte. Couleur : cadmium ou plomb, le plus proche de son maximum autorisé pour la vente.",
    files: ["rocch"],
  },
  plages: {
    label: "Déchets des plages",
    short: "Plages",
    blurb:
      "Ce que la mer et les visiteurs laissent sur 100 m de sable. Quatre fois par an, les équipes de la surveillance officielle ramassent et comptent tout ce qui dépasse 2,5 cm, sur une soixantaine de plages.",
    files: ["plages"],
  },
  evolution: {
    label: "Nitrates dans les rivières depuis 2000",
    short: "Rivières",
    blurb:
      "Où les nitrates ont baissé, où ils ont monté. La carte compare les cinq premières et les cinq dernières années, aux seuls points de mesure suivis du début à la fin. Dans l'eau, les nitrates viennent surtout des engrais et des élevages.",
    files: ["carte/evolution"],
  },
  "evolution-nap": {
    label: "Nitrates dans les nappes depuis 2000",
    short: "Nappes",
    blurb:
      "Où les nitrates ont baissé, où ils ont monté dans l'eau souterraine. L'eau met souvent des années, parfois des dizaines d'années, à descendre jusqu'à la nappe : ce qu'on y mesure aujourd'hui peut venir de pratiques anciennes.",
    files: ["carte/evolution"],
  },
  metaux: {
    label: "Cuivre dans les sols",
    short: "Cuivre",
    blurb:
      "Le cuivre soigne la vigne depuis la fin du XIXe siècle (bouillie bordelaise) et reste dans la terre : les plus fortes teneurs se trouvent surtout dans les vignobles. À forte dose, il nuit aux vers de terre et aux microbes du sol.",
    files: ["metaux"],
  },
  "metaux-pb": {
    label: "Plomb dans les sols",
    short: "Plomb",
    blurb:
      "Le plomb vient de la roche, mais aussi des usines, des mines et de l'essence plombée, interdite en 2000. La région parisienne et le Nord en portent la trace. C'est un toxique du système nerveux, surtout chez l'enfant.",
    files: ["metaux"],
  },
  "metaux-cd": {
    label: "Cadmium dans les sols",
    short: "Cadmium",
    blurb:
      "Le cadmium passe du sol au blé et aux légumes, puis dans l'assiette. Dans le Jura, il vient surtout de la roche calcaire ; dans le Nord, des usines de métaux. Les engrais phosphatés en apportent aussi. Il est cancérogène et abîme les reins.",
    files: ["metaux"],
  },
  "metaux-hg": {
    label: "Mercure dans les sols",
    short: "Mercure",
    blurb:
      "Le mercure s'évapore, voyage dans l'air et retombe. Les teneurs les plus fortes de la campagne se trouvent à Paris et à l'ouest de la capitale. C'est un toxique du système nerveux.",
    files: ["metaux"],
  },
  "metaux-as": {
    label: "Arsenic dans les sols",
    short: "Arsenic",
    blurb:
      "L'arsenic vient d'abord des roches : le Massif central en contient beaucoup, et les anciennes mines en ont remonté. Il est cancérogène.",
    files: ["metaux"],
  },
  "metaux-zn": {
    label: "Zinc dans les sols",
    short: "Zinc",
    blurb:
      "Le zinc est utile à petite dose. Les excès viennent de roches riches en minerai, des fonderies, des toitures et des lisiers.",
    files: ["metaux"],
  },
  "metaux-ni": {
    label: "Nickel dans les sols",
    short: "Nickel",
    blurb:
      "Le nickel vient presque toujours de la roche. Les teneurs les plus fortes se trouvent sur les roches vertes de Corse et de Bretagne.",
    files: ["metaux"],
  },
  "metaux-cr": {
    label: "Chrome dans les sols",
    short: "Chrome",
    blurb:
      "Le chrome vient presque toujours de la roche, comme le nickel, et se trouve aux mêmes endroits. La mesure porte sur le chrome total, pas sur sa forme la plus toxique (chrome VI).",
    files: ["metaux"],
  },
  steu: {
    label: "Stations d'épuration",
    short: "Épuration",
    blurb:
      "Ce que l'État pense des eaux rendues aux rivières et à la mer par les stations de 2 000 équivalents-habitants et plus. « Non conforme » peut signaler un rejet trop chargé, mais aussi un suivi incomplet.",
    files: ["steu"],
  },
  navires: {
    label: "Pollution des navires",
    short: "Navires",
    blurb:
      "Les oxydes d'azote que cargos, pétroliers et ferries rejettent dans l'air au-dessus des eaux françaises de métropole. Ce sont des estimations de l'inventaire européen, pas des mesures.",
    files: ["navires"],
  },
  medicaments: {
    label: "Médicaments dans les rivières",
    short: "Médicaments",
    blurb:
      "Ce que nous avalons finit en partie dans les toilettes, puis dans les rivières : les stations d'épuration n'ont pas été conçues pour l'arrêter. Couleur : combien des huit médicaments suivis partout en France on trouve, en moyenne, dans un prélèvement.",
    files: ["medicaments"],
  },
  mines: {
    label: "Anciennes mines",
    short: "Mines",
    blurb:
      "Charbon, fer, plomb, or, uranium : les titres miniers aujourd'hui expirés, et ce que l'extraction a pu laisser. Un titre donnait le droit d'exploiter, il ne prouve ni que l'on a creusé ni que le sol est pollué. Les grands repères sont les 45 secteurs de déchets miniers classés par l'État selon le risque possible, pas selon une pollution mesurée.",
    files: ["mines"],
  },
  niveau: {
    label: "Niveau de vie et pollution",
    short: "Niveau de vie",
    blurb:
      "Qui vit à côté des usines, et qui respire l'air le plus chargé ? Chaque maison réunit trois données d'une commune : le niveau de vie médian de ses habitants, le NO₂ de son air et la distance de sa mairie au site Seveso le plus proche. Voir les deux ensemble ne dit pas que l'un cause l'autre.",
    files: ["niveau_vie"],
  },
  algues: {
    label: "Algues vertes",
    short: "Algues vertes",
    blurb:
      "Les ulves échouées sur les côtes bretonnes, nourries surtout par les nitrates des rivières. Une feuille par secteur suivi : son aire est cent fois la surface échouée moyenne depuis 2008. En approchant, la grille de 25 mètres montre où elles pourrissent.",
    files: ["algues", "algues_grille"],
  },
  radio: {
    label: "Radioactivité mesurée",
    short: "Radioactivité",
    blurb:
      "Le rayonnement gamma de l'air ambiant, relevé toutes les dix minutes par les balises du réseau d'alerte Téléray de l'ASNR. Il est presque partout naturel : il vient des roches et du ciel. La carte montre le niveau habituel de chaque lieu, pas une pollution.",
    files: ["radio"],
  },
  bruit: {
    label: "Bruit des routes",
    short: "Routes",
    blurb:
      "Niveau de bruit moyen sur 24 heures (Lden, soirée et nuit pondérées) le long des routes les plus fréquentées, calculé pour les cartes de bruit que la France remet tous les cinq ans à l'Union européenne. Au-delà de 53 dB, l'OMS considère que le bruit routier nuit à la santé : sommeil, stress, maladies cardiovasculaires.",
    files: ["bruit"],
  },
  "bruit-nuit": {
    label: "Bruit des routes la nuit",
    short: "Routes, la nuit",
    blurb:
      "Niveau de bruit moyen entre 22 h et 6 h (Ln) le long des routes les plus fréquentées. C'est le bruit qui réveille ou empêche de s'endormir : l'OMS recommande de rester sous 45 dB la nuit pour les routes.",
    files: ["bruit"],
  },
  "bruit-rail": {
    label: "Bruit des trains",
    short: "Trains",
    blurb: "Niveau de bruit moyen sur 24 heures (Lden) le long des voies ferrées les plus fréquentées. L'OMS recommande de rester sous 54 dB pour le bruit ferroviaire.",
    files: ["bruit"],
  },
  "bruit-rail-nuit": {
    label: "Bruit des trains la nuit",
    short: "Trains, la nuit",
    blurb:
      "Niveau de bruit moyen entre 22 h et 6 h (Ln) le long des voies ferrées les plus fréquentées, où les trains de fret roulent souvent la nuit. L'OMS recommande de rester sous 44 dB la nuit pour le rail.",
    files: ["bruit"],
  },
  artif: {
    label: "Sols consommés depuis 2011",
    short: "Consommés",
    blurb:
      "Champs, prairies et forêts devenus lotissements, zones d'activité ou routes depuis 2011, en part de la surface de chaque commune. Un sol bétonné ne filtre plus l'eau, ne stocke plus le carbone, n'abrite plus la vie. La loi Climat et résilience impose de diviser ce rythme par deux entre 2021 et 2031, puis zéro artificialisation nette en 2050.",
    files: ["artif"],
  },
  "artif-ocs": {
    label: "Sol artificialisé aujourd'hui",
    short: "Artificialisé",
    blurb:
      "Part de la commune dont le sol est artificialisé : bâti, routes, parkings, mais aussi jardins et pelouses tassés, selon la photo-interprétation de l'IGN (occupation du sol à grande échelle). C'est la mesure qui servira à compter l'artificialisation nette à partir de 2031.",
    files: ["artif"],
  },
  "artif-imp": {
    label: "Sol imperméabilisé",
    short: "Imperméable",
    blurb:
      "Part de la commune recouverte de bâtiments, de bitume ou de béton : la pluie n'y entre plus, elle ruisselle, se charge en polluants et grossit les crues. Ces surfaces stockent aussi la chaleur des étés (îlots de chaleur).",
    files: ["artif"],
  },
  lumiere: {
    label: "Pollution lumineuse",
    short: "Lumière",
    blurb:
      "Lumière artificielle que chaque commune envoie vers le ciel en cœur de nuit, mesurée par le satellite VIIRS (moyenne de la dernière année). Elle cache les étoiles, désoriente oiseaux migrateurs, chauves-souris et insectes, et dérègle notre sommeil. Les communes sont colorées du noir (ciel préservé) au blanc (halo urbain).",
    files: ["lumiere"],
  },
  "lumiere-evol": {
    label: "Évolution de la lumière depuis 2014",
    short: "Évolution",
    blurb:
      "Comment la lumière émise par chaque commune a changé entre ses deux premières et ses deux dernières années de mesure. Le bleu signale les communes qui éteignent ou rénovent leur éclairage (crise de l'énergie de 2022, LED), le rouge celles qui s'éclairent davantage.",
    files: ["lumiere"],
  },
  "lumiere-ext": {
    label: "Extinction de l'éclairage public",
    short: "Extinctions",
    blurb:
      "Ce que le satellite a vu changer dans l'éclairage de chaque commune depuis 2014 : extinction totale en cœur de nuit, extinction partielle ou rénovation (LED), abandon d'une extinction, ou extension de l'éclairage. Détection automatique du Cerema : une commune peut corriger sa classe.",
    files: ["lumiere"],
  },
  "x-pest": {
    label: "Pesticides achetés × pesticides au robinet",
    short: "Achats × robinet",
    blurb:
      "Chaque commune croise deux mesures réelles : les pesticides achetés autour d'elle (en tiers, du moins au plus chargé) et le pire résultat de pesticides dans son eau du robinet sur un an, rapporté à la limite de 0,5 µg/L. Un lien visible n'est pas une preuve : l'eau peut venir d'ailleurs.",
    files: ["pesticides", "eau"],
  },
  "x-no3": {
    label: "Pesticides achetés × nitrates au robinet",
    short: "Achats × nitrates",
    blurb:
      "Les grandes plaines agricoles achètent beaucoup de pesticides et d'engrais : la carte croise ces achats (en tiers) avec le pire taux de nitrates mesuré au robinet sur un an, rapporté à la limite de 50 mg/L.",
    files: ["pesticides", "eau"],
  },
  "x-pfas": {
    label: "Anciens sites industriels × PFAS au robinet",
    short: "Friches × PFAS",
    blurb:
      "Densité d'anciens sites industriels de la commune (en tiers) croisée avec le pire résultat PFAS de son eau du robinet sur un an, rapporté à la limite de 0,1 µg/L. Beaucoup de communes n'ont pas encore d'analyse PFAS : elles restent vides.",
    files: ["casias", "eau"],
  },
};
/** Couches dessinées en volume sur les deux fonds du site ; leur version à plat reste au choix du visiteur */
export const EN_VOLUME = ["ges", "pesticides", "artif", "radon", "baignade", "littoral", "nitrates", "steu", "navires", "plages", "medicaments", "mines", "niveau", "algues", "radio", "casias", "x-pest", "lumiere-ext"] as const satisfies TerrKey[];
export const isVolume = (k: TerrKey): k is (typeof EN_VOLUME)[number] => (EN_VOLUME as readonly TerrKey[]).includes(k);
export const terrKeys = Object.keys(TERR) as TerrKey[];
export const BIV_KEYS: BivKey[] = ["x-pest", "x-no3", "x-pfas"];
export const isBiv = (k: TerrKey): k is BivKey => k.startsWith("x-");
export const ARTIF_KEYS: ArtifKey[] = ["artif", "artif-ocs", "artif-imp"];
export const isArtif = (k: TerrKey): k is ArtifKey => k.startsWith("artif");
export const LUM_KEYS: LumKey[] = ["lumiere", "lumiere-evol", "lumiere-ext"];
export const isLum = (k: TerrKey): k is LumKey => k.startsWith("lumiere");
export const METAUX_KEYS: MetalKey[] = ["metaux", "metaux-pb", "metaux-cd", "metaux-hg", "metaux-as", "metaux-zn", "metaux-ni", "metaux-cr"];
export const isMetal = (k: TerrKey): k is MetalKey => k.startsWith("metaux");
export const EVOLUTION_KEYS: EvolutionKey[] = ["evolution", "evolution-nap"];
export const isEvolution = (k: TerrKey): k is EvolutionKey => k.startsWith("evolution");
export const BRUIT_KEYS: BruitKey[] = ["bruit", "bruit-nuit", "bruit-rail", "bruit-rail-nuit"];
export const isBruit = (k: TerrKey): k is BruitKey => k.startsWith("bruit");
export const isBruitNuit = (k: TerrKey) => isBruit(k) && k.endsWith("-nuit");
/** Premier zoom où les bandes ont leur vraie largeur ; avant, un niveau résume les environs (scripts/bruit_loin.py). */
export const BRUIT_ZOOM_VRAI = 9;
/** Tuiles vectorielles du site (scripts/build_bruit.py), un dossier par source et par période. */
export const BRUIT_TUILES: Record<BruitKey, string> = {
  bruit: "route-jour",
  "bruit-nuit": "route-nuit",
  "bruit-rail": "rail-jour",
  "bruit-rail-nuit": "rail-nuit",
};
export type BruitData = {
  source: string;
  updated: string;
  zmin: number;
  zmax: number;
  departements: Record<string, string[]>;
  /** km² exposés à AU MOINS ce niveau, par couche puis par niveau en dB */
  km2: Record<string, Record<string, number>>;
};
export const BRUIT_COULEURS = ["#F2B63C", "#EE7F33", "#D9413F", "#A3246B", "#5B2A8C"];
/** Classes d'une carte de bruit, de la plus faible à la plus forte : clé lue dans la tuile, libellé et couleur. */
export function bruitClasses(k: BruitKey): { cle: number; label: string; color: string }[] {
  const bas = isBruitNuit(k) ? 50 : 55;
  return BRUIT_COULEURS.map((color, i) => {
    const n = bas + 5 * i;
    return { cle: n, label: i === 4 ? `plus de ${n} dB` : `${n} à ${n + 5} dB`, color };
  });
}
/** Repères de l'OMS (lignes directrices 2018) : Lden le jour, Lnight la nuit. */
export const BRUIT_OMS: Record<BruitKey, number> = { bruit: 53, "bruit-nuit": 45, "bruit-rail": 54, "bruit-rail-nuit": 44 };

/** Contaminants des coquillages (scripts/build_rocch.py) : par point, la dernière mesure de chaque
 * paramètre [valeur, unité, sous la limite de quantification (1), date, libellé]. */
export type RocchMesure = [number, string, 0 | 1, string, string];
export type RocchData = {
  source: string;
  url: string;
  updated: string;
  annees: number[];
  seuils: Record<string, { libelle: string; max: number; unite: string }>;
  columns: string[];
  rows: [string, string, number, number, string, string, Record<string, RocchMesure>][];
};
/** Teneur ramenée au poids humide, celui des maximums autorisés. Une mesure au poids sec est multipliée par la
 * dernière part de matière sèche mesurée au même point (même échantillon, sauf un cas en 2025) ; null si l'unité ne dit pas de quel poids il s'agit (mercure). */
export function teneurHumide(mes: Record<string, RocchMesure>, p: string): number | null {
  const [v, u] = mes[p];
  if (/p\.?\s?h\.?|humide/i.test(u)) return v;
  const sec = mes["MS%"];
  return /MS|p\.?\s?s\.?|sec/.test(u) && sec ? (v * sec[0]) / 100 : null;
}
/** Pire rapport teneur / maximum autorisé parmi les métaux réglementés, au poids humide, ou null. */
export function rocchRatio(d: RocchData, mes: Record<string, RocchMesure>): number | null {
  let r: number | null = null;
  for (const [p, s] of Object.entries(d.seuils)) {
    const v = mes[p] && !mes[p][2] ? teneurHumide(mes, p) : null;
    if (v != null) r = Math.max(r ?? 0, v / s.max);
  }
  return r;
}
export const ROCCH_CLASSES: { max: number; label: string; color: string }[] = [
  // mêmes paliers et couleurs que scripts/rendus/littoral.py
  { max: 0.25, label: "moins de 25 % du maximum autorisé", color: "#2fafbf" },
  { max: 0.4, label: "25 à 40 %", color: "#1e72b8" },
  { max: 0.6, label: "40 à 60 %", color: "#f2a81d" },
  { max: 0.8, label: "60 à 80 %", color: "#e2703a" },
  { max: 1, label: "80 à 100 %", color: "#c22d3f" },
  { max: Infinity, label: "au-dessus du maximum autorisé", color: "#8e1b5e" },
];
export const ROCCH_NC = "#64748b";
export const rocchClass = (r: number | null) => (r == null ? -1 : ROCCH_CLASSES.findIndex((c) => r <= c.max));

/** Niveau de vie, air et sites Seveso par commune de métropole (scripts/build_niveau_vie.py). */
export type NiveauData = {
  source: string;
  url: string;
  updated: string;
  annee: number;
  annees_air: [number, number];
  sites: number;
  /** habitants des communes dont l'Insee ne publie pas le niveau de vie */
  sans_niveau: number;
  population: number;
  /** limites des cinq groupes, qui comptent chacun un cinquième des habitants */
  bornes: number[];
  columns: string[];
  rows: (string | number | null)[][];
  /** Paris, Lyon et Marseille entiers : `rows` les donne par arrondissement */
  villes: (string | number | null)[][];
};
/** Repères : NO₂ de l'OMS en moyenne annuelle (µg/m³), et distance à un site Seveso (km). */
export const NIVEAU_NO2 = 10;
export const NIVEAU_KM = 5;
/** Toits des maisons et aplats de la version à plat, du plus modeste au plus aisé. */
export const NIVEAU_COULEURS = [...MAISON.sombre.toits];
export const NIVEAU_MOTS = ["le plus modeste", "modeste", "moyen", "aisé", "le plus aisé"];
/** Groupe de niveau de vie, 0 (le plus modeste) à 4 (le plus aisé). */
export const niveauClasse = (d: Pick<NiveauData, "bornes">, v: number) => d.bornes.filter((b) => v > b).length;
export type LigneNiveau = { insee: string; nom: string; lon: number; lat: number; pop: number; niveau: number; no2: number | null; seveso: number; ville: 0 | 1 };
export const ligneNiveau = (d: Pick<NiveauData, "columns">, r: NiveauData["rows"][number]) => Object.fromEntries(d.columns.map((c, k) => [c, r[k]])) as LigneNiveau;
export type PartNiveau = { pop: number; usine: number; air: number };
/** Habitants de chaque groupe, et part de ceux qui vivent près d'un site Seveso ou au-dessus du repère de l'air. */
export function partsNiveau(d: NiveauData, garder: (l: LigneNiveau) => boolean = () => true): PartNiveau[] {
  const g = [0, 1, 2, 3, 4].map(() => ({ pop: 0, usine: 0, air: 0 }));
  for (const r of d.rows) {
    const l = ligneNiveau(d, r);
    if (!garder(l)) continue;
    const c = g[niveauClasse(d, l.niveau)];
    c.pop += l.pop;
    if (l.seveso < NIVEAU_KM) c.usine += l.pop;
    if ((l.no2 ?? 0) > NIVEAU_NO2) c.air += l.pop;
  }
  return g.map((c) => ({ pop: c.pop, usine: c.pop ? c.usine / c.pop : 0, air: c.pop ? c.air / c.pop : 0 }));
}
/** Bornes d'un groupe en toutes lettres : « moins de 22 830 € », « 22 830 à 24 640 € »… */
export const niveauBornes = (d: Pick<NiveauData, "bornes">, k: number) => {
  const e = (v: number) => v.toLocaleString("fr-FR");
  const b = d.bornes;
  return k === 0 ? `moins de ${e(b[0])} €` : k === 4 ? `plus de ${e(b[3])} €` : `${e(b[k - 1])} à ${e(b[k])} €`;
};
/** Métaux mesurés dans les sols (scripts/build_metaux.py), en mg/kg : par prélèvement [id, commune du centre de
 * maille, lon, lat, col, lig de la grille de 16 km], puis pour chaque métal teneur de 0 à 30 cm, borne haute
 * habituelle de la région, teneur de 30 à 50 cm. Lecture : lib/metaux.ts. */
export type MetauxData = { source: string; url: string; updated: string; campagne: [number, number]; unite: string; columns: string[]; rows: (string | number | null)[][] };

type Avis = 0 | 1 | null;
/** Stations d'épuration de 2 000 équivalents-habitants (EH) et plus (scripts/build_steu.py). Avis de l'État :
 * 1 conforme, 0 non conforme, null sans avis ; une absence d'avis n'est jamais comptée comme conforme. */
export type SteuData = {
  source: string;
  url: string;
  annee: number;
  updated: string;
  /** stations plus petites, aux données moins sûres : comptées, pas publiées une par une */
  petites: number;
  /** charges reçues invraisemblables, écartées : [code, valeur publiée] */
  charges_ecartees: [string, number][];
  columns: string[];
  rows: (string | number | null | [number, number])[][];
};
export type Steu = {
  code: string;
  nom: string;
  commune: string;
  insee: string;
  lat: number;
  lon: number;
  capacite: number;
  charge: number | null;
  equip: Avis;
  perf: Avis;
  perf_avant: Avis;
  dbo: Avis;
  dco: Avis;
  azote: Avis;
  phosphore: Avis;
  collecte: Avis;
  cause: string;
  milieu: string;
  cours: string;
  rejet: [number, number] | null;
};
export const ligneSteu = (d: SteuData, i: number) => Object.fromEntries(d.columns.map((c, k) => [c, d.rows[i][k]])) as Steu;
/** Les quatre eaux de la carte, dans l'ordre de `steuEtat` ; mêmes couleurs que scripts/rendus/steu.py. */
export const STEU_ETATS: { label: string; mot: string; color: string }[] = [
  { label: "conforme", mot: "conforme", color: "#2E94B4" },
  { label: "non conforme", mot: "non conforme", color: "#F5B23F" },
  { label: "non conforme deux années de suite", mot: "deux ans de\u00a0suite", color: "#F0503A" },
  { label: "sans avis de l'État", mot: "sans avis", color: "#7F8A9C" },
];
export const steuEtat = (s: Pick<Steu, "perf" | "perf_avant">) => (s.perf == null ? 3 : s.perf ? 0 : s.perf_avant === 0 ? 2 : 1);

/** Anciennes mines (scripts/build_mines.py) : titres miniers expirés, secteurs de déchets miniers classés, sites d'uranium. */
export type TitreMinier = [id: string, nom: string, famille: number, substances: number[], debut: number | null, fin: number | null, km2: number, communes: string[], departements: string[], type: 0 | 1 | 2, contour: number[][][]];
export type ClasseMine = "E" | "D" | "C+" | "C-";
export type SecteurMinier = [cle: string, nom: string, lon: number, lat: number, commune: string, insee: string, dep: string, substances: string, famille: number, classe: ClasseMine, stabilite: string, etude: 0 | 1, etat: string, lieu: "titre" | "commune"];
export type SiteUranium = [code: string, nom: string, lon: number, lat: number, commune: string, insee: string, type: 0 | 1 | 2 | 3];
export type MinesData = {
  source: string;
  updated: string;
  /** surface couverte par les titres, sans compter deux fois les recouvrements, et sa part de la métropole (%) */
  km2: number;
  part: number;
  substances: string[];
  titres: { columns: string[]; rows: TitreMinier[] };
  secteurs: { etat: number; columns: string[]; rows: SecteurMinier[] };
  uranium: { releve: string; types: string[]; columns: string[]; rows: SiteUranium[] };
};
/** Familles de minerais, dans l'ordre de FAMILLES (scripts/build_mines.py) ; couleurs de scripts/rendus/mines.py. */
export const MINERAIS: { label: string; mot: string; color: string }[] = [
  { label: "charbon et bitumes", mot: "charbon", color: "#7A839A" },
  { label: "fer", mot: "fer", color: "#D24E33" },
  { label: "plomb, zinc, argent", mot: "plomb, zinc", color: "#A5B9CF" },
  { label: "cuivre", mot: "cuivre", color: "#2CC0BC" },
  { label: "or, étain, tungstène et autres métaux", mot: "or, métaux", color: "#F2BE3F" },
  { label: "fluorine et barytine", mot: "fluorine", color: "#A06AE6" },
  { label: "sel et potasse", mot: "sel", color: "#F5C8C2" },
  { label: "bauxite", mot: "bauxite", color: "#F08E52" },
  { label: "uranium", mot: "uranium", color: "#C6F02C" },
];
/** Le classement de l'État (de A à E, seuls ces quatre rangs sont publiés) : un risque possible pour la population et
 * l'environnement, déduit de scores par dépôt (Geoderis, rapport 2014/057DE), pas une mesure. */
export const CLASSES_MINE: Record<ClasseMine, { rang: number; label: string }> = {
  E: { rang: 3, label: "risque potentiel très élevé" },
  D: { rang: 2, label: "risque potentiel élevé" },
  "C+": { rang: 1, label: "risque possible, sans risque grave identifié" },
  "C-": { rang: 0, label: "risque potentiel modéré" },
};
const contoursLus = new WeakMap<MinesData, GeoJSON.Position[][][][]>();
/** Contours des titres en degrés, dans l'ordre des lignes (écarts en dix-millièmes de degré dans le fichier). */
export function contoursMines(d: MinesData): GeoJSON.Position[][][][] {
  let c = contoursLus.get(d);
  if (!c) {
    c = d.titres.rows.map((t) =>
      t[10].map((poly) =>
        poly.map((e) => {
          const r: GeoJSON.Position[] = [];
          for (let k = 0, x = 0, y = 0; k < e.length; k += 2) r.push([(x += e[k]) / 1e4, (y += e[k + 1]) / 1e4]);
          r.push(r[0]);
          return r;
        }),
      ),
    );
    contoursLus.set(d, c);
  }
  return c;
}

/** Algues vertes échouées en Bretagne, par secteur (scripts/build_algues.py). Plage : moyenne de trois survols par
 * an ; vasière : maximum de l'année. Les deux ne se comparent pas directement. */
export type AlguesData = {
  source: string;
  url: string;
  updated: string;
  periode: [number, number];
  /** Bretagne entière, en hectares */
  serie: { annees: number[]; plages: number[]; vasieres: number[] };
  columns: string[];
  rows: (string | number | [number, number])[][];
};
export type Algues = {
  code: string;
  nom: string;
  milieu: "plage" | "vasiere";
  dep: string;
  lat: number;
  lon: number;
  /** surface échouée moyenne, en hectares, depuis l'année `depuis` */
  ha: number;
  depuis: number;
  /** place de la feuille : km à l'est et au nord de l'embouchure (choix de dessin) */
  large: [number, number];
  no3_2010: number;
  no3_2015: number;
  no3_2020: number;
  no3_2024: number;
};
export const ligneAlgues = (d: AlguesData, i: number) => Object.fromEntries(d.columns.map((c, k) => [c, d.rows[i][k]])) as Algues;
/** Grille de 25 m des algues en putréfaction. Rang vers le sud et colonne vers l'est (Lambert 93), en écarts à la
 * case d'avant ; `parts` : part couverte, en centièmes, additionnée sur les inventaires. */
export type AlguesGrille = { source: string; url: string; updated: string; inventaires: number; pas: number; total: number; traces: number; di: number[]; dj: number[]; parts: number[] };
/** Par milieu : teinte moyenne de la feuille (légende, disques à plat) et teinte de ses crêtes, celle de TEINTES dans
 * scripts/rendus/algues.py */
export const ALGUES_MILIEUX: Record<Algues["milieu"], { label: string; mot: string; mesure: string; color: string; crete: string }> = {
  plage: { label: "plages (moyenne de trois survols par an)", mot: "plages", mesure: "sur les plages, moyenne de trois survols par an", color: "#9AD43A", crete: "#C4F550" },
  vasiere: { label: "vasières (maximum de l'année)", mot: "vasières", mesure: "dans les vasières, surface maximale de l'année", color: "#3FA87A", crete: "#66D29A" },
};
/** Aire dessinée / aire réelle ; FACTEUR dans scripts/rendus/algues.py */
export const ALGUES_FACTEUR = 100;

/** Balises Téléray (scripts/build_radio.py), en nSv/h : médiane, plus bas et plus haut de la dernière semaine publiée. */
export type RadioData = {
  source: string;
  url: string;
  updated: string;
  debut: string;
  fin: string;
  /** durée d'une tranche de `serie`, en heures */
  pas_h: number;
  columns: string[];
  rows: (string | number | null | (number | null)[])[][];
};
export type Balise = {
  code: string;
  nom: string;
  commune: string;
  insee: string;
  lat: number;
  lon: number;
  alt: number | null;
  /** null : trop peu de mesures valides cette semaine-là */
  med: number | null;
  min: number | null;
  max: number | null;
  n: number;
  valides: number;
  /** part estimée des rayons cosmiques ; null : la balise ne se compare pas aux autres */
  ciel: number | null;
  serie: (number | null)[];
};
/** Dernières 24 heures d'une balise (/api/radioactivite/[code]), de la plus récente à la plus ancienne : date, nSv/h, validée ou non. */
export type RadioDirect = { mesures: [string, number, boolean][] };
export const ligneRadio = (d: RadioData, i: number) => Object.fromEntries(d.columns.map((c, k) => [c, d.rows[i][k]])) as Balise;
/** Couleur d'une gerbe : ce qui vient du sol, en nSv/h ; bleu : la part du ciel ; gris : balise non comparable.
 * Mêmes valeurs que scripts/rendus/radio.py. */
export const RADIO_RAMPE = { seuils: [0, 20, 40, 60, 80, 110], couleurs: ["#FFDF8A", "#FFC24F", "#FF8E3C", "#FF5A45", "#FF3B78", "#F23BC0"], ciel: "#6FC3FF", nc: "#7F8A9C" };
/** Part venue du sol surtout, ou null si la balise ne se compare pas aux autres. */
export const radioSol = (b: Pick<Balise, "med" | "ciel">) => (b.med == null || b.ciel == null ? null : Math.max(0, b.med - b.ciel));

export type TerrFile = "ges" | "pesticides" | "casias" | "sis" | "radon" | "baignade" | "eau" | "nitrates_zv" | "chlordecone" | "artif" | "lumiere" | "rocch" | "steu" | "navires" | "medicaments" | "mines" | "algues" | "algues_grille" | "bruit" | "plages" | "metaux" | "niveau_vie" | "radio" | "carte/evolution";
export type EauFile = { updated: string; source: string; columns: string[]; rows: (string | number | null)[][] };
/** Fichiers récents : tant que la première collecte n'a pas tourné, le site reçoit { absent: true }. */
export const NEW_FILES: TerrFile[] = ["nitrates_zv", "chlordecone", "artif", "lumiere", "rocch", "bruit", "metaux", "carte/evolution"];
export type Absent = { absent: true };
export const isAbsent = (d: unknown): d is Absent => !!d && (d as Absent).absent === true;
export type PestData = { source: string; annee: number; updated: string; total?: [number, number, number]; columns: string[]; rows: [string, number, number, number, number, number, string[]][] };
export type CasiasData = { source: string; updated: string; total: number; v: Record<string, [number, number, number]> };
export type RadonData = { source: string; updated: string; v: Record<string, 1 | 2 | 3> };
/** classement : saison du classement officiel des eaux de baignade */
export type PointsData = { source: string; updated: string; classement?: number; columns: string[]; rows: (string | number)[][] };
export type NitratesData = GeoJSON.FeatureCollection & { source: string; updated: string; km2: number };
export type ChlordRow = [string, string, "riv" | "nap", number, number, number, number, number, number, number, string, number | null, (number | null)[]];
export type ChlordData = {
  source: string;
  updated: string;
  debut: string;
  limite: number;
  annees: string[];
  columns: string[];
  rows: ChlordRow[];
  robinet: Record<string, [string, number, number, number, number, number, string, number | null, (number | null)[]]>;
};
/** Artificialisation (scripts/build_artif.py) : par commune [ha consommés depuis le début de la
 * période, % de la commune consommé, % artificialisé (OCS GE), % imperméabilisé (OCS GE)]. */
export type ArtifData = {
  source: string;
  source_ocs: string;
  updated: string;
  periode: [number, number];
  millesimes_ocs: [number, number] | null;
  columns: string[];
  france: { ha: number; pct: number | null; annuel: number[]; parts: { hab: number; act: number; infra: number; autre: number }; ocs: number | null; imp: number | null; communes: number; top: [string, string, number][] };
  v: Record<string, [number | null, number | null, number | null, number | null]>;
};
export const ARTIF_COL: Record<ArtifKey, number> = { artif: 1, "artif-ocs": 2, "artif-imp": 3 };
/** Pollution lumineuse (scripts/build_lumiere.py) : par commune [radiance de la dernière année en
 * nW/cm²/sr, évolution en % depuis les deux premières années, pratique d'éclairage (0 à 5)]. */
export type LumData = {
  source: string;
  updated: string;
  annees: number[];
  pratiques: string[];
  columns: string[];
  france: {
    communes: number;
    pratiques: Record<"E" | "R" | "A" | "D" | "X" | "HT", number>;
    pop_extinction: number;
    lumiere: number[];
    evol: number | null;
    top_extinction: [string, string, number, string | null][];
  };
  v: Record<string, [number | null, number | null, number]>;
};
// Radiance (nW/cm²/sr) : bornes fixes, du ciel noir au halo des grandes villes (échelle des cartes de pollution lumineuse)
export const LUM_BREAKS = [0.2, 0.4, 0.8, 1.5, 3, 6, 12, 25];
export const LUM_RAMP = ["#070b1d", "#142360", "#1d4f9e", "#1f8f8a", "#6dbb4a", "#f2d43d", "#f39233", "#e8463c", "#fff2e8"];
// Évolution (%) : bleu = moins de lumière, rouge = plus
export const EVOL_BREAKS = [-60, -30, -10, 10, 30];
export const EVOL_RAMP = ["#2f5bea", "#38bdf8", "#a5e8f7", "#3b4658", "#fb923c", "#ef4444"];
export const PRATIQUE: { code: string; label: string; color: string }[] = [
  { code: "E", label: "Extinction totale en cœur de nuit", color: "#38bdf8" },
  { code: "R", label: "Extinction partielle ou rénovation", color: "#a78bfa" },
  { code: "A", label: "Abandon de l'extinction", color: "#fb923c" },
  { code: "D", label: "Extension de l'éclairage", color: "#f43f5e" },
  { code: "X", label: "Aucun changement détecté", color: "#475569" },
  { code: "HT", label: "Ciel trop sombre pour être suivi", color: "#111a33" },
];
export const LUM_COL: Record<LumKey, number> = { lumiere: 0, "lumiere-evol": 1, "lumiere-ext": 2 };
/** Terrain de football (105 × 68 m) en hectares : l'unité parlante des surfaces consommées. */
export const FOOT_HA = 0.714;
export type TerrLayers = Partial<{
  pesticides: PestData;
  ges: GesData | Absent;
  casias: CasiasData;
  /** total : nombre de secteurs, un secteur ayant une ligne par commune */
  sis: PointsData & { total?: number };
  radon: RadonData;
  baignade: PointsData;
  eau: EauFile;
  nitrates_zv: NitratesData | Absent;
  chlordecone: ChlordData | Absent;
  artif: ArtifData | Absent;
  lumiere: LumData | Absent;
  rocch: RocchData | Absent;
  metaux: MetauxData | Absent;
  "carte/evolution": EvolutionData | Absent;
  bruit: BruitData | Absent;
  steu: SteuData;
  navires: NaviresData;
  plages: PlagesData;
  medicaments: MedicData;
  /** vue Industrie : décharges et incinérateurs (dechets.ts) */
  dechets: DechetsData;
  /** vue Industrie : rejets d'usines directement dans l'eau (usines.ts) */
  rejets_eau: RejetsEau;
  mines: MinesData;
  niveau_vie: NiveauData;
  algues: AlguesData;
  algues_grille: AlguesGrille;
  radio: RadioData;
}>;

/** Emprise de la Bretagne, pour y cadrer la carte des algues vertes */
export const BRETAGNE: [number, number, number, number] = [-5.2, 47.15, -1.3, 49.1];
// Chlordécone : classes du maximum mesuré (µg/L), repère 0,1 µg/L (limite de l'eau du robinet)
export const CHLORD_CLASSES: { max: number; label: string; color: string }[] = [
  { max: 0, label: "jamais quantifiée", color: "#64748b" },
  { max: 0.1, label: "jusqu'à 0,1 µg/L (limite au robinet)", color: "#38bdf8" },
  { max: 1, label: "0,1 à 1 µg/L (jusqu'à 10 fois la limite)", color: "#fbbf24" },
  { max: 10, label: "1 à 10 µg/L (jusqu'à 100 fois)", color: "#f97316" },
  { max: Infinity, label: "plus de 10 µg/L (plus de 100 fois)", color: "#f43f5e" },
];
export const chlordClass = (max: number, nq: number) => (nq === 0 || max <= 0 ? 0 : CHLORD_CLASSES.findIndex((c, i) => i > 0 && max <= c.max));
export let ZV_COLOR = "#a3e635";
export const ANTILLES: [number, number, number, number] = [-61.85, 14.38, -60.8, 16.52];

/** Classes de la carte des navires, du moins au plus chargé */
export let NAVIRES_COULEURS = couleursNavires(false);

/** Encres des aplats sur le fond papier, du clair au foncé ; à appeler avant le premier dessin de la carte. */
export function encresTerritoire(papier: boolean) {
  const poser = (cible: string[], c: string[]) => c.forEach((x, i) => (cible[i] = x));
  poser(RAMP, papier ? ["#f4ebd3", "#f1cf8c", "#eda85a", "#dd5a41", "#a3265a", "#3d0b3c"] : RAMP_SOMBRE);
  poser(ARTIF_RAMP, papier ? ["#e3e9d3", "#bcd09c", "#e4cd8c", "#dc9a5e", "#b4533f", "#5a2233"] : ARTIF_SOMBRE);
  (papier ? BIV_PAPIER : BIV_SOMBRE).forEach((l, i) => poser(BIV_COLORS[i], l));
  poser(NIVEAU_COULEURS, MAISON[papier ? "clair" : "sombre"].toits);
  RADON_COLORS[1] = papier ? "rgba(120,110,90,0.10)" : "rgba(148,163,184,0.10)";
  // mêmes couleurs que les rendus (scripts/rendus), qui passent la main à ces couches en approchant
  RADON_COLORS[2] = papier ? "#e39c66" : "#c98a3e";
  RADON_COLORS[3] = papier ? "#a3263f" : "#d2365d";
  NAVIRES_COULEURS = couleursNavires(papier);
  ZV_COLOR = papier ? "#b0852c" : "#d0a24e";
  const qualites = papier ? ["#8d8778", "#c81e3c", "#e0a01c", "#2f9fab", "#1e66b4"] : ["#f4f1ea", "#ff3f62", "#f0b030", "#54dccb", "#3e9bf0"];
  qualites.forEach((c, q) => (BAIGNADE_Q[q].color = c));
  encresPlages(papier);
  (papier ? ["#2391A8", "#D9962B", "#5E2713", "#CFC8B8"] : ["#2E94B4", "#F5B23F", "#F0503A", "#7F8A9C"]).forEach((c, i) => (STEU_ETATS[i].color = c));
  encresMedic(papier);
  (papier
    ? ["#2A2A32", "#A03A24", "#7F95AA", "#1A8F92", "#D9A52E", "#7E46BE", "#E3A39B", "#DD7E42", "#93C400"]
    : ["#7A839A", "#D24E33", "#A5B9CF", "#2CC0BC", "#F2BE3F", "#A06AE6", "#F5C8C2", "#F08E52", "#C6F02C"]
  ).forEach((c, i) => (MINERAIS[i].color = c));
  Object.assign(ALGUES_MILIEUX.plage, papier ? { color: "#8CC22E", crete: "#B4DE45" } : { color: "#9AD43A", crete: "#C4F550" });
  Object.assign(ALGUES_MILIEUX.vasiere, papier ? { color: "#3F8460", crete: "#7DBE86" } : { color: "#3FA87A", crete: "#66D29A" });
  Object.assign(
    RADIO_RAMPE,
    papier
      ? { couleurs: ["#E9B94A", "#E99A36", "#DE6A2C", "#C73A32", "#971D45", "#560F46"], ciel: "#2C79A8", nc: "#8D8778" }
      : { couleurs: ["#FFDF8A", "#FFC24F", "#FF8E3C", "#FF5A45", "#FF3B78", "#F23BC0"], ciel: "#6FC3FF", nc: "#7F8A9C" },
  );
}
// Palette commune aux aplats : nuit → prune → orange → rose → magenta (style sombre et lumineux du site)
const RAMP = ["#1e2a3d", "#4c2a5e", "#8b3a8f", "#d9556b", "#f59e42", "#fde047"];
const RAMP_SOMBRE = [...RAMP];
// Artificialisation : du vert profond (sol vivant) au blanc béton
export const ARTIF_RAMP = ["#0d3b2c", "#1c6b48", "#7f9f52", "#d6b46a", "#e9906a", "#f6efe6"];
const ARTIF_SOMBRE = [...ARTIF_RAMP];
export const RADON_COLORS: Record<1 | 2 | 3, string> = { 1: "rgba(148,163,184,0.10)", 2: "#c08a3e", 3: "#e8457a" };
export const RADON_LABELS: Record<1 | 2 | 3, string> = { 1: "Faible", 2: "Faible, mais failles ou mines", 3: "Significatif" };
export const BAIGNADE_Q: Record<number, { label: string; color: string }> = {
  4: { label: "Excellente", color: "#38bdf8" },
  3: { label: "Bonne", color: "#34d399" },
  2: { label: "Suffisante", color: "#fbbf24" },
  1: { label: "Insuffisante", color: "#f43f5e" },
  0: { label: "Non classée", color: "#94a3b8" },
};

/** Arrondi lisible d'une borne (2 chiffres significatifs). */
function nice(v: number) {
  if (v <= 0) return 0;
  const p = Math.pow(10, Math.floor(Math.log10(v)) - 1);
  return Math.round(v / p) * p;
}

/** Bornes par quantiles (5 classes), arrondies. */
function quantileBreaks(values: number[]): number[] {
  const s = values.filter((v) => v > 0).sort((a, b) => a - b);
  if (!s.length) return [0];
  const q = (f: number) => s[Math.min(s.length - 1, Math.floor(f * s.length))];
  const b = [0.2, 0.4, 0.6, 0.8, 0.95].map((f) => nice(q(f)));
  return [...new Set(b)].filter((x) => x > 0);
}

export type Classes = { breaks: number[]; colors: string[]; byCode: Map<string, number> };

/** Valeur de chaque commune pour l'aplat en cours (kg/km² ou sites/km²). */
export function communeValues(key: TerrKey, d: TerrLayers): Map<string, number> | null {
  const m = new Map<string, number>();
  if (key === "pesticides") {
    if (!d.pesticides) return null;
    for (const [, kgKm2, , , , , coms] of d.pesticides.rows) for (const c of coms) m.set(c, kgKm2);
  } else if (key === "ges") {
    if (!d.ges || isAbsent(d.ges)) return null;
    for (const [c, r] of epciParCommune(d.ges)) if (r[8] > 0) m.set(c, somme(r[7]) / r[8]);
  } else if (key === "casias") {
    if (!d.casias) return null;
    for (const [c, [n, , km2]] of Object.entries(d.casias.v)) m.set(c, km2 > 0 ? n / km2 : 0);
  } else if (isArtif(key)) {
    const a = d.artif;
    if (!a || isAbsent(a)) return null;
    const j = ARTIF_COL[key];
    for (const [c, r] of Object.entries(a.v)) if (r[j] != null) m.set(c, r[j] as number);
  } else if (isLum(key)) {
    const l = d.lumiere;
    if (!l || isAbsent(l)) return null;
    const j = LUM_COL[key];
    for (const [c, r] of Object.entries(l.v)) if (r[j] != null) m.set(c, r[j] as number);
  } else if (key === "radon") {
    if (!d.radon) return null;
    for (const [c, v] of Object.entries(d.radon.v)) m.set(c, v);
  } else if (key === "niveau") {
    if (!d.niveau_vie) return null;
    const j = d.niveau_vie.columns.indexOf("niveau");
    for (const r of [...d.niveau_vie.rows, ...d.niveau_vie.villes]) m.set(String(r[0]), r[j] as number);
  } else return null;
  return m;
}

export function classify(key: TerrKey, vals: Map<string, number>, d: TerrLayers): Classes {
  if (key === "niveau") return { breaks: d.niveau_vie?.bornes ?? [], colors: NIVEAU_COULEURS, byCode: vals };
  if (key === "radon") return { breaks: [1, 2, 3], colors: [RADON_COLORS[1], RADON_COLORS[2], RADON_COLORS[3]], byCode: vals };
  if (key === "lumiere") return { breaks: LUM_BREAKS, colors: LUM_RAMP, byCode: vals };
  if (key === "lumiere-evol") return { breaks: EVOL_BREAKS, colors: EVOL_RAMP, byCode: vals };
  if (key === "lumiere-ext") return { breaks: [0, 1, 2, 3, 4], colors: PRATIQUE.map((p) => p.color), byCode: vals };
  const breaks = quantileBreaks([...vals.values()]);
  return { breaks, colors: (isArtif(key) ? ARTIF_RAMP : RAMP).slice(0, breaks.length + 1), byCode: vals };
}

function classOf(c: Classes, v: number, key: TerrKey) {
  if (key === "radon") return v - 1;
  if (key === "lumiere-ext") return v;
  let j = 0;
  while (j < c.breaks.length && v > c.breaks[j]) j++;
  return j;
}

// ── Carte bivariée : deux mesures réelles par commune, trois classes chacune ──────────────
// Axe horizontal (pression du territoire) : tiers des communes concernées, du moins au plus chargé.
// Axe vertical (eau du robinet) : pire résultat sur un an rapporté à la limite de qualité
// (0 : non détecté ou moins d'un quart de la limite, 1 : d'un quart à la limite, 2 : au-dessus).
export const BIV_COLORS: string[][] = [
  // [eau][territoire]
  ["#28344c", "#6a3a7c", "#c43f93"],
  ["#1d6c8a", "#6e6aa6", "#d66ab6"],
  ["#1fc3e6", "#86bdf0", "#ffd3f7"],
];
const BIV_SOMBRE = BIV_COLORS.map((l) => [...l]);
const BIV_PAPIER = [
  ["#ebe3d8", "#dba6bb", "#b23f78"],
  ["#a7cbd4", "#9e93bb", "#86336f"],
  ["#3594ae", "#4a63a0", "#3a1c5a"],
];
const BIV_EAU: Record<BivKey, { col: string; limit: number; label: string; unit: string }> = {
  "x-pest": { col: "pest_max", limit: 0.5, label: "Pesticides au robinet", unit: "µg/L" },
  "x-no3": { col: "no3_max", limit: 50, label: "Nitrates au robinet", unit: "mg/L" },
  "x-pfas": { col: "pfas_max", limit: 0.1, label: "PFAS au robinet", unit: "µg/L" },
};
export type Biv = {
  key: BivKey;
  x: Map<string, number>;
  y: Map<string, number>;
  xBreaks: [number, number];
  cls: Map<string, [number, number]>;
  counts: number[][];
  xLabel: string;
  xUnit: string;
  yLabel: string;
  yUnit: string;
  yLimit: number;
};

export function bivariate(key: BivKey, d: TerrLayers): Biv | null {
  if (!d.eau) return null;
  const x = new Map<string, number>();
  if (key === "x-pfas") {
    if (!d.casias) return null;
    for (const [c, [n, , km2]] of Object.entries(d.casias.v)) if (km2 > 0) x.set(c, n / km2);
  } else {
    if (!d.pesticides) return null;
    for (const [, kgKm2, , , , , coms] of d.pesticides.rows) for (const c of coms) x.set(c, kgKm2);
  }
  const e = BIV_EAU[key];
  const iC = d.eau.columns.indexOf("code");
  const iV = d.eau.columns.indexOf(e.col);
  const y = new Map<string, number>();
  for (const r of d.eau.rows) {
    const v = r[iV];
    if (typeof v === "number") y.set(String(r[iC]), v);
  }
  // tiers calculés sur les communes qui ont les deux mesures
  const both = [...x.entries()].filter(([c]) => y.has(c)).map(([, v]) => v).sort((a, b) => a - b);
  if (!both.length) return null;
  const xBreaks: [number, number] = [both[Math.floor(both.length / 3)], both[Math.floor((2 * both.length) / 3)]];
  const cls = new Map<string, [number, number]>();
  const counts = [0, 1, 2].map(() => [0, 0, 0]);
  for (const [c, xv] of x) {
    const yv = y.get(c);
    if (yv == null) continue;
    const cx = xv <= xBreaks[0] ? 0 : xv <= xBreaks[1] ? 1 : 2;
    const ratio = yv / e.limit;
    const cy = ratio <= 0.25 ? 0 : ratio <= 1 ? 1 : 2;
    cls.set(c, [cx, cy]);
    counts[cy][cx]++;
  }
  return {
    key,
    x,
    y,
    xBreaks,
    cls,
    counts,
    xLabel: key === "x-pfas" ? "Anciens sites industriels" : "Pesticides achetés",
    xUnit: key === "x-pfas" ? "sites/km²" : "kg/km²",
    yLabel: e.label,
    yUnit: e.unit,
    yLimit: e.limit,
  };
}

export function bivExprs(b: Biv): [unknown, unknown] {
  const groups = new Map<string, string[]>();
  for (const [code, [cx, cy]] of b.cls) {
    const col = BIV_COLORS[cy][cx];
    const g = groups.get(col);
    if (g) g.push(code);
    else groups.set(col, [code]);
  }
  return exprs([...groups.values()], [...groups.keys()]);
}

/** Code INSEE d'un identifiant des tuiles communales du site (200004 → 2A004). */
export const comCode = (id: number) => {
  const s = String(id);
  return s.length === 6 ? (s.startsWith("200") ? "2A" : "2B") + s.slice(3) : s.padStart(5, "0");
};

/** Expressions MapLibre : couleur de chaque commune selon sa classe, par identifiant numérique
 * (tuiles du site) et par code INSEE en propriété (tuiles IGN). */
export function fillExprs(key: TerrKey, c: Classes): [unknown, unknown] {
  const groups: string[][] = c.colors.map(() => []);
  for (const [code, v] of c.byCode) groups[classOf(c, v, key)]?.push(code);
  return exprs(groups, c.colors);
}
const exprs = (groupes: string[][], couleurs: string[]): [unknown, unknown] => [couleurCommune(groupes, couleurs, SANS_VALEUR, "id"), couleurCommune(groupes, couleurs, SANS_VALEUR, "code_insee")];
const SANS_VALEUR = "rgba(255,255,255,0.03)";

export const fmtN = (v: number, d = 0) => v.toLocaleString("fr-FR", { maximumFractionDigits: d });
export const fmtKg = (kg: number) => (kg >= 1000 ? `${fmtN(kg / 1000, kg >= 100000 ? 0 : 1)} t` : `${fmtN(kg)} kg`);
export const esc = (s: string) => s.replace(/[&<>"]/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[ch]!);

/** Légende de l'aplat en cours. */
/** Légende courte d'une carte à plat, du plus faible au plus fort, pour le cartouche posé sur la carte. */
export function paliersAPlat(key: (typeof EN_VOLUME)[number], d: TerrLayers): { couleur: string; mot: string; seuil: string }[] | null {
  if (key === "radon") return ([1, 2, 3] as const).map((k) => ({ couleur: RADON_COLORS[k], mot: ["faible", "faible, mais failles", "significatif"][k - 1], seuil: "" }));
  if (key === "baignade") return [0, 1, 2, 3, 4].map((q) => ({ couleur: BAIGNADE_Q[q].color, mot: ["à classer", "insuf\u00adfisante", "suffisante", "bonne", "excellente"][q], seuil: "" }));
  if (key === "littoral") return ROCCH_CLASSES.slice(0, 5).map((k, i) => ({ couleur: k.color, mot: "", seuil: i ? `${Math.round(ROCCH_CLASSES[i - 1].max * 100)} %` : "" }));
  if (key === "plages") return PLAGES_CLASSES.slice(1).map((c, i) => ({ couleur: c.color, mot: "", seuil: i ? PLAGES_CLASSES[i].max.toLocaleString("fr-FR") : "" }));
  if (key === "steu") return STEU_ETATS.map((e) => ({ couleur: e.color, mot: e.mot, seuil: "" }));
  if (key === "navires") return NAVIRES_COULEURS.map((couleur, i) => ({ couleur, mot: "", seuil: i ? fmtN(SEUILS_NAVIRES[i - 1], 1) : "" }));
  if (key === "medicaments") return paliersMedic();
  if (key === "mines") return MINERAIS.map((m) => ({ couleur: m.color, mot: m.mot, seuil: "" }));
  if (key === "algues") return Object.values(ALGUES_MILIEUX).map((m) => ({ couleur: m.color, mot: m.mot, seuil: "" }));
  if (key === "radio") return RADIO_RAMPE.couleurs.map((couleur, i) => ({ couleur, mot: ["sol", "", "", "", "", "fort"][i], seuil: i ? String(RADIO_RAMPE.seuils[i]) : "" }));
  if (key === "nitrates") return [{ couleur: ZV_COLOR, mot: "zone vulnérable", seuil: "" }];
  if (key === "niveau") return NIVEAU_COULEURS.map((couleur, k) => ({ couleur, mot: NIVEAU_MOTS[k], seuil: "" }));
  const v = communeValues(key, d);
  const c = v && classify(key, v, d);
  return c && c.colors.map((couleur, i) => ({ couleur, mot: "", seuil: i ? fmtN(c.breaks[i - 1], key === "artif" ? 2 : 0) : "" }));
}

export function legend(key: TerrKey, c: Classes | null): { color: string; label: string }[] {
  if (key === "chlordecone") return [...CHLORD_CLASSES].reverse().map((k) => ({ color: k.color, label: k.label }));
  if (key === "nitrates") return [{ color: ZV_COLOR, label: "zone vulnérable (délimitation en vigueur)" }];
  if (key === "littoral") return [...ROCCH_CLASSES.map((k) => ({ color: k.color, label: k.label })).reverse(), { color: ROCCH_NC, label: "cadmium et plomb non mesurés ou non comparables" }];
  if (key === "plages") return [...PLAGES_CLASSES].reverse().map((c) => ({ color: c.color, label: c.label }));
  if (key === "steu") return STEU_ETATS.map((e) => ({ color: e.color, label: e.label }));
  if (key === "navires") {
    const s = SEUILS_NAVIRES.map((v) => fmtN(v, 1));
    return NAVIRES_COULEURS.map((color, i) => ({ color, label: i === 0 ? `moins de ${s[0]} t par km²` : i === s.length ? `plus de ${s[i - 1]} t par km²` : `${s[i - 1]} à ${s[i]} t par km²` })).reverse();
  }
  if (key === "mines") return MINERAIS.map((m) => ({ color: m.color, label: m.label }));
  if (isMetal(key) || isEvolution(key)) return [];
  if (key === "algues") return Object.values(ALGUES_MILIEUX).map((m) => ({ color: m.color, label: m.label }));
  if (key === "radio") {
    const du = RADIO_RAMPE.seuils.map((s, i) => ({ color: RADIO_RAMPE.couleurs[i], label: i ? `${s} nSv/h venus du sol` : "presque rien venu du sol" }));
    return [...du.reverse(), { color: RADIO_RAMPE.ciel, label: "part du ciel, estimée (en volume)" }, { color: RADIO_RAMPE.nc, label: "balise non comparable aux autres" }];
  }
  if (isBruit(key)) return bruitClasses(key).map((c) => ({ color: c.color, label: c.label })).reverse();
  if (key === "medicaments") return [5, 4, 3, 2, 1, 0, 6].map((i) => ({ color: MEDIC_CLASSES[i].color, label: MEDIC_CLASSES[i].label }));
  if (key === "radon") return ([3, 2, 1] as const).map((k) => ({ color: RADON_COLORS[k], label: `${k} · ${RADON_LABELS[k]}` }));
  if (key === "baignade") return [4, 3, 2, 1, 0].map((q) => ({ color: BAIGNADE_Q[q].color, label: BAIGNADE_Q[q].label }));
  if (key === "lumiere-ext") return PRATIQUE.map((p) => ({ color: p.color, label: p.label }));
  if (key === "niveau") return c ? NIVEAU_COULEURS.map((color, k) => ({ color, label: `${NIVEAU_MOTS[k]} : ${niveauBornes({ bornes: c.breaks }, k)}` })) : [];
  if (key === "lumiere-evol")
    return EVOL_RAMP.map((color, j) => ({
      color,
      label: j === 0 ? `moins de ${EVOL_BREAKS[0]} %` : j === EVOL_BREAKS.length ? `plus de +${EVOL_BREAKS[j - 1]} %` : `${EVOL_BREAKS[j - 1] > 0 ? "+" : ""}${EVOL_BREAKS[j - 1]} à ${EVOL_BREAKS[j] > 0 ? "+" : ""}${EVOL_BREAKS[j]} %`,
    })).reverse();
  if (key === "lumiere")
    return LUM_RAMP.map((color, j) => ({
      color,
      label: j === 0 ? `ciel noir, moins de ${fmtN(LUM_BREAKS[0], 2)}` : j === LUM_BREAKS.length ? `halo urbain, plus de ${fmtN(LUM_BREAKS[j - 1])} nW/cm²/sr` : `${fmtN(LUM_BREAKS[j - 1], 2)} à ${fmtN(LUM_BREAKS[j], 2)}`,
    })).reverse();
  if (!c) return [];
  const unit = key === "ges" ? "t/km²" : key === "pesticides" ? "kg/km²" : isArtif(key) ? "% de la commune" : "sites/km²";
  const d = key === "pesticides" || key === "ges" ? 0 : key === "artif" ? 2 : isArtif(key) ? 1 : 2;
  return c.colors
    .map((color, j) => ({
      color,
      label: j === 0 ? `jusqu'à ${fmtN(c.breaks[0], d)} ${unit}` : j === c.breaks.length ? `plus de ${fmtN(c.breaks[j - 1], d)} ${unit}` : `${fmtN(c.breaks[j - 1], d)} à ${fmtN(c.breaks[j], d)} ${unit}`,
    }))
    .reverse();
}
