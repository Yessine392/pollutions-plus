// Constantes et types de l'indice Pollutions+ (version 2), utilisables côté client.
// Méthode complète : /methode/indice. Chaque note compare une mesure à un seuil sanitaire ou réglementaire
// absolu ; aucune note ne dépend du rang de la commune parmi les autres.

export const INDICE_VERSION = 2.1;
export const METHODE_URL = "/methode/indice";

export type Grade = "A" | "B" | "C" | "D" | "E";
export const GRADES: Grade[] = ["A", "B", "C", "D", "E"];
export const GRADE_COLORS: Record<Grade, string> = {
  A: "#2dd4bf",
  B: "#38bdf8",
  C: "#fbbf24",
  D: "#fb923c",
  E: "#f43f5e",
};

/** Domaines notés : ce qui entre dans le corps, mesuré, comparé à un seuil absolu. */
export type DomainKey = "eau" | "air";
export const DOMAINS: Record<DomainKey, { label: string; court: string; how: string; paliers: Record<Grade, string> }> = {
  eau: {
    label: "Eau du robinet",
    court: "Eau",
    how: "Contrôle sanitaire des ARS sur 12 mois : PFAS (somme de 20), nitrates, total des pesticides. Chaque paramètre est rapporté à sa limite de qualité ; la note est celle du paramètre le plus défavorable. Elle ne dépasse pas D quand l'ARS a relevé au moins deux non-conformités et plus de 5 % des prélèvements, tous paramètres confondus.",
    paliers: {
      A: "Toujours sous le quart de la limite (ou rien de détecté)",
      B: "Toujours sous la moitié de la limite",
      C: "Conforme : toujours sous la limite",
      D: "Limite dépassée dans l'année mais conforme à la dernière analyse, ou plus de 5 % de non-conformités selon l'ARS",
      E: "Dernière analyse au-dessus de la limite",
    },
  },
  air: {
    label: "Air extérieur",
    court: "Air",
    how: "Moyenne annuelle mesurée par la station de fond la plus proche (10 km en ville, 25 km pour une station rurale) : dioxyde d'azote, particules fines PM2,5 et PM10. Paliers de l'OMS (2021) et des valeurs limites européennes ; la note est celle du polluant le plus défavorable.",
    paliers: {
      A: "Recommandation de l'OMS respectée (NO₂ 10, PM2,5 5, PM10 15 µg/m³)",
      B: "Sous les valeurs limites européennes de 2030 (NO₂ 20, PM2,5 10, PM10 20)",
      C: "Sous les cibles intermédiaires de l'OMS (NO₂ 30, PM2,5 15, PM10 30)",
      D: "Sous les valeurs limites actuelles (NO₂ 40, PM2,5 25, PM10 40)",
      E: "Au-dessus d'une valeur limite réglementaire actuelle",
    },
  },
};
export const DOMAIN_KEYS = Object.keys(DOMAINS) as DomainKey[];

/** Repères de contexte : affichés en clair, sans lettre, et hors de la note (pas une mesure d'exposition). */
export type ContexteKey = "radon" | "riviere" | "industrie" | "sols";
export const CONTEXTES: Record<ContexteKey, { label: string; how: string }> = {
  radon: {
    label: "Radon",
    how: "Potentiel radon de la commune (IRSN, catégories 1 à 3). Il dépend du sous-sol ; l'exposition réelle dépend du logement et seule une mesure chez soi la donne.",
  },
  riviere: {
    label: "Rivière proche",
    how: "Station de surveillance la plus proche (15 km au plus), pire valeur sur 24 mois rapportée au repère (nitrates 50 mg/L, glyphosate et AMPA 0,1 µg/L). État du milieu, pas de l'eau bue.",
  },
  industrie: {
    label: "Industrie",
    how: "Sites déclarant des rejets polluants (registre IREP) à moins de 10 km, et sites Seveso seuil haut à moins de 5 km. La présence d'une source n'est pas une mesure d'exposition.",
  },
  sols: {
    label: "Sols pollués",
    how: "Sites et sols pollués recensés par l'État (ex-BASOL) à moins de 3 km, et secteurs d'information sur les sols (SIS) dans la commune.",
  },
};
export const CONTEXTE_KEYS = Object.keys(CONTEXTES) as ContexteKey[];

/** Un paramètre mesuré (PFAS, NO₂…) : valeur, seuil de référence, palier. */
export type Parametre = {
  cle: string;
  label: string;
  valeur: number;
  unite: string;
  grade: Grade;
  /** Position continue de 0 (A, valeur nulle) à 5 (E au-delà du double du seuil) */
  niveau: number;
  /** Seuil qui fait passer en E (limite de qualité ou valeur limite actuelle) */
  seuil: number;
  source: string;
};
export type Note = { grade: Grade; niveau: number; detail: string; parametres: Parametre[] } | null;
export type Contexte = { statut: string; detail: string; vigilance: boolean } | null;

export type Indice = {
  version: number;
  code: string;
  nom: string;
  dep: string;
  lon: number;
  lat: number;
  notes: Record<DomainKey, Note>;
  contexte: Record<ContexteKey, Contexte>;
  /** 0 à 100, 100 = le moins exposé. Suit la note du domaine le plus défavorable (A 81-100, B 61-80, C 41-60, D 21-40, E 0-20). */
  score: number;
  grade: Grade;
  /** true si l'air et les trois paramètres de l'eau sont mesurés ; sinon la note est provisoire (elle ne peut que se dégrader) */
  complet: boolean;
  mesures: DomainKey[];
  manquants: DomainKey[];
  /** Paramètres de l'eau du robinet sans analyse publiée pour la commune sur 12 mois (vide si l'eau n'est pas mesurée du tout) */
  nonAnalyses: ("pfas" | "no3" | "pest")[];
  /** Domaine qui fixe la note */
  determinant: DomainKey;
  /** Part des communes dont le score est strictement meilleur (0 à 1). Donné pour l'API, plus affiché. */
  rang: number;
  nInd: number; // sites industriels déclarants à moins de 10 km
  nSols: number; // sites pollués à moins de 3 km
};

// ---------------------------------------------------------------------------
// Paliers absolus

/** Bornes hautes des paliers A à D ; au-delà de la dernière, E. Niveau continu : palier + position dans le palier. */
function ladder(v: number, bounds: [number, number, number, number], eRef: number): { grade: Grade; niveau: number } {
  const edges = [0, ...bounds];
  for (let i = 0; i < 4; i++)
    if (v <= edges[i + 1]) return { grade: GRADES[i], niveau: i + Math.min(0.999, Math.max(0, (v - edges[i]) / (edges[i + 1] - edges[i]))) };
  return { grade: "E", niveau: 4 + Math.min(0.999, (v - eRef) / eRef) };
}

/** Eau du robinet : A ≤ ¼ de la limite, B ≤ ½, C ≤ limite, D dépassement dans l'année mais dernière analyse conforme, E dernière analyse non conforme. */
export function eauPalier(max: number, last: number, limit: number): { grade: Grade; niveau: number } {
  const r = max / limit;
  const rl = last / limit;
  if (r <= 1) return ladder(r, [0.25, 0.5, 1, 1], 1);
  if (rl <= 1) return { grade: "D", niveau: 3 + Math.min(0.999, r - 1) };
  return { grade: "E", niveau: 4 + Math.min(0.999, rl - 1) };
}

/** Au-delà de ce taux de non-conformités (bactéries et chimie, conclusions de l'ARS), l'eau ne peut pas avoir mieux que D. */
export const NC_PLAFOND = 0.05;
/** Et il en faut au moins deux : dans un village peu contrôlé, un seul prélèvement dépasse déjà 5 %. */
export const NC_MIN = 2;

/** Niveau plancher imposé par les non-conformités : null si le taux reste sous le seuil ou si l'écart est isolé, sinon dans la bande D, d'autant plus bas que le taux est élevé. */
export function niveauNonConforme(nc: number, n: number): number | null {
  const taux = n > 0 ? nc / n : 0;
  return nc >= NC_MIN && taux > NC_PLAFOND ? 3 + Math.min(0.999, taux - NC_PLAFOND) : null;
}

/** Air, moyenne annuelle en µg/m³ : A ≤ OMS 2021, B ≤ valeur limite UE 2030, C ≤ cible intermédiaire OMS, D ≤ valeur limite actuelle, E au-delà. */
export const AIR_SEUILS = {
  no2: { label: "NO₂", bounds: [10, 20, 30, 40] as [number, number, number, number] },
  pm25: { label: "PM2,5", bounds: [5, 10, 15, 25] as [number, number, number, number] },
  pm10: { label: "PM10", bounds: [15, 20, 30, 40] as [number, number, number, number] },
};
export type AirSeuilKey = keyof typeof AIR_SEUILS;
export function airPalier(k: AirSeuilKey, v: number) {
  const b = AIR_SEUILS[k].bounds;
  return ladder(v, b, b[3]);
}

/** Score sur 100 qui suit exactement la lettre : A 81-100, B 61-80, C 41-60, D 21-40, E 0-20. */
export function niveauScore(niveau: number) {
  const band = Math.min(4, Math.floor(niveau));
  const frac = niveau - band;
  return Math.max(0, 100 - band * 20 - Math.min(19, Math.floor(frac * 20)) - (band === 4 && frac >= 0.95 ? 1 : 0));
}


export function scoreGrade(s: number): Grade {
  if (s > 80) return "A";
  if (s > 60) return "B";
  if (s > 40) return "C";
  if (s > 20) return "D";
  return "E";
}

const PARAM_EAU = { pfas: "PFAS", no3: "nitrates", pest: "pesticides" } as const;

/** Phrase courte sur la couverture : « Eau du robinet et air mesurés » ou « Note provisoire : air non mesuré près de la commune ; … ». */
export function couverture(x: Pick<Indice, "complet" | "manquants" | "nonAnalyses">) {
  if (x.complet) return "Eau du robinet et air mesurés";
  const trous: string[] = [];
  if (x.manquants.length)
    trous.push(`${x.manquants.map((k) => DOMAINS[k].label.toLowerCase()).join(" et ")} non mesuré${x.manquants.length > 1 ? "s" : ""} près de la commune`);
  if (x.nonAnalyses.length) trous.push(`pas d'analyse de ${x.nonAnalyses.map((k) => PARAM_EAU[k]).join(" ni de ")} publiée pour l'eau`);
  return `Note provisoire : ${trous.join(" ; ")}`;
}
