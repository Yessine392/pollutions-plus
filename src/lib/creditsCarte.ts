// Sources à créditer sur la carte principale selon ce qu'elle montre : la vue, les couches superposées et les
// options. Les conditions de réutilisation demandent la mention à côté de la donnée, pas seulement sur /licences.
import type { SourceId } from "./sources.ts";
import type { TerrKey } from "./territoire.ts";

export type VueCreditee = {
  modes: ("air" | "eau" | "rivieres" | "industrie" | "territoire")[];
  /** Champ satellite de NO₂ à la place du modèle */
  sat: boolean;
  /** Indice ATMO officiel en jetons */
  atmo: boolean;
  /** Ammoniac agricole en bâche gonflée */
  nh3?: boolean;
  /** Azote déposé sur les bois, en lichens */
  azote?: boolean;
  /** Feux de forêt, fumée calculée et particules mesurées */
  feux?: boolean;
  /** Mer de brume : son relief vient des tuiles d'altitude, quel que soit le fond */
  brume?: boolean;
  waterKey: string;
  nappes: boolean;
  /** Nappes dans leurs contours officiels */
  nappesNommees?: boolean;
  /** Rivières qui s'écoulent (tracé HydroRIVERS) ou grands fleuves (tracé Natural Earth) */
  trace: "reseau" | "fleuves" | null;
  terrKey: TerrKey;
  sols: boolean;
  datacenters: boolean;
  seveso: boolean;
  accidents: boolean;
  plastique: boolean;
  /** Décharges et incinérateurs, seuls sur la carte : les autres sites de la vue Industrie sont masqués */
  dechets?: boolean;
  /** Vannes ou poids des usines, seuls sur la carte eux aussi */
  usines?: "vannes" | "poids" | null;
  parcs: boolean;
  /** Le relief calculé pour le site est sous les données (fonds papier, sombre et clair) */
  relief: boolean;
};

const EAU_HUBEAU = ["pfas", "no3", "pest"];

export const SOURCES_TERRITOIRE: Record<TerrKey, SourceId[]> = {
  pesticides: ["pesticides", "codesPostaux"],
  casias: ["casias", "sis"],
  radon: ["radon"],
  baignade: ["baignade", "baignadeReleves"],
  nitrates: ["zonesNitrates"],
  chlordecone: ["rivieres", "nappes", "eau"],
  littoral: ["rocch"],
  plages: ["plages"],
  ges: ["ges"],
  steu: ["steu"],
  navires: ["navires"],
  radio: ["radio"],
  medicaments: ["rivieres"],
  mines: ["camino", "ddie", "mimausa"],
  niveau: ["niveauVie", "airCommunes", "seveso"],
  evolution: ["rivieres"],
  "evolution-nap": ["nappes"],
  metaux: ["metaux"],
  "metaux-pb": ["metaux"],
  "metaux-cd": ["metaux"],
  "metaux-hg": ["metaux"],
  "metaux-as": ["metaux"],
  "metaux-zn": ["metaux"],
  "metaux-ni": ["metaux"],
  "metaux-cr": ["metaux"],
  algues: ["algues", "alguesGrille", "rivieres", "reseau"],
  bruit: ["bruit"],
  "bruit-rail": ["bruit"],
  "bruit-nuit": ["bruit"],
  "bruit-rail-nuit": ["bruit"],
  artif: ["artif"],
  "artif-ocs": ["ocsge"],
  "artif-imp": ["ocsge"],
  lumiere: ["lumiere"],
  "lumiere-evol": ["lumiere"],
  "lumiere-ext": ["lumiere"],
  "x-pest": ["pesticides", "codesPostaux", "eau"],
  "x-no3": ["pesticides", "codesPostaux", "eau"],
  "x-pfas": ["casias", "eau"],
};

export function sourcesCarte(v: VueCreditee): SourceId[] {
  const s: SourceId[] = [];
  for (const m of v.modes) {
    if (m === "air") s.push(...(v.sat ? (["no2_sat"] as const) : v.atmo ? (["atmo"] as const) : v.nh3 ? (["ammoniac"] as const) : v.azote ? (["azote", "azoteStations", "corine"] as const) : v.feux ? (["feux", "fumee", "stations"] as const) : (["air", "stations"] as const)));
    else if (m === "eau") s.push(EAU_HUBEAU.includes(v.waterKey) ? "eau" : "sise");
    else if (m === "rivieres") {
      s.push(v.nappes ? "nappes" : "rivieres");
      if (v.nappes && v.nappesNommees) s.push("contoursNappes");
      if (!v.nappes && v.trace) s.push(v.trace === "reseau" ? "reseau" : "traceFleuves");
    } else if (m === "industrie" && v.dechets) s.push("dechets");
    else if (m === "industrie" && v.usines) s.push("industrie", ...(v.usines === "vannes" ? (["reseau"] as const) : []));
    else if (m === "industrie") {
      s.push("industrie");
      if (v.sols) s.push("sols");
      if (v.datacenters) s.push("datacenters");
      if (v.seveso) s.push("seveso");
      if (v.plastique) s.push("seveso");
      if (v.accidents) s.push("accidents");
    } else s.push(...SOURCES_TERRITOIRE[v.terrKey]);
  }
  if (v.parcs) s.push("parcs");
  s.push("contours");
  if (v.relief || v.brume) s.push("relief");
  if (v.brume) s.push("reliefPres");
  return [...new Set(s)];
}
