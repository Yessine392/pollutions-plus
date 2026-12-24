// Définitions partagées : polluants de l'air, paramètres de l'eau, seuils et palettes.

export type AirKey =
  | "pm2_5"
  | "pm10"
  | "nitrogen_dioxide"
  | "ozone"
  | "alder_pollen"
  | "birch_pollen"
  | "grass_pollen"
  | "olive_pollen"
  | "mugwort_pollen"
  | "ragweed_pollen";

export const AIR: Record<
  AirKey,
  { label: string; short: string; who: number; whoLabel: string; bands: number[]; blurb: string; pollen?: boolean }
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
  // Pollens (prévision CAMS, grains/m³). Repère : seuil d'exposition élevée de l'indice pollen d'Atmo France (2025).
  alder_pollen: pollen("Pollen d'aulne", "Aulne", 100, "Premier pollen de l'année, dès janvier dans le Sud. Il prépare le terrain aux allergies au bouleau."),
  birch_pollen: pollen("Pollen de bouleau", "Bouleau", 100, "Le grand allergène du printemps dans la moitié nord, de fin mars à mai."),
  grass_pollen: pollen("Pollen de graminées", "Graminées", 50, "Le rhume des foins : de mai à juillet, partout en France."),
  olive_pollen: pollen("Pollen d'olivier", "Olivier", 200, "Allergène du pourtour méditerranéen, en mai et juin."),
  mugwort_pollen: pollen("Pollen d'armoise", "Armoise", 50, "Herbacée des friches et des bords de route, en fin d'été."),
  ragweed_pollen: pollen("Pollen d'ambroisie", "Ambroisie", 50, "Plante invasive très allergisante, d'août à octobre, surtout en vallée du Rhône."),
};

function pollen(label: string, short: string, seuil: number, blurb: string) {
  return {
    label,
    short,
    who: seuil,
    whoLabel: `Exposition élevée à partir de ${seuil} grains/m³ (indice pollen Atmo France)`,
    bands: [0, seuil / 4, seuil / 2, seuil, seuil * 2, seuil * 4, seuil * 8],
    blurb,
    pollen: true,
  };
}

/** Polluants de l'air (false) ou pollens (true). */
export const airKeys = (pollens: boolean) => (Object.keys(AIR) as AirKey[]).filter((k) => !!AIR[k].pollen === pollens);
export const airUnit = (k: AirKey) => (AIR[k].pollen ? "grains/m³" : "µg/m³");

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

/** Paramètres réglementés du fichier eau.json (Hub'Eau) : PFAS, nitrates, pesticides. */
export type WaterKey = "pfas" | "no3" | "pest";
/** Couches de la vue Robinet : les trois paramètres réglementés et le TFA (sise.json). */
export type EauKey = WaterKey | "tfa";
export const eauKeys: EauKey[] = ["pfas", "no3", "pest", "tfa"];

export type WaterDef = { label: string; short: string; code: string; unit: string; limit: number; blurb: string; repere?: string };

export const WATER: Record<WaterKey, WaterDef> = {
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

/** Couches de la vue Robinet : les trois paramètres réglementés et le TFA. Le TFA vient du contrôle
 * sanitaire complet (sise.json, scripts/build_sise.py), pas d'eau.json : il n'est pas dans WATER, que
 * les fiches et l'API parcourent. Pas de limite réglementaire : « limit » est le repère indicatif du
 * RIVM néerlandais, signalé comme tel (repere). */
export const EAU: Record<EauKey, WaterDef> = {
  ...WATER,
  tfa: {
    label: "TFA : le plus petit des PFAS",
    short: "TFA",
    code: "8858",
    unit: "µg/L",
    limit: 2.2,
    repere: "Repère indicatif néerlandais (RIVM) : 2,2 µg/L. La France n'a pas de limite légale : elle s'appuie sur la valeur sanitaire allemande de 60 µg/L et vise moins de 10 µg/L. Recherche obligatoire à partir de janvier 2027.",
    blurb:
      "Acide trifluoroacétique, produit de dégradation de pesticides fluorés et de gaz réfrigérants. Hors de la somme des 20 PFAS, il est pourtant le plus répandu. En juin 2026, le comité des risques de l'Agence européenne des produits chimiques a recommandé de le classer toxique pour la reproduction.",
  },
};
export const waterLimitLabel = (k: EauKey) => (EAU[k].repere ? "repère" : "limite");
/** « la limite » ou « le repère », « de la limite » ou « du repère », « à la limite » ou « au repère ». */
export const waterLa = (k: EauKey) => (EAU[k].repere ? "le repère" : "la limite");
export const waterDe = (k: EauKey) => (EAU[k].repere ? "du repère" : "de la limite");
export const waterAu = (k: EauKey) => (EAU[k].repere ? "au repère" : "à la limite");

// Couleurs de l'eau selon le ratio valeur / limite
export const WATER_STEPS = [
  { max: 0, color: "#3b5068", label: "Non détecté" },
  { max: 0.5, color: "#38bdf8", label: "Moins de la moitié de la limite" },
  { max: 1, color: "#fbbf24", label: "Proche de la limite" },
  { max: Infinity, color: "#f43f5e", label: "Au-dessus de la limite" },
];

// ── Palettes ──────────────────────────────────────────────────────────────
// « std » : la palette d'origine. « cvd » : lisible avec un daltonisme (deutéranopie,
// protanopie, tritanopie) : dégradé « plasma » pour l'air, couleurs Okabe-Ito pour l'eau,
// qui varient aussi en clarté et restent distinctes sans percevoir le rouge ni le vert.
export type Palette = "std" | "cvd";
const AIR_STD = AIR_COLORS.map((c) => [...c] as [number, number, number]);
const AIR_CVD: [number, number, number][] = [
  [60, 64, 172],
  [113, 44, 176],
  [168, 50, 152],
  [214, 86, 110],
  [244, 136, 64],
  [251, 196, 44],
  [240, 249, 33],
];
const WATER_STD = WATER_STEPS.map((s) => s.color);
const WATER_CVD = ["#3b5068", "#56b4e9", "#f0e442", "#d55e00"];
// Entre le bleu et l'ambre, mélangés tout droit, les couleurs passaient par un kaki terne : une étape claire
const WATER_MILIEU: Record<Palette, string> = { std: "#86e0b4", cvd: "#b4d6a0" };
let paletteActive: Palette = "std";
/** Encres du thème papier : elles vont du clair (peu) au foncé (beaucoup), lisibles aussi avec un daltonisme. */
const AIR_PAPIER: [number, number, number][] = [
  [246, 240, 236],
  [222, 194, 224],
  [180, 131, 215],
  [128, 80, 198],
  [82, 50, 160],
  [44, 28, 104],
  [18, 13, 56],
];
const WATER_PAPIER = ["#93a5b1", "#3f94bd", "#ef983a", "#c3203a"];
let papier = false;
export const encrePapier = () => papier;
export const paletteCvd = () => paletteActive === "cvd";
export const PALETTE_KEY = "pp-palette";

export function storedPalette(): Palette {
  try {
    return localStorage.getItem(PALETTE_KEY) === "cvd" ? "cvd" : "std";
  } catch {
    return "std";
  }
}

/** Remplace les couleurs en place : toutes les vues lisent AIR_COLORS et WATER_STEPS. */
export function applyPalette(p: Palette, surPapier = false) {
  paletteActive = p;
  papier = surPapier;
  const a = surPapier ? AIR_PAPIER : p === "cvd" ? AIR_CVD : AIR_STD;
  a.forEach((c, i) => (AIR_COLORS[i] = [...c] as [number, number, number]));
  const w = p === "cvd" ? (surPapier ? ["#93a5b1", "#0072b2", "#d9a400", "#a63a00"] : WATER_CVD) : surPapier ? WATER_PAPIER : WATER_STD;
  WATER_STEPS.forEach((s, i) => (s.color = w[i]));
}

export function hexRgb(h: string): [number, number, number] {
  const n = parseInt(h.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** Repères du dégradé de l'eau (ratio valeur / limite → couleur), selon la palette active. */
export function waterRamp(): [number, [number, number, number]][] {
  if (papier)
    return [
      [0, [221, 230, 228]],
      [0.15, [164, 205, 217]],
      [0.5, hexRgb(WATER_STEPS[1].color)],
      [0.75, paletteActive === "cvd" ? [214, 205, 150] : [240, 205, 110]],
      [1, hexRgb(WATER_STEPS[2].color)],
      [1.6, hexRgb(WATER_STEPS[3].color)],
    ];
  return [
    [0, [44, 62, 84]],
    [0.5, hexRgb(WATER_STEPS[1].color)],
    [0.75, hexRgb(WATER_MILIEU[paletteActive])],
    [1, hexRgb(WATER_STEPS[2].color)],
    [1.6, hexRgb(WATER_STEPS[3].color)],
  ];
}

/** Le même dégradé en CSS, pour les légendes. */
export function waterGradientCss(): string {
  if (papier) return `linear-gradient(90deg,${waterRamp().map(([t, c]) => `rgb(${c.join(",")}) ${Math.round((t / 1.6) * 100)}%`).join(",")})`;
  return `linear-gradient(90deg,#2c3e54,${WATER_STEPS[1].color} 31%,${WATER_MILIEU[paletteActive]} 47%,${WATER_STEPS[2].color} 62%,${WATER_STEPS[3].color})`;
}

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

// Un formateur par nombre de décimales, créé une fois : toLocaleString avec options en recrée un
// à chaque appel (des milliers d'appels par image pour les valeurs affichées sur la carte)
const FMT = new Map<number, Intl.NumberFormat>();
export const fmt = (v: number | null | undefined, digits = 2) => {
  if (v == null) return "–";
  let f = FMT.get(digits);
  if (!f) FMT.set(digits, (f = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: digits })));
  return f.format(v);
};

// Rejets industriels déclarés (registre IREP). Quantités en kg/an dans les données.
export type IndusKey = "co2" | "nox" | "so2" | "pm10" | "nh3" | "cov" | "metaux" | "pfas";

export const INDUS: Record<IndusKey, { label: string; short: string; blurb: string }> = {
  co2: {
    label: "CO₂ : climat",
    short: "CO₂",
    blurb: "Gaz à effet de serre rejeté par les aciéries, raffineries, cimenteries, centrales et incinérateurs.",
  },
  nox: {
    label: "Oxydes d'azote (NOx)",
    short: "NOx",
    blurb: "Issus de la combustion. Irritants pour les poumons, ils fabriquent aussi de l'ozone et des particules.",
  },
  so2: {
    label: "Dioxyde de soufre (SO₂)",
    short: "SO₂",
    blurb: "Raffinage, métallurgie, combustion de fioul et de charbon. Irrite les voies respiratoires, acidifie les pluies.",
  },
  pm10: {
    label: "Particules (PM10)",
    short: "PM10",
    blurb: "Poussières fines rejetées par les cheminées et les procédés (carrières, métallurgie, cimenteries).",
  },
  nh3: {
    label: "Ammoniac (NH₃)",
    short: "NH₃",
    blurb: "Surtout les élevages industriels. Il se combine dans l'air pour former des particules fines au printemps.",
  },
  cov: {
    label: "Composés organiques volatils",
    short: "COV",
    blurb: "Solvants, peintures, chimie, raffinage. Certains (benzène) sont cancérogènes ; tous participent à l'ozone.",
  },
  metaux: {
    label: "Métaux toxiques",
    short: "Métaux",
    blurb: "Mercure, plomb, cadmium, arsenic, nickel, chrome : rejetés dans l'air, l'eau ou le sol. Ils ne se dégradent pas.",
  },
  pfas: {
    label: "PFAS déclarés",
    short: "PFAS",
    blurb: "Rejets de PFAS déclarés par les industriels (PFOS, PFOA…). Encore très partiels : la déclaration se généralise.",
  },
};

export function fmtMass(kg: number) {
  if (kg >= 1e9) return `${fmt(kg / 1e9, 1)} Mt`;
  if (kg >= 1e6) return `${fmt(kg / 1e6, 1)} kt`;
  if (kg >= 1e3) return `${fmt(kg / 1e3, 1)} t`;
  if (kg >= 1) return `${fmt(kg, 0)} kg`;
  return `${fmt(kg * 1000, 0)} g`;
}

// Qualité des rivières (Hub'Eau, stations de surveillance des cours d'eau)
export type RiverKey = "no3" | "gly" | "ampa" | "nno3" | "ades" | "npfas";
export type Milieu = "riv" | "nap";

export const RIVER: Record<RiverKey, { label: string; short: string; unit: string; ref: number; refLabel: string; blurb: string; milieu?: Milieu }> = {
  no3: {
    label: "Nitrates dans les rivières",
    short: "Nitrates",
    unit: "mg/L",
    ref: 50,
    refLabel: "50 mg/L, seuil au-delà duquel l'eau ne peut plus servir à faire de l'eau potable",
    blurb:
      "Engrais et lisiers lessivés vers les cours d'eau. Ils nourrissent les algues vertes et l'eutrophisation, bien avant d'atteindre 50 mg/L.",
  },
  gly: {
    label: "Glyphosate dans les rivières",
    short: "Glyphosate",
    unit: "µg/L",
    ref: 0.1,
    refLabel: "0,1 µg/L, la limite fixée pour l'eau du robinet",
    blurb: "L'herbicide le plus vendu. On le retrouve dans une grande partie des cours d'eau surveillés.",
  },
  ampa: {
    label: "AMPA dans les rivières",
    short: "AMPA",
    unit: "µg/L",
    ref: 0.1,
    refLabel: "0,1 µg/L, la limite fixée pour l'eau du robinet",
    blurb: "Produit de dégradation du glyphosate (et de certains détergents). Souvent la molécule la plus détectée.",
  },
  // Eaux souterraines (Hub'Eau, banque ADES) : mêmes repères, autre milieu
  nno3: {
    label: "Nitrates dans les nappes",
    short: "Nitrates",
    unit: "mg/L",
    ref: 50,
    refLabel: "50 mg/L, la limite de qualité de l'eau du robinet et des eaux souterraines",
    blurb: "Les nitrates des engrais mettent des années à descendre jusqu'aux nappes, et autant à en repartir. Deux tiers de l'eau du robinet viennent de là.",
    milieu: "nap",
  },
  ades: {
    label: "Atrazine déséthyl dans les nappes",
    short: "Atrazine déséthyl",
    unit: "µg/L",
    ref: 0.1,
    refLabel: "0,1 µg/L, la norme par pesticide dans les eaux souterraines",
    blurb: "Résidu de l'atrazine, herbicide du maïs interdit en France depuis 2003. Plus de vingt ans après, il reste l'un des pesticides les plus retrouvés dans les nappes.",
    milieu: "nap",
  },
  npfas: {
    label: "PFAS dans les nappes",
    short: "PFAS",
    unit: "µg/L",
    ref: 0.1,
    refLabel: "0,1 µg/L pour la somme de 20 PFAS, la limite fixée pour l'eau du robinet",
    blurb: "Les « polluants éternels » ne se dégradent pas : une fois dans la nappe, ils y restent. La surveillance des eaux souterraines ne fait que commencer.",
    milieu: "nap",
  },
};

/** Paramètres d'un milieu : rivières ou nappes. */
export const riverKeys = (m: Milieu) => (Object.keys(RIVER) as RiverKey[]).filter((k) => (RIVER[k].milieu ?? "riv") === m);
/** Les nitrates se lisent en mg/L, sans décimales inutiles. */
export const isMg = (k: RiverKey) => RIVER[k].unit === "mg/L";

// Grands bassins hydrographiques : les deux premiers chiffres du code d'une station désignent son agence de l'eau
export const BASSINS: Record<string, string> = {
  "01": "Artois-Picardie",
  "02": "Rhin-Meuse",
  "03": "Seine-Normandie",
  "04": "Loire-Bretagne",
  "05": "Adour-Garonne",
  "06": "Rhône-Méditerranée-Corse",
};

export type BassinStat = { code: string; nom: string; n: number; over: number; found: number; moy: number };

/** Bilan d'un paramètre par grand bassin, à partir du tableau des stations de rivières. */
export function bassinStats(riv: { columns: string[]; rows: (string | number | null)[][] }, key: RiverKey): BassinStat[] {
  const c = riv.columns;
  const [iMax, iMoy, iN, iNq] = ["max", "moy", "n", "nq"].map((x) => c.indexOf(`${key}_${x}`));
  const acc: Record<string, { n: number; over: number; found: number; sum: number }> = {};
  for (const r of riv.rows) {
    const b = String(r[0]).slice(0, 2);
    if (!(b in BASSINS) || !r[iN]) continue;
    const a = (acc[b] ??= { n: 0, over: 0, found: 0, sum: 0 });
    a.n++;
    a.sum += (r[iMoy] as number) ?? 0;
    if (((r[iNq] as number) || 0) > 0) a.found++;
    if (((r[iMax] as number) ?? 0) > RIVER[key].ref) a.over++;
  }
  return Object.entries(acc)
    .map(([code, a]) => ({ code, nom: BASSINS[code], n: a.n, over: a.over, found: a.found, moy: a.sum / a.n }))
    .sort((x, y) => y.over / y.n - x.over / x.n);
}

// NO2 vu du satellite (Sentinel-5P) : colonne troposphérique moyenne, en µmol/m². Pas de seuil sanitaire :
// c'est une quantité intégrée sur toute la hauteur de l'air, pas une concentration respirée.
export const SAT_BANDS = [0, 20, 40, 70, 110, 160, 250];
export type SatData = { debut: string; fin: string; jours: number; lats: number[]; lons: number[]; values: number[]; updated: string; outremer?: Record<string, Pick<SatData, "debut" | "fin" | "jours" | "lats" | "lons" | "values">> };

export function satColor(v: number): [number, number, number] {
  const b = SAT_BANDS;
  for (let i = 0; i < b.length - 1; i++) {
    if (v <= b[i + 1]) {
      const t = Math.max(0, (v - b[i]) / (b[i + 1] - b[i]));
      const c0 = AIR_COLORS[i];
      const c1 = AIR_COLORS[i + 1];
      return [0, 1, 2].map((k) => Math.round(c0[k] + (c1[k] - c0[k]) * t)) as [number, number, number];
    }
  }
  return AIR_COLORS[AIR_COLORS.length - 1];
}

/** Valeur de la maille satellite qui contient le point, ou null hors emprise ou sans mesure. */
export function satAt(d: SatData, lat: number, lon: number): number | null {
  const dLon = d.lons[1] - d.lons[0];
  const dLat = d.lats[0] - d.lats[1]; // les latitudes vont du nord au sud
  const i = Math.round((lon - d.lons[0]) / dLon);
  const j = Math.round((d.lats[0] - lat) / dLat);
  if (i < 0 || j < 0 || i >= d.lons.length || j >= d.lats.length) return null;
  const v = d.values[j * d.lons.length + i];
  return v < 0 ? null : v;
}
