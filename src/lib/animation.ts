// Mode « Animer dans le temps » de la carte : rejouer année par année les séries longues
// (public/data/tendances, scripts/build_tendances.py) sur un territoire choisi.
// Module sans dépendance serveur : il est lu par le navigateur.
import { AIR_COLORS, waterRamp } from "@/lib/pollutants";
import type { FieldScale } from "@/lib/fieldLayer";

export type Milieu = "robinet" | "rivieres" | "nappes" | "air" | "industrie";

export type Indicateur = {
  label: string;
  court: string;
  unite: string;
  milieu: Milieu;
  def: string;
  note?: string;
  dec?: number;
  repere?: number;
  limite?: number;
  annees: number[];
  zones: Record<string, (number | null)[]>;
};

export type France = {
  updated: string;
  annee_partielle: number | null;
  noms: Record<string, string>;
  indicateurs: Record<string, Indicateur>;
};

/** [moyenne, max] ou [moyenne, max, nombre d'analyses] pour une année, null sans mesure */
type Point = [number, number] | [number, number, number] | null;

export type DepTendances = {
  dep: string;
  annee_partielle: number | null;
  annees: { eau: Record<string, number[]>; rivieres: Record<string, number[]>; nappes: Record<string, number[]>; air: number[]; industrie: number[] };
  communes: Record<string, Partial<Record<"no3" | "pest" | "pfas", Point[]>>>;
  rivieres: Record<string, { nom: string; lon: number; lat: number; no3?: Point[]; gly?: Point[] }>;
  nappes: Record<string, { nom: string; lon: number; lat: number; no3?: Point[] }>;
  air: Record<string, { nom: string; commune: string; lon: number; lat: number } & Record<string, unknown>>;
  industrie: Record<string, { nom: string; commune: string; lon: number; lat: number } & Record<string, unknown>>;
};

/** Accent de chaque milieu : le même que les onglets de la carte (design-system). */
export const MILIEUX: { key: Milieu; titre: string; accent: string; indicateurs: string[] }[] = [
  { key: "robinet", titre: "Eau du robinet", accent: "#fb7185", indicateurs: ["robinet_no3", "robinet_no3_part", "robinet_pest_part", "robinet_pfas_part"] },
  { key: "rivieres", titre: "Rivières", accent: "#38bdf8", indicateurs: ["riv_no3", "riv_gly_part"] },
  { key: "nappes", titre: "Nappes", accent: "#818cf8", indicateurs: ["nap_no3"] },
  { key: "air", titre: "Air", accent: "#5eead4", indicateurs: ["air_no2", "air_pm10", "air_pm25", "air_o3"] },
  { key: "industrie", titre: "Industrie", accent: "#fb923c", indicateurs: ["ind_co2", "ind_nox", "ind_so2", "ind_cov", "ind_metaux"] },
];
export const ACCENT: Record<Milieu, string> = Object.fromEntries(MILIEUX.map((m) => [m.key, m.accent])) as Record<Milieu, string>;

/** Département → région (codes INSEE 2016). */
const REG: Record<string, string[]> = {
  "11": ["75", "77", "78", "91", "92", "93", "94", "95"],
  "24": ["18", "28", "36", "37", "41", "45"],
  "27": ["21", "25", "39", "58", "70", "71", "89", "90"],
  "28": ["14", "27", "50", "61", "76"],
  "32": ["02", "59", "60", "62", "80"],
  "44": ["08", "10", "51", "52", "54", "55", "57", "67", "68", "88"],
  "52": ["44", "49", "53", "72", "85"],
  "53": ["22", "29", "35", "56"],
  "75": ["16", "17", "19", "23", "24", "33", "40", "47", "64", "79", "86", "87"],
  "76": ["09", "11", "12", "30", "31", "32", "34", "46", "48", "65", "66", "81", "82"],
  "84": ["01", "03", "07", "15", "26", "38", "42", "43", "63", "69", "73", "74"],
  "93": ["04", "05", "06", "13", "83", "84"],
  "94": ["2A", "2B"],
  "01": ["971"],
  "02": ["972"],
  "03": ["973"],
  "04": ["974"],
  "06": ["976"],
};
export const REGIONS: Record<string, string> = {
  "11": "Île-de-France",
  "24": "Centre-Val de Loire",
  "27": "Bourgogne-Franche-Comté",
  "28": "Normandie",
  "32": "Hauts-de-France",
  "44": "Grand Est",
  "52": "Pays de la Loire",
  "53": "Bretagne",
  "75": "Nouvelle-Aquitaine",
  "76": "Occitanie",
  "84": "Auvergne-Rhône-Alpes",
  "93": "Provence-Alpes-Côte d'Azur",
  "94": "Corse",
};
export const regionOf = (dep: string) => Object.keys(REG).find((r) => REG[r].includes(dep)) ?? null;

/** Territoire : « FR », « r53 » (région) ou « d35 » (département), comme les zones de france.json. */
export type Zone = string;
export const isDep = (z: Zone) => z.startsWith("d");
export const depsOf = (z: Zone): string[] | null => (z === "FR" ? null : z.startsWith("r") ? (REG[z.slice(1)] ?? []) : [z.slice(1)]);

/** Années couvertes par au moins un des indicateurs choisis. */
export function anneesDe(fr: France, keys: string[]): number[] {
  const s = new Set<number>();
  for (const k of keys) for (const a of fr.indicateurs[k]?.annees ?? []) s.add(a);
  return [...s].sort((a, b) => a - b);
}

/** Valeur d'une série à une année fractionnaire : interpolation entre les deux années voisines. */
export function valeurA(annees: number[], vals: (number | null | undefined)[], y: number): number | null {
  if (!annees.length) return null;
  const i0 = Math.floor(y);
  const f = y - i0;
  const a = annees.indexOf(i0);
  const b = annees.indexOf(i0 + 1);
  const va = a >= 0 ? (vals[a] ?? null) : null;
  const vb = b >= 0 ? (vals[b] ?? null) : null;
  if (f < 1e-6) return va;
  if (va == null) return f > 0.5 ? vb : null;
  if (vb == null) return f < 0.5 ? va : null;
  return va + (vb - va) * f;
}

/** Échelle de couleur d'un indicateur, fixe sur toute la période (sinon l'évolution ne se verrait pas). */
export type Echelle = { lo: number; hi: number; log: boolean; t: (v: number | null) => number | null; repere?: number };

function quantile(sorted: number[], q: number) {
  if (!sorted.length) return 0;
  const i = Math.min(sorted.length - 1, Math.max(0, Math.round(q * (sorted.length - 1))));
  return sorted[i];
}

export function echelle(values: number[], log: boolean, repere?: number): Echelle {
  const v = values.filter((x) => Number.isFinite(x) && (!log || x > 0)).sort((a, b) => a - b);
  let lo = quantile(v, 0.02);
  let hi = quantile(v, 0.98);
  if (!log) lo = Math.min(0, lo);
  if (hi <= lo) hi = lo + (log ? lo * 9 || 1 : 1);
  const f = log ? (x: number) => Math.log10(Math.max(x, 1e-9)) : (x: number) => x;
  const L = f(lo);
  const H = f(hi);
  return {
    lo,
    hi,
    log,
    repere,
    t: (x) => (x == null || !Number.isFinite(x) ? null : Math.max(0, Math.min(1, (f(x) - L) / (H - L)))),
  };
}

/** Échelle « rapportée au repère » des points : ¼ du repère → début du dégradé, 8 fois → fin (comme l'air). */
export function echelleRepere(repere: number): Echelle {
  return {
    lo: repere / 4,
    hi: repere * 8,
    log: true,
    repere,
    t: (x) => (x == null || !Number.isFinite(x) ? null : x <= 0 ? 0 : Math.max(0, Math.min(1, (Math.log2(x / repere) + 2) / 5))),
  };
}

/** Échelle des départements pour un indicateur : toutes les zones dXX, toutes les années. */
export function echelleDeps(ind: Indicateur): Echelle {
  const vals: number[] = [];
  for (const [z, s] of Object.entries(ind.zones)) if (z.startsWith("d")) for (const v of s) if (v != null) vals.push(v);
  return echelle(vals, ind.milieu === "industrie", ind.repere);
}

export function couleur(t: number | null): string {
  if (t == null) return "rgba(255,255,255,0.05)";
  const x = Math.max(0, Math.min(1, t)) * (AIR_COLORS.length - 1);
  const i = Math.min(AIR_COLORS.length - 2, Math.floor(x));
  const f = x - i;
  const c = [0, 1, 2].map((k) => Math.round(AIR_COLORS[i][k] + (AIR_COLORS[i + 1][k] - AIR_COLORS[i][k]) * f));
  return `rgb(${c[0]},${c[1]},${c[2]})`;
}

export function degradeCss(): string {
  return `linear-gradient(90deg,${AIR_COLORS.map((c, i) => `rgb(${c.join(",")}) ${Math.round((i / (AIR_COLORS.length - 1)) * 100)}%`).join(",")})`;
}

/** Expression MapLibre : couleur d'après l'état « t » (0 à 1) posé sur chaque entité. */
export function expressionCouleur(): unknown[] {
  const stops: unknown[] = [];
  AIR_COLORS.forEach((c, i) => stops.push(i / (AIR_COLORS.length - 1), `rgb(${c.join(",")})`));
  return ["interpolate", ["linear"], ["coalesce", ["feature-state", "t"], 0], ...stops];
}

/** `kg` : les séries par site (dep/*.json) sont en kg/an, les totaux par zone (france.json) en tonnes. */
export function fmtVal(v: number | null | undefined, ind: Pick<Indicateur, "unite" | "dec">, kg = false): string {
  if (v == null || !Number.isFinite(v)) return "–";
  if (ind.unite === "t/an") {
    const t = kg ? v / 1000 : v;
    if (t >= 1e6) return `${(t / 1e6).toLocaleString("fr-FR", { maximumFractionDigits: 1 })} Mt`;
    if (t >= 1e3) return `${(t / 1e3).toLocaleString("fr-FR", { maximumFractionDigits: 1 })} kt`;
    return `${t.toLocaleString("fr-FR", { maximumFractionDigits: t < 10 ? 1 : 0 })} t`;
  }
  return `${v.toLocaleString("fr-FR", { maximumFractionDigits: ind.dec ?? 1 })} ${ind.unite}`;
}

/** Ce qui se dessine en points dans un département pour un indicateur. */
export type CoucheDep =
  | { kind: "communes"; champ: "no3" | "pest" | "pfas"; stat: 0 | 1; repere: number; libelle: string }
  | { kind: "stations"; source: "rivieres" | "nappes"; champ: "no3" | "gly"; repere: number; libelle: string }
  | { kind: "air"; champ: string; repere?: number; libelle: string }
  | { kind: "industrie"; champ: string; libelle: string };

export const COUCHE_DEP: Record<string, CoucheDep> = {
  robinet_no3: { kind: "communes", champ: "no3", stat: 0, repere: 50, libelle: "moyenne de l'année par commune" },
  robinet_no3_part: { kind: "communes", champ: "no3", stat: 1, repere: 50, libelle: "pire analyse de l'année par commune" },
  robinet_pest_part: { kind: "communes", champ: "pest", stat: 1, repere: 0.5, libelle: "pire analyse de l'année par commune" },
  robinet_pfas_part: { kind: "communes", champ: "pfas", stat: 1, repere: 0.1, libelle: "pire analyse de l'année par commune" },
  riv_no3: { kind: "stations", source: "rivieres", champ: "no3", repere: 50, libelle: "moyenne de l'année par station" },
  riv_gly_part: { kind: "stations", source: "rivieres", champ: "gly", repere: 0.1, libelle: "pire analyse de l'année par station" },
  nap_no3: { kind: "stations", source: "nappes", champ: "no3", repere: 50, libelle: "moyenne de l'année par point de mesure" },
  air_no2: { kind: "air", champ: "no2", repere: 10, libelle: "moyenne annuelle par station" },
  air_pm10: { kind: "air", champ: "pm10", repere: 15, libelle: "moyenne annuelle par station" },
  air_pm25: { kind: "air", champ: "pm25", repere: 5, libelle: "moyenne annuelle par station" },
  air_o3: { kind: "air", champ: "o3", libelle: "moyenne annuelle par station" },
  ind_co2: { kind: "industrie", champ: "co2", libelle: "rejets déclarés par site" },
  ind_nox: { kind: "industrie", champ: "nox", libelle: "rejets déclarés par site" },
  ind_so2: { kind: "industrie", champ: "so2", libelle: "rejets déclarés par site" },
  ind_cov: { kind: "industrie", champ: "cov", libelle: "rejets déclarés par site" },
  ind_metaux: { kind: "industrie", champ: "metaux", libelle: "rejets déclarés par site" },
};

/** Une entité animée dans un département : position, nom, série alignée sur `annees`. */
export type PointAnime = { id: number; ind: string; nom: string; lon?: number; lat?: number; insee?: string; annees: number[]; vals: (number | null)[] };

/** Points (et communes) d'un département pour les indicateurs choisis. */
export function pointsDep(d: DepTendances, keys: string[]): PointAnime[] {
  const out: PointAnime[] = [];
  let id = 1;
  for (const k of keys) {
    const c = COUCHE_DEP[k];
    if (!c) continue;
    if (c.kind === "communes") {
      const annees = d.annees.eau[c.champ] ?? [];
      for (const [insee, s] of Object.entries(d.communes)) {
        const serie = s[c.champ];
        if (!serie) continue;
        out.push({ id: id++, ind: k, nom: insee, insee, annees, vals: serie.map((p) => (p ? p[c.stat] : null)) });
      }
    } else if (c.kind === "stations") {
      const annees = d.annees[c.source][c.champ] ?? [];
      // glyphosate : la pire analyse (indicateur « au-dessus de 0,1 µg/L ») ; nitrates : la moyenne
      const stat = c.champ === "gly" ? 1 : 0;
      for (const st of Object.values(d[c.source])) {
        const serie = (st as Record<string, unknown>)[c.champ] as Point[] | undefined;
        if (!serie) continue;
        out.push({ id: id++, ind: k, nom: st.nom, lon: st.lon, lat: st.lat, annees, vals: serie.map((p) => (p ? p[stat] : null)) });
      }
    } else {
      const annees = c.kind === "air" ? d.annees.air : d.annees.industrie;
      const src = c.kind === "air" ? d.air : d.industrie;
      for (const st of Object.values(src)) {
        const serie = st[c.champ] as (number | null)[] | undefined;
        if (!serie || !serie.some((v) => v != null)) continue;
        out.push({ id: id++, ind: k, nom: c.kind === "air" ? `${st.nom} (${st.commune})` : `${st.nom}, ${st.commune}`, lon: st.lon, lat: st.lat, annees, vals: serie });
      }
    }
  }
  return out;
}

/** Échelle des points d'un indicateur dans un département. */
export function echellePoints(k: string, pts: PointAnime[]): Echelle {
  const c = COUCHE_DEP[k];
  if (c && "repere" in c && c.repere) return echelleRepere(c.repere);
  const vals: number[] = [];
  for (const p of pts) if (p.ind === k) for (const v of p.vals) if (v != null) vals.push(v);
  return echelle(vals, c?.kind === "industrie");
}

// Les tuiles communales identifient chaque commune par un nombre (2A004 → 200004), cf. PollutionMap
export const comIdNum = (code: string) => Number(code.replace("2A", "200").replace("2B", "201"));

/** Variation entre deux années (en %), null si l'une manque. */
export function variation(annees: number[], vals: (number | null)[], de: number, a: number): number | null {
  const v0 = vals[annees.indexOf(de)];
  const v1 = vals[annees.indexOf(a)];
  if (v0 == null || v1 == null || annees.indexOf(de) < 0 || annees.indexOf(a) < 0) return null;
  if (v0 === 0) return v1 === 0 ? 0 : null;
  return ((v1 - v0) / Math.abs(v0)) * 100;
}

/** Lecture et écriture du lien partageable : ?anim=1&zone=d35&pol=riv_no3,nap_no3&de=2005&a=2025 */
export type AnimParams = { zone: Zone; keys: string[]; focus: string; de: number | null; a: number | null };
export function lireParams(q: URLSearchParams, fr: France | null): Partial<AnimParams> {
  const out: Partial<AnimParams> = {};
  const zone = q.get("zone");
  if (zone && (zone === "FR" || /^r\d{2}$/.test(zone) || /^d(\d{2}|2[AB]|97\d)$/.test(zone))) out.zone = zone;
  const pol = (q.get("pol") ?? "").split(",").filter((k) => !fr || k in fr.indicateurs);
  if (pol.length) out.keys = pol;
  const focus = q.get("focus");
  if (focus && pol.includes(focus)) out.focus = focus;
  const de = Number(q.get("de"));
  const a = Number(q.get("a"));
  if (de > 1900) out.de = de;
  if (a > 1900) out.a = a;
  return out;
}

// ── Champ continu animé (public/data/carte/temps, scripts/build_champ_temps.mjs) ─────────────────

/** Fichier national d'un indicateur : [lon, lat, i0, v…], v en centièmes du repère, -1 sans mesure. */
export type TempsFichier = { annees: number[]; ref: number; pts: number[][] };
/** Indicateurs qui ont des séries par point de mesure pour toute la France. */
export const CHAMP_OK = ["robinet_no3", "robinet_no3_part", "robinet_pest_part", "robinet_pfas_part", "riv_no3", "riv_gly_part", "nap_no3", "air_no2", "air_pm10", "air_pm25"];
/** Rayon d'influence d'une mesure (km) : plus large là où les points sont rares. */
export const CHAMP_RAYON: Record<string, number> = { robinet: 5, rivieres: 8, nappes: 9, air: 28 };
/** Années manquantes comblées entre deux mesures si l'écart ne dépasse pas cette durée (les nappes sont souvent mesurées tous les 2 ou 3 ans). */
export const COMBLE_MAX = 4;

export type SerieChamp = { lon: number; lat: number; v: Float32Array }; // rapport au repère, NaN sans mesure

/** Décode le fichier et comble les trous courts par interpolation linéaire (pas avant la première ni après la dernière mesure). */
export function decoderTemps(f: TempsFichier): SerieChamp[] {
  const n = f.annees.length;
  const out: SerieChamp[] = [];
  for (const p of f.pts) {
    const v = new Float32Array(n).fill(NaN);
    const i0 = p[2];
    for (let j = 3; j < p.length; j++) if (p[j] >= 0) v[i0 + j - 3] = p[j] / 100;
    let prev = -1;
    for (let i = 0; i < n; i++) {
      if (Number.isNaN(v[i])) continue;
      if (prev >= 0 && i - prev > 1 && i - prev <= COMBLE_MAX) for (let k = prev + 1; k < i; k++) v[k] = v[prev] + ((v[i] - v[prev]) * (k - prev)) / (i - prev);
      prev = i;
    }
    out.push({ lon: p[0], lat: p[1], v });
  }
  return out;
}

/** Points du champ à l'année fractionnaire y : [lon, lat, rapport au repère]. */
export function champA(series: SerieChamp[], annees: number[], y: number): [number, number, number][] {
  const a0 = annees[0];
  const i = Math.floor(y) - a0;
  const f = y - Math.floor(y);
  const out: [number, number, number][] = [];
  for (const s of series) {
    const va = i >= 0 && i < s.v.length ? s.v[i] : NaN;
    const vb = i + 1 >= 0 && i + 1 < s.v.length ? s.v[i + 1] : NaN;
    let v: number;
    if (f < 1e-6) v = va;
    else if (Number.isNaN(va)) v = f > 0.5 ? vb : NaN;
    else if (Number.isNaN(vb)) v = f < 0.5 ? va : NaN;
    else v = va + (vb - va) * f;
    if (!Number.isNaN(v)) out.push([s.lon, s.lat, v]);
  }
  return out;
}

function rampAt(stops: [number, [number, number, number]][], t: number): [number, number, number] {
  if (t <= stops[0][0]) return stops[0][1];
  for (let i = 1; i < stops.length; i++)
    if (t <= stops[i][0]) {
      const f = (t - stops[i - 1][0]) / (stops[i][0] - stops[i - 1][0]);
      return [0, 1, 2].map((k) => Math.round(stops[i - 1][1][k] + (stops[i][1][k] - stops[i - 1][1][k]) * f)) as [number, number, number];
    }
  return stops[stops.length - 1][1];
}

/**
 * Échelle du champ : rapport au repère en cinq bandes, trait clair sur le repère. L'eau reprend celle du
 * champ de la carte (¼, ½, 1, 2 fois la limite) ; l'air, les couleurs de l'air (½, 1, 2, 4 fois la valeur OMS).
 */
export function echelleChamp(milieu: Milieu): FieldScale & { css: string; labels: string[] } {
  if (milieu === "air") {
    const bands = [AIR_COLORS[1], AIR_COLORS[2], AIR_COLORS[3], AIR_COLORS[4], AIR_COLORS[5]];
    return {
      bands,
      limits: [0.5, 1, 2, 4],
      limit: 1,
      opacity: { base: 0.55, perBand: 0.08, max: 0.9 },
      css: `linear-gradient(90deg,${bands.map((c) => `rgb(${c.join(",")})`).join(",")})`,
      labels: ["½", "repère OMS", "2×", "4×"],
    };
  }
  const ramp = waterRamp();
  const bands = [rampAt(ramp, 0.06), rampAt(ramp, 0.38), rampAt(ramp, 0.75), rampAt(ramp, 1.3), rampAt(ramp, 1.6)];
  return {
    bands,
    limits: [0.25, 0.5, 1, 2],
    limit: 1,
    opacity: { base: 0.5, perBand: 0.1, max: 0.9 },
    css: `linear-gradient(90deg,${bands.map((c) => `rgb(${c.join(",")})`).join(",")})`,
    labels: ["¼", "½", "limite", "2×"],
  };
}
