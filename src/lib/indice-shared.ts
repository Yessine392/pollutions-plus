// Constantes et types de l'indice Pollutions+, utilisables côté client.

export type Grade = "A" | "B" | "C" | "D" | "E";
export const GRADES: Grade[] = ["A", "B", "C", "D", "E"];
export const GRADE_POINTS: Record<Grade, number> = { A: 100, B: 75, C: 50, D: 25, E: 0 };
export const GRADE_COLORS: Record<Grade, string> = {
  A: "#2dd4bf",
  B: "#38bdf8",
  C: "#fbbf24",
  D: "#fb923c",
  E: "#f43f5e",
};

export type DomainKey = "eau" | "riviere" | "air" | "industrie" | "sols";
export const DOMAINS: Record<DomainKey, { label: string; how: string }> = {
  eau: {
    label: "Eau du robinet",
    how: "Pire valeur sur 12 mois rapportée à la limite légale (PFAS, nitrates, pesticides). A : moins du quart de la limite ; B : moins de la moitié ; C : sous la limite ; D : jusqu'à 2 fois la limite ; E : au-delà.",
  },
  riviere: {
    label: "Rivière proche",
    how: "Station de surveillance la plus proche (15 km au plus), pire valeur sur 24 mois rapportée au repère (nitrates 50 mg/L, glyphosate et AMPA 0,1 µg/L). Mêmes paliers que l'eau du robinet.",
  },
  air: {
    label: "Air (NO₂ satellite)",
    how: "Dioxyde d'azote mesuré par le satellite Sentinel-5P sur 30 jours, au-dessus de la commune. Rang parmi toutes les communes : A pour les 20 % les moins chargées, E pour les 20 % les plus chargées.",
  },
  industrie: {
    label: "Industrie",
    how: "Nombre de sites déclarant des rejets polluants (registre IREP) à moins de 10 km. Rang parmi toutes les communes, par cinquièmes.",
  },
  sols: {
    label: "Sols pollués",
    how: "Nombre de sites et sols pollués recensés par l'État (ex-BASOL) à moins de 3 km. Rang parmi toutes les communes, par cinquièmes.",
  },
};
export const DOMAIN_KEYS = Object.keys(DOMAINS) as DomainKey[];

export type Note = { grade: Grade; detail: string } | null;
export type Indice = {
  code: string;
  nom: string;
  dep: string;
  lon: number;
  lat: number;
  notes: Record<DomainKey, Note>;
  score: number; // 0 à 100, 100 = le moins exposé
  grade: Grade;
  rang: number;
  nInd: number; // sites industriels déclarants à moins de 10 km
  nSols: number; // sites pollués à moins de 3 km // part des communes qui ont un meilleur score (0 à 1) : 0,9 = plus exposée que 90 % des communes
};

