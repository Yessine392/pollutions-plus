// Carte nationale de l'indice ATMO : lecture de public/data/atmo.json (scripts/build_atmo.py) et couleurs.
// Un hexagone d'environ 12 km porte la couleur officielle de l'indice ; un jeton s'y empile pour chaque
// polluant qui n'est plus « bon », deux fois plus haut en « dégradé », trois fois en « mauvais »…
// Séparé de la couche WebGL (atmoLayer.ts) pour se tester sans navigateur.
import { ATMO_CLASSES } from "./atmo.ts";
import { encrePapier, paletteCvd } from "./pollutants.ts";

export const ATMO_POLS = ["no2", "o3", "pm10", "pm25", "so2"] as const; // ordre des chiffres dans « mailles »
export type AtmoPol = (typeof ATMO_POLS)[number];
/** Du plus répandu au plus local : l'ozone à la base des piles, la pollution propre au lieu au sommet */
export const ATMO_PILE: AtmoPol[] = ["o3", "pm25", "pm10", "no2", "so2"];
export const ATMO_NOM: Record<AtmoPol, string> = { no2: "dioxyde d'azote", o3: "ozone", pm10: "particules PM10", pm25: "particules PM2,5", so2: "dioxyde de soufre" };

export type AtmoLieu = { nom: string; classe: number; communes: number; polluant: AtmoPol | null; lon: number; lat: number };
export type AtmoJourCarte = {
  date: string;
  communes: number;
  /** communes par classe, de « bon » à « extrêmement mauvais » */
  classes: number[];
  /** communes où le polluant n'est plus « bon » */
  polluants: Record<AtmoPol, number>;
  /** départements au-delà de « moyen », les plus touchés d'abord */
  lieux: AtmoLieu[];
  /** cinq chiffres par maille (classes des polluants, 0 : absent) */
  mailles: string;
};
export type AtmoCarte = { source: string; updated: string; total: number; pas: number; cases: number[]; jours: AtmoJourCarte[] };

export type Maille = { x: number; y: number; indice: number; classes: number[] };
export type Jeton = { pol: AtmoPol | "chapeau"; z0: number; z1: number; classe: number };

const RACINE = Math.sqrt(3);
export const centreMaille = (i: number, j: number, pas: number): [number, number] => [(i + 0.5 * (j & 1)) * pas, (j * pas * RACINE) / 2];

/** Les mailles renseignées d'une journée, du nord au sud (ordre du fichier). */
export function maillesDuJour(d: Pick<AtmoCarte, "pas" | "cases">, jour: Pick<AtmoJourCarte, "mailles">): Maille[] {
  const out: Maille[] = [];
  for (let m = 0; m * 2 < d.cases.length; m++) {
    const classes = Array.from({ length: 5 }, (_, k) => +(jour.mailles[m * 5 + k] ?? 0));
    const indice = Math.max(...classes);
    if (!indice) continue;
    const [x, y] = centreMaille(d.cases[m * 2], d.cases[m * 2 + 1], d.pas);
    out.push({ x, y, indice, classes });
  }
  return out;
}

export const CHAPEAU = 0.3;
/** La pile d'une maille : un jeton par polluant au-delà de « bon », coiffé de la couleur officielle dès « dégradé ». */
export function pile(m: Pick<Maille, "indice" | "classes">): Jeton[] {
  const out: Jeton[] = [];
  let z = 0;
  for (const pol of ATMO_PILE) {
    const c = m.classes[ATMO_POLS.indexOf(pol)];
    if (c < 2) continue;
    out.push({ pol, z0: z, z1: z + c - 1, classe: c });
    z += c - 1;
  }
  if (m.indice >= 3) out.push({ pol: "chapeau", z0: z, z1: z + CHAPEAU, classe: m.indice });
  return out;
}

/** La maille qui contient un point (Mercator, 0 à 1), par le centre le plus proche. */
export function indexMailles(mailles: Maille[], pas: number) {
  const rang = (pas * RACINE) / 2;
  const cle = (i: number, j: number) => j * 1e5 + i;
  const m = new Map<number, Maille>();
  for (const c of mailles) {
    const j = Math.round(c.y / rang);
    m.set(cle(Math.round(c.x / pas - 0.5 * (j & 1)), j), c);
  }
  return (x: number, y: number): Maille | null => {
    const j0 = Math.round(y / rang);
    let mieux = Infinity;
    let k = 0;
    for (const j of [j0 - 1, j0, j0 + 1]) {
      const i = Math.round(x / pas - 0.5 * (j & 1));
      const [cx, cy] = centreMaille(i, j, pas);
      const d = Math.hypot(cx - x, cy - y);
      if (d < mieux) [mieux, k] = [d, cle(i, j)];
    }
    return m.get(k) ?? null;
  };
}

const TEINTES: Record<"clair" | "sombre" | "cvd", Record<AtmoPol, string>> = {
  clair: { o3: "#b4a9e6", pm25: "#f07a1e", pm10: "#7a4526", no2: "#b0123f", so2: "#2b2b2b" },
  // sur fond noir, le brun et le noir se perdraient
  sombre: { o3: "#a99df0", pm25: "#ff8a2b", pm10: "#a8653a", no2: "#e0245a", so2: "#d9dde6" },
  // daltonisme (Okabe-Ito), avec des clartés étagées
  cvd: { o3: "#a6cfee", pm25: "#e69f00", pm10: "#8a5a00", no2: "#0b4f86", so2: "#1f1f1f" },
};
export function teintesAtmo(): Record<AtmoPol, string> {
  if (!paletteCvd()) return TEINTES[encrePapier() ? "clair" : "sombre"];
  return encrePapier() ? TEINTES.cvd : { ...TEINTES.cvd, no2: "#3f8fd0", so2: "#f2f2f2" };
}
export const couleurClasse = (c: number) => ATMO_CLASSES.find((k) => k.code === c)?.color ?? "#94a3b8";
export const nomClasse = (c: number) => ATMO_CLASSES.find((k) => k.code === c)?.label ?? "Indisponible";

/** Date du jour à Paris, AAAA-MM-JJ : l'indice est publié en heure légale. */
export const aujourdhuiParis = (t = new Date()) => t.toLocaleDateString("sv-SE", { timeZone: "Europe/Paris" });
/** Aujourd'hui et la suite ; tant que le jour n'est pas complet, la dernière journée publiée (deux jours au plus). */
export function joursAMontrer(d: AtmoCarte, auj = aujourdhuiParis()): AtmoJourCarte[] {
  const suite = d.jours.filter((j) => j.date >= auj);
  const dernier = d.jours.at(-1);
  if (suite.length || !dernier) return suite;
  return Date.parse(auj) - Date.parse(dernier.date) <= 2 * 864e5 ? [dernier] : [];
}

/** Classe la plus répandue et sa part des communes (%). */
export function dominante(j: AtmoJourCarte): { classe: number; part: number } {
  const i = j.classes.indexOf(Math.max(...j.classes));
  return { classe: i + 1, part: (100 * j.classes[i]) / Math.max(1, j.communes) };
}
/** Polluants présents ce jour-là au-delà de « bon », du plus au moins répandu. */
export const polluantsDuJour = (j: AtmoJourCarte): [AtmoPol, number][] =>
  (Object.entries(j.polluants) as [AtmoPol, number][]).filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]);

/** Texte de survol d'une maille : « Moyen : ozone, particules PM2,5 ». */
export function lireMaille(m: Maille): string {
  const pol = ATMO_PILE.filter((p) => m.classes[ATMO_POLS.indexOf(p)] === m.indice).map((p) => ATMO_NOM[p]);
  return m.indice < 2 ? "Bon pour tous les polluants" : `${nomClasse(m.indice)} : ${pol.join(", ")}`;
}

/** « Mercredi 23 décembre » */
export function jourAtmo(date: string): string {
  const t = new Date(`${date}T12:00:00`).toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" });
  return t[0].toUpperCase() + t.slice(1);
}
