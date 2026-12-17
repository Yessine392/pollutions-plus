// Définitions partagées : polluants de l'air, paramètres de l'eau, seuils et palettes.

export type AirKey = "pm2_5" | "pm10" | "nitrogen_dioxide" | "ozone";

export const AIR: Record<
  AirKey,
  { label: string; short: string; who: number; whoLabel: string; bands: number[]; blurb: string }
> = {
  pm2_5: {
    label: "Particules fines PM2,5",
    short: "PM2,5",
    who: 15,
    whoLabel: "Valeur guide OMS : 15 µg/m³ sur 24 h",
    bands: [0, 4, 8, 15, 30, 60, 120],
    blurb: "Assez fines pour passer dans le sang. Premier facteur environnemental de mortalité en France.",
  },
  pm10: {
    label: "Particules PM10",
    short: "PM10",
    who: 45,
    whoLabel: "Valeur guide OMS : 45 µg/m³ sur 24 h",
    bands: [0, 10, 20, 45, 90, 180, 360],
    blurb: "Chauffage au bois, trafic, chantiers, épandages : elles irritent les voies respiratoires.",
  },
  nitrogen_dioxide: {
    label: "Dioxyde d'azote NO₂",
    short: "NO₂",
    who: 25,
    whoLabel: "Valeur guide OMS : 25 µg/m³ sur 24 h",
    bands: [0, 6, 12, 25, 50, 100, 200],
    blurb: "La signature du trafic routier. Il dessine les autoroutes et les grandes villes.",
  },
  ozone: {
    label: "Ozone O₃",
    short: "O₃",
    who: 100,
    whoLabel: "Valeur guide OMS : 100 µg/m³ sur 8 h",
    bands: [0, 30, 60, 100, 140, 180, 240],
    blurb: "Polluant de l'été, formé au soleil à partir des gaz d'échappement et industriels.",
  },
};

// Palette continue sur fond sombre, bornes relatives à la valeur guide OMS
// (¼, ½, 1, 2, 4, 8 fois la valeur guide) : bleu nuit → turquoise → jaune → orange → rouge → magenta
export const AIR_COLORS: [number, number, number][] = [
  [30, 70, 140],
  [30, 150, 190],
  [60, 210, 170],
  [245, 220, 80],
  [255, 140, 50],
  [235, 45, 75],
  [190, 40, 190],
];

export function airColor(key: AirKey, v: number): [number, number, number] {
  const b = AIR[key].bands;
  if (!(v > 0)) return AIR_COLORS[0];
  for (let i = 0; i < b.length - 1; i++) {
    if (v <= b[i + 1]) {
      const t = (v - b[i]) / (b[i + 1] - b[i]);
      const c0 = AIR_COLORS[i];
      const c1 = AIR_COLORS[i + 1];
      return [0, 1, 2].map((k) => Math.round(c0[k] + (c1[k] - c0[k]) * t)) as [number, number, number];
    }
  }
  return AIR_COLORS[AIR_COLORS.length - 1];
}

export type WaterKey = "pfas" | "no3" | "pest";

export const WATER: Record<
  WaterKey,
  { label: string; short: string; code: string; unit: string; limit: number; blurb: string }
> = {
  pfas: {
    label: "PFAS : polluants éternels",
    short: "PFAS",
    code: "8847",
    unit: "µg/L",
    limit: 0.1,
    blurb:
      "Somme de 20 PFAS. Indestructibles, ils s'accumulent dans le corps. Depuis janvier 2026, l'eau du robinet ne doit pas dépasser 0,1 µg/L.",
  },
  no3: {
    label: "Nitrates",
    short: "Nitrates",
    code: "1340",
    unit: "mg/L",
    limit: 50,
    blurb: "Héritage de l'agriculture intensive (engrais, lisiers). Limite de qualité : 50 mg/L.",
  },
  pest: {
    label: "Pesticides (total)",
    short: "Pesticides",
    code: "6276",
    unit: "µg/L",
    limit: 0.5,
    blurb: "Total des pesticides et métabolites analysés. Limite de qualité : 0,5 µg/L.",
  },
};

// Couleurs de l'eau selon le ratio valeur / limite
export const WATER_STEPS = [
  { max: 0, color: "#3b5068", label: "Non détecté" },
  { max: 0.5, color: "#38bdf8", label: "Moins de la moitié de la limite" },
  { max: 1, color: "#fbbf24", label: "Proche de la limite" },
  { max: Infinity, color: "#f43f5e", label: "Au-dessus de la limite" },
];

export function waterColor(ratio: number | null): string {
  if (ratio == null || !(ratio > 0)) return WATER_STEPS[0].color;
  for (const s of WATER_STEPS) if (ratio <= s.max) return s.color;
  return WATER_STEPS[3].color;
}

// Codes INSEE des arrondissements → commune (Hub'Eau utilise la commune entière)
export function normalizeCommune(code: string): string {
  if (/^751\d\d$/.test(code)) return "75056";
  if (/^6938\d$/.test(code)) return "69123";
  if (/^132\d\d$/.test(code)) return "13055";
  return code;
}

export const fmt = (v: number | null | undefined, digits = 2) =>
  v == null ? "–" : v.toLocaleString("fr-FR", { maximumFractionDigits: digits });
