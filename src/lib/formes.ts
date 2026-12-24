// Données des formes de /visualisations (tuiles, crêtes, essaim, mosaïque, fleuve, nuage, classement
// mouvant, gaufres) : lues côté serveur dans public/data, agrégées sans rien estimer.
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { cacheLife } from "next/cache";
import { depMetrics, depShapes } from "@/lib/depviz";
import type { Voisins } from "@/lib/voisins";

const read = <T>(rel: string) =>
  readFile(join(process.cwd(), "public", "data", rel), "utf8")
    .then((t) => JSON.parse(t) as T)
    .catch(() => null);

const depOf = (insee: string) => (insee.startsWith("97") ? insee.slice(0, 3) : insee.slice(0, 2));

export type Serie = (number | null)[];
type Indic = {
  label: string;
  court: string;
  unite: string;
  dec: number;
  def: string;
  note?: string;
  repere?: number;
  repere_label?: string;
  limite?: number;
  annees: number[];
  zones: Record<string, Serie>;
};
type France = { source: string; annee_partielle: number; noms: Record<string, string>; indicateurs: Record<string, Indic> };
type Terr = { dep: Record<string, { nom: string; reg?: string }>; reg: Record<string, { nom: string }> };

export type IndicVue = {
  key: string;
  label: string;
  court: string;
  unite: string;
  dec: number;
  def: string;
  note?: string;
  repere?: number;
  repereLabel?: string;
  annees: number[];
};

/** Indicateur réduit aux années complètes, à partir de `debut`. */
function coupe(key: string, ind: Indic, partielle: number, debut = 0): { vue: IndicVue; i0: number; i1: number } {
  let i0 = ind.annees.findIndex((a) => a >= debut);
  if (i0 < 0) i0 = 0;
  let i1 = ind.annees.length;
  while (i1 > i0 && ind.annees[i1 - 1] >= partielle) i1--;
  return {
    vue: {
      key,
      label: ind.label,
      court: ind.court,
      unite: ind.unite,
      dec: ind.dec,
      def: ind.def,
      note: ind.note,
      repere: ind.repere ?? undefined,
      repereLabel: ind.repere != null ? (ind.repere_label ?? "limite de l'eau potable") : undefined,
      annees: ind.annees.slice(i0, i1),
    },
    i0,
    i1,
  };
}

// ── Tuiles : la France en grille, une tuile par département ──────────────────

export type Tuile = { code: string; nom: string; col: number; row: number };
export type TuilesData = {
  cols: number;
  rows: number;
  tuiles: Tuile[];
  indics: (IndicVue & { fr: Serie; dep: Record<string, Serie> })[];
  source: string;
};

const TUILES_INDICS = ["riv_no3", "nap_no3", "riv_gly_part", "robinet_no3", "robinet_pest_part", "air_no2", "air_pm25"];

/** Range chaque département dans une case de grille, au plus près de sa place réelle :
 * départ glouton, puis échanges tant que la somme des écarts au carré diminue. */
function grille(pts: { code: string; x: number; y: number }[], cols: number, rows: number) {
  const xs = pts.map((p) => p.x), ys = pts.map((p) => p.y);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const P = pts.map((p) => ({ code: p.code, fx: ((p.x - x0) / (x1 - x0)) * (cols - 1), fy: ((p.y - y0) / (y1 - y0)) * (rows - 1) }));
  const cost = (i: number, c: number) => (P[i].fx - (c % cols)) ** 2 + (P[i].fy - Math.floor(c / cols)) ** 2;
  const occ = new Array<number>(cols * rows).fill(-1);
  const at = new Array<number>(P.length).fill(-1);
  for (let i = 0; i < P.length; i++) {
    let best = -1, bc = Infinity;
    for (let c = 0; c < occ.length; c++) if (occ[c] < 0 && cost(i, c) < bc) { bc = cost(i, c); best = c; }
    occ[best] = i;
    at[i] = best;
  }
  for (let pass = 0, moved = true; moved && pass < 200; pass++) {
    moved = false;
    for (let i = 0; i < P.length; i++)
      for (let c = 0; c < occ.length; c++) {
        if (c === at[i]) continue;
        const j = occ[c];
        const d = j < 0 ? cost(i, c) - cost(i, at[i]) : cost(i, c) + cost(j, at[i]) - cost(i, at[i]) - cost(j, c);
        if (d < -1e-9) {
          const old = at[i];
          occ[c] = i;
          at[i] = c;
          occ[old] = j;
          if (j >= 0) at[j] = old;
          moved = true;
        }
      }
  }
  return P.map((p, i) => ({ code: p.code, col: at[i] % cols, row: Math.floor(at[i] / cols) }));
}

export async function tuilesData(): Promise<TuilesData | null> {
  "use cache";
  cacheLife("days");
  const [shapes, f] = await Promise.all([depShapes(), read<France>("tendances/france.json")]);
  if (!f || !shapes.length) return null;
  const cols = 12, rows = 12;
  const g = grille(shapes.map((s) => ({ code: s.code, x: s.cx, y: s.cy })), cols, rows);
  const nom = new Map(shapes.map((s) => [s.code, s.nom]));
  // l'outre-mer, hors du cadre de la métropole, se range en colonne dans le coin de l'Atlantique
  const libres = (c: number, r: number) => !g.some((t) => t.col === c && t.row === r);
  Object.keys(f.noms)
    .filter((k) => /^d97\d$/.test(k))
    .sort()
    .forEach((k, i) => {
      const row = rows - 5 + i;
      if (row < rows && libres(0, row)) {
        g.push({ code: k.slice(1), col: 0, row });
        nom.set(k.slice(1), f.noms[k]);
      }
    });
  const indics = TUILES_INDICS.filter((k) => f.indicateurs[k]).map((k) => {
    const ind = f.indicateurs[k];
    const { vue, i0, i1 } = coupe(k, ind, f.annee_partielle);
    const dep: Record<string, Serie> = {};
    for (const t of g) if (ind.zones[`d${t.code}`]) dep[t.code] = ind.zones[`d${t.code}`].slice(i0, i1);
    return { ...vue, fr: (ind.zones.FR ?? []).slice(i0, i1), dep };
  });
  return { cols, rows, tuiles: g.map((t) => ({ ...t, nom: nom.get(t.code) ?? t.code })), indics, source: f.source };
}

// ── Robinet : répartition des communes (crêtes et gaufres) ───────────────────

export type RobKey = "no3" | "pest" | "pfas";
export const ROB: Record<RobKey, { label: string; court: string; unite: string; limite: number; dec: number; quoi: string }> = {
  no3: { label: "Nitrates", court: "Nitrates", unite: "mg/L", limite: 50, dec: 0, quoi: "nitrates" },
  pest: { label: "Pesticides (total)", court: "Pesticides", unite: "µg/L", limite: 0.5, dec: 2, quoi: "pesticides, toutes molécules additionnées" },
  pfas: { label: "PFAS (somme de 20)", court: "PFAS", unite: "µg/L", limite: 0.1, dec: 3, quoi: "PFAS, somme des 20 molécules réglementées" },
};
export const NB_BINS = 80; // de 0 à 2 fois la limite ; la dernière classe réunit tout ce qui dépasse
export type ZoneRob = {
  code: string; // FR ou code de région
  nom: string;
  n: number; // communes analysées
  classes: [number, number, number, number]; // non détecté, ≤ moitié, ≤ limite, au-dessus
  mediane: number | null; // des communes où la substance est détectée
  bins: number[]; // communes où la substance est détectée, par tranche de la limite
};
export type RobData = { zones: Record<RobKey, ZoneRob[]>; source: string; periode: { from: string; to: string } | null };

export async function robinetData(): Promise<RobData | null> {
  "use cache";
  cacheLife("days");
  const [eau, t] = await Promise.all([
    read<{ source: string; period?: { from: string; to: string }; columns: string[]; rows: (string | number | null)[][] }>("eau.json"),
    read<Terr>("territoires.json"),
  ]);
  if (!eau || !t) return null;
  const c = eau.columns;
  const zones = {} as Record<RobKey, ZoneRob[]>;
  for (const k of Object.keys(ROB) as RobKey[]) {
    const iM = c.indexOf(`${k}_max`), iN = c.indexOf(`${k}_n`);
    const acc = new Map<string, { vals: number[]; z: ZoneRob }>();
    const zone = (code: string, nom: string) => {
      let a = acc.get(code);
      if (!a) acc.set(code, (a = { vals: [], z: { code, nom, n: 0, classes: [0, 0, 0, 0], mediane: null, bins: new Array(NB_BINS).fill(0) } }));
      return a;
    };
    zone("FR", "France");
    for (const r of eau.rows) {
      if (!((r[iN] as number) > 0) || typeof r[iM] !== "number") continue;
      const reg = t.dep[depOf(String(r[0]))]?.reg;
      const ratio = (r[iM] as number) / ROB[k].limite;
      for (const a of [zone("FR", "France"), reg && t.reg[reg] ? zone(reg, t.reg[reg].nom) : null]) {
        if (!a) continue;
        a.z.n++;
        a.z.classes[ratio <= 0 ? 0 : ratio <= 0.5 ? 1 : ratio <= 1 ? 2 : 3]++;
        if (ratio > 0) {
          a.vals.push(r[iM] as number);
          a.z.bins[Math.min(NB_BINS - 1, Math.floor((ratio / 2) * NB_BINS))]++;
        }
      }
    }
    zones[k] = [...acc.values()].map(({ vals, z }) => {
      vals.sort((a, b) => a - b);
      return { ...z, mediane: vals.length ? (vals[(vals.length - 1) >> 1] + vals[vals.length >> 1]) / 2 : null };
    });
  }
  // la collecte va jusqu'au jour du relevé, mais les dernières analyses publiées sont plus anciennes d'environ deux mois
  const iDates = (Object.keys(ROB) as RobKey[]).map((k) => c.indexOf(`${k}_date`));
  const derniere = eau.rows.reduce<string>((m, r) => iDates.reduce((d, i) => (typeof r[i] === "string" && r[i] > d ? (r[i] as string) : d), m), "");
  return { zones, source: eau.source, periode: eau.period ? { from: eau.period.from, to: derniere || eau.period.to } : null };
}

// ── Sites industriels (essaim et mosaïque) ───────────────────────────────────

export const SECTEURS = ["Énergie et chaleur", "Déchets et eaux usées", "Acier et métaux", "Raffinage et chimie", "Ciment, verre, minéraux", "Élevage et alimentation", "Papier et bois", "Autres activités"];
const REGLES: [number, RegExp][] = [
  // libellés réglementaires trompeurs, à trancher avant les mots généraux (« non-métaux » n'est pas un métal)
  [3, /non-métaux|organométalliques|extraction de pétrole|extraction d'hydrocarbures|pneumatiques/],
  [4, /minéraux non métalliques/],
  [1, /eaux industrielles usées/],
  [5, /cacao|chocolat|plats préparés|\bpain\b|pâtisserie|\bmalt\b|\bvins?\b|condiments|(conservation|transformation) de (fruits|légumes)/],
  [5, /porcs|volaille|truies|lait|fromage|abattoir|matières premières (végétales|animales)|carcasses|aliment|boisson|sucre|brasser|viande|poisson|amidon|huiles et graisses/],
  [1, /déchet|décharge|eaux (urbaines )?résiduaires|incinération|eaux usées|assainissement|dépollution/],
  [0, /combustion|électricité|vapeur|combustibles gazeux|gazéification|cokerie|chauffage/],
  [6, /papier|pâte à papier|carton|bois|panneaux/],
  [4, /clinker|ciment|chaux|verre|céramique|matières minérales|amiante|plâtre|tuiles|briques|carrière|extraction/],
  [2, /fonte|acier|métaux|métal|fonderie|laminage|forge|sidérurg|minerai/],
  [3, /raffinerie|hydrocarbures|chimi|engrais|gaz, tels|sels, tels|plastique|caoutchouc|pharmac|phytosanit|biocide|explosif|acides|bases|non-métaux|pétrole|colorants|peinture|solvants|tensioactifs/],
];
export const secteurDe = (activite: string) => {
  const a = activite.toLowerCase();
  for (const [i, re] of REGLES) if (re.test(a)) return i;
  return 7;
};

export const SITE_KEYS = ["co2", "nox", "so2", "cov", "nh3", "metaux"] as const;
export type SiteKey = (typeof SITE_KEYS)[number];
export const SITE_LABELS: Record<SiteKey, { label: string; court: string }> = {
  co2: { label: "Dioxyde de carbone (CO₂)", court: "CO₂" },
  nox: { label: "Oxydes d'azote (NOx)", court: "NOx" },
  so2: { label: "Dioxyde de soufre (SO₂)", court: "SO₂" },
  cov: { label: "Composés organiques volatils", court: "COV" },
  nh3: { label: "Ammoniac (NH₃)", court: "Ammoniac" },
  metaux: { label: "Métaux lourds", court: "Métaux" },
};
/** [nom, commune, secteur, activité, lon, lat, co2, nox, so2, cov, nh3, metaux] en kg/an */
export type Site = [string, string, number, string, number, number, ...number[]];
export type SitesData = { annee: number; sites: Site[]; source: string };

const titre = (s: string) => s.toLowerCase().replace(/(^|[\s'-])\p{L}/gu, (m) => m.toUpperCase());

export async function sitesData(): Promise<SitesData | null> {
  "use cache";
  cacheLife("days");
  const ind = await read<{ source: string; annee: number; columns: string[]; rows: (string | number | null)[][] }>("industrie.json");
  if (!ind) return null;
  const c = ind.columns;
  const ix = (k: string) => c.indexOf(k);
  const iv = SITE_KEYS.map(ix);
  const sites: Site[] = [];
  for (const r of ind.rows) {
    const v = iv.map((i) => (typeof r[i] === "number" ? (r[i] as number) : 0));
    if (!v.some((x) => x > 0)) continue;
    const act = String(r[ix("activite")] ?? "");
    sites.push([titre(String(r[ix("nom")])), titre(String(r[ix("commune")])), secteurDe(act), act.length > 90 ? act.slice(0, 88).trimEnd() + "…" : act, r[ix("lon")] as number, r[ix("lat")] as number, ...v]);
  }
  return { annee: ind.annee, sites, source: ind.source };
}

// ── Fleuve et classement mouvant : les régions année par année ───────────────

export type RegSeries = IndicVue & { regions: { code: string; nom: string; serie: Serie }[]; fr: Serie };

async function regSeries(keys: string[], debut: Record<string, number> = {}): Promise<{ indics: RegSeries[]; source: string } | null> {
  const f = await read<France>("tendances/france.json");
  if (!f) return null;
  const regs = Object.keys(f.noms).filter((k) => k.startsWith("r")).sort();
  const indics = keys.filter((k) => f.indicateurs[k]).map((k) => {
    const ind = f.indicateurs[k];
    const { vue, i0, i1 } = coupe(k, ind, f.annee_partielle, debut[k]);
    return {
      ...vue,
      fr: (ind.zones.FR ?? []).slice(i0, i1),
      regions: regs.filter((r) => ind.zones[r]).map((r) => ({ code: r.slice(1), nom: f.noms[r], serie: ind.zones[r].slice(i0, i1) })),
    };
  });
  return { indics, source: f.source };
}

/** Rejets déclarés par les sites industriels, par région. 2003 est écartée : première année du
 * registre, un quart de déclarants en moins. */
export async function fleuveData() {
  "use cache";
  cacheLife("days");
  const d = await regSeries(["ind_co2", "ind_nox", "ind_so2", "ind_cov"], { ind_co2: 2004, ind_nox: 2004, ind_so2: 2004, ind_cov: 2004 });
  if (!d) return null;
  // une année sans aucune valeur (SO₂ en 2019) est retirée : dessinée à zéro, elle ferait croire à un arrêt des rejets
  const indics = d.indics.map((x) => {
    const ok = x.fr.map((v) => v != null);
    const garde = <T,>(xs: T[]) => xs.filter((_, j) => ok[j]);
    return { ...x, annees: garde(x.annees), fr: garde(x.fr), regions: x.regions.map((r) => ({ ...r, serie: garde(r.serie) })) };
  });
  return { ...d, indics };
}

export async function bumpData() {
  "use cache";
  cacheLife("days");
  return regSeries(["riv_no3", "nap_no3", "robinet_no3", "riv_gly_part", "air_no2", "air_pm25"]);
}

// ── Nuage : deux mesures par département ─────────────────────────────────────

export type NuageMetric = { key: string; label: string; court: string; unite: string; dec: number; log?: boolean; quoi: string };
export type NuageData = {
  metrics: NuageMetric[];
  deps: { code: string; nom: string; reg: string; regNom: string; v: Record<string, number | null> }[];
  sources: string[];
};

type Ring = [number, number][];
type Feat = { properties: { code: string }; geometry: { type: "Polygon" | "MultiPolygon"; coordinates: Ring[] | Ring[][] } };

/** Surface en km² (formule sphérique sur l'anneau extérieur, trous déduits). */
function surfaceKm2(f: Feat) {
  const R = 6371.0088, rad = Math.PI / 180;
  const ring = (r: Ring) => {
    let s = 0;
    for (let i = 0; i < r.length - 1; i++) s += (r[i + 1][0] - r[i][0]) * rad * (2 + Math.sin(r[i][1] * rad) + Math.sin(r[i + 1][1] * rad));
    return Math.abs((s * R * R) / 2);
  };
  const polys = f.geometry.type === "Polygon" ? [f.geometry.coordinates as Ring[]] : (f.geometry.coordinates as Ring[][]);
  return polys.reduce((a, p) => a + ring(p[0]) - p.slice(1).reduce((h, r) => h + ring(r), 0), 0);
}

export async function nuageData(): Promise<NuageData | null> {
  "use cache";
  cacheLife("days");
  const [f, t, g, m] = await Promise.all([read<France>("tendances/france.json"), read<Terr>("territoires.json"), read<{ features: Feat[] }>("geo/departements.geojson"), depMetrics()]);
  if (!f || !t || !g) return null;
  const an = f.annee_partielle - 1;
  const dernier = (k: string, dep: string) => {
    const ind = f.indicateurs[k];
    const i = ind?.annees.indexOf(an) ?? -1;
    return i >= 0 ? (ind.zones[`d${dep}`]?.[i] ?? null) : null;
  };
  const metrics: NuageMetric[] = [
    { key: "pest_km2", label: "Pesticides achetés", court: "Pesticides achetés", unite: "kg/km²", dec: 0, log: true, quoi: `substances actives achetées${m.annees.pest ? ` en ${m.annees.pest}` : ""}, rapportées à la surface du département` },
    { key: "robinet_pest_part", label: "Communes au-dessus de la limite pesticides au robinet", court: "Pesticides au robinet", unite: "%", dec: 1, quoi: `part des communes analysées au-dessus de 0,5 µg/L en ${an}` },
    { key: "robinet_no3", label: "Nitrates dans l'eau du robinet", court: "Nitrates au robinet", unite: "mg/L", dec: 1, quoi: `moyenne des communes analysées en ${an}` },
    { key: "riv_no3", label: "Nitrates dans les rivières", court: "Nitrates en rivière", unite: "mg/L", dec: 1, quoi: `médiane des stations suivies en ${an}` },
    { key: "nap_no3", label: "Nitrates dans les nappes", court: "Nitrates en nappe", unite: "mg/L", dec: 1, quoi: `médiane des points d'eau suivis en ${an}` },
    { key: "riv_gly_part", label: "Glyphosate dans les rivières", court: "Glyphosate en rivière", unite: "%", dec: 1, quoi: `part des analyses au-dessus de 0,1 µg/L en ${an}` },
    { key: "air_no2", label: "Dioxyde d'azote dans l'air", court: "NO₂ dans l'air", unite: "µg/m³", dec: 1, quoi: `moyenne des stations de mesure en ${an}` },
    { key: "air_pm25", label: "Particules fines PM2.5", court: "PM2.5 dans l'air", unite: "µg/m³", dec: 1, quoi: `moyenne des stations de mesure en ${an}` },
    { key: "casias_km2", label: "Anciens sites industriels", court: "Anciens sites industriels", unite: "sites/100 km²", dec: 0, log: true, quoi: "sites recensés dans CASIAS pour 100 km²" },
  ];
  const deps = g.features
    .filter((x) => t.dep[x.properties.code])
    .map((x) => {
      const code = x.properties.code;
      const km2 = surfaceKm2(x);
      const d = t.dep[code];
      const v: Record<string, number | null> = {};
      for (const k of ["robinet_pest_part", "robinet_no3", "riv_no3", "nap_no3", "riv_gly_part", "air_no2", "air_pm25"]) v[k] = dernier(k, code);
      const pest = m.v[code]?.pest, cas = m.v[code]?.casias;
      v.pest_km2 = pest != null && km2 > 0 ? +((pest * 1000) / km2).toFixed(1) : null;
      v.casias_km2 = cas != null && km2 > 0 ? +((cas * 100) / km2).toFixed(1) : null;
      return { code, nom: d.nom, reg: d.reg ?? "", regNom: d.reg ? (t.reg[d.reg]?.nom ?? "") : "", v };
    });
  return { metrics, deps, sources: [f.source, ...m.sources] };
}

/** La France et ses voisins : particules fines et baignade (scripts/build_voisins.py). */
export async function lireVoisins(): Promise<Voisins | null> {
  "use cache";
  cacheLife("days");
  return read<Voisins>("voisins.json");
}
