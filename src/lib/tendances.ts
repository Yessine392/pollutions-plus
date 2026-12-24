// Séries longues année par année (public/data/tendances, scripts/build_tendances.py), côté serveur.
import { cacheLife } from "next/cache";
import { loadData } from "@/lib/indice";
import { tendance, type Tendance } from "@/lib/tendance";

export type Indicateur = {
  label: string;
  court: string;
  unite: string;
  milieu: "robinet" | "rivieres" | "nappes" | "air" | "industrie";
  def: string;
  /** mise en garde de lecture (changement de méthode, de réseau ou de seuil) */
  note?: string;
  dec?: number;
  repere?: number;
  repere_label?: string;
  limite?: number;
  annees: number[];
  zones: Record<string, (number | null)[]>;
  n: Record<string, number[]>;
};

export type France = {
  source: string;
  updated: string;
  annee_partielle: number | null;
  noms: Record<string, string>;
  indicateurs: Record<string, Indicateur>;
  /** déclarations IREP écartées : [id, nom, polluant, année, kg, médiane des autres années] */
  ecartees?: [string, string, string, number, number, number | null][];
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
  air: Record<string, { nom: string; commune: string; zone: string; lon: number; lat: number } & Partial<Record<AirKey, (number | null)[]>>>;
  industrie: Record<string, { nom: string; commune: string; lon: number; lat: number } & Partial<Record<IndKey, (number | null)[]>>>;
};

export type AirKey = "no2" | "pm10" | "pm25" | "o3";
export type IndKey = "co2" | "nox" | "so2" | "pm10" | "nh3" | "cov" | "metaux";

/** Ordre et regroupement des indicateurs dans les pages. */
export const MILIEUX: { key: Indicateur["milieu"]; titre: string; accent: string; indicateurs: string[] }[] = [
  { key: "robinet", titre: "Eau du robinet", accent: "rgb(var(--pp-eau))", indicateurs: ["robinet_no3", "robinet_no3_part", "robinet_pest_part", "robinet_pfas_part"] },
  { key: "rivieres", titre: "Rivières", accent: "rgb(var(--pp-rivieres))", indicateurs: ["riv_no3", "riv_gly_part"] },
  { key: "nappes", titre: "Nappes souterraines", accent: "rgb(var(--pp-nappes))", indicateurs: ["nap_no3"] },
  { key: "air", titre: "Air", accent: "rgb(var(--pp-air))", indicateurs: ["air_no2", "air_pm10", "air_pm25", "air_o3"] },
  {
    key: "industrie",
    titre: "Rejets industriels",
    accent: "rgb(var(--pp-industrie))",
    indicateurs: ["ind_co2", "ind_nox", "ind_so2", "ind_pm10", "ind_nh3", "ind_cov", "ind_metaux"],
  },
];

export async function france(): Promise<France | null> {
  "use cache";
  cacheLife("days");
  return loadData<France>("tendances/france");
}

export async function depTendances(dep: string): Promise<DepTendances | null> {
  "use cache";
  cacheLife("days");
  if (!/^(\d{2}|2[AB]|97\d)$/.test(dep)) return null;
  return loadData<DepTendances>(`tendances/dep/${dep}`);
}

export type SerieZone = {
  key: string;
  ind: Indicateur;
  zone: (number | null)[];
  fr: (number | null)[];
  n: number[];
  t: Tendance;
  tFr: Tendance;
};

/** Toutes les séries d'une zone (« FR », « d29 », « r53 »), avec leur tendance et la référence nationale. */
export async function seriesZone(zone: string): Promise<{ partielle: number | null; series: SerieZone[] } | null> {
  "use cache";
  cacheLife("days");
  const f = await france();
  if (!f) return null;
  const series: SerieZone[] = [];
  for (const m of MILIEUX)
    for (const key of m.indicateurs) {
      const ind = f.indicateurs[key];
      const z = ind?.zones[zone];
      if (!ind || !z || z.every((v) => v == null)) continue;
      series.push({
        key,
        ind,
        zone: z,
        fr: ind.zones.FR ?? [],
        n: ind.n[zone] ?? [],
        t: tendance(ind.annees, z, f.annee_partielle),
        tFr: tendance(ind.annees, ind.zones.FR ?? [], f.annee_partielle),
      });
    }
  return { partielle: f.annee_partielle, series };
}

export type Classement = { zone: string; nom: string; t: Tendance; dernier: number | null; fiche: boolean };

// collectivités présentes dans les sources mais sans fiche de territoire
const COLLECTIVITES: Record<string, string> = { d975: "Saint-Pierre-et-Miquelon", d977: "Saint-Barthélemy", d978: "Saint-Martin" };

/** Départements classés par tendance pour un indicateur (hausses d'abord, puis baisses). */
export async function classementTendances(key: string): Promise<{ hausse: Classement[]; baisse: Classement[]; stable: number; court: number } | null> {
  "use cache";
  cacheLife("days");
  const f = await france();
  const ind = f?.indicateurs[key];
  if (!f || !ind) return null;
  const rows: Classement[] = Object.entries(ind.zones)
    .filter(([z]) => z in f.noms || z in COLLECTIVITES) // « d99 » : communes sans département reconnu
    .filter(([z]) => z.startsWith("d"))
    .map(([z, v]) => {
      const last = [...v].reverse().find((x) => x != null) ?? null;
      return { zone: z, nom: f.noms[z] ?? COLLECTIVITES[z], t: tendance(ind.annees, v, f.annee_partielle), dernier: last, fiche: z in f.noms };
    });
  const rel = (c: Classement) => c.t.penteRel ?? 0;
  return {
    hausse: rows.filter((r) => r.t.sens === "hausse").sort((a, b) => rel(b) - rel(a)),
    baisse: rows.filter((r) => r.t.sens === "baisse").sort((a, b) => rel(a) - rel(b)),
    stable: rows.filter((r) => r.t.sens === "stable").length,
    court: rows.filter((r) => r.t.sens === "court").length,
  };
}

function km(a: { lat: number; lon: number }, b: { lat: number; lon: number }) {
  const R = 6371;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLon = ((b.lon - a.lon) * Math.PI) / 180;
  const x = Math.sin(dLat / 2) ** 2 + Math.cos((a.lat * Math.PI) / 180) * Math.cos((b.lat * Math.PI) / 180) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(x));
}

const mesurees = (s?: Point[] | (number | null)[]) => (s ?? []).filter((v) => v != null).length;

export type CommuneTendances = {
  partielle: number | null;
  eau: { key: "no3" | "pest" | "pfas"; annees: number[]; moy: (number | null)[]; max: (number | null)[]; t: Tendance }[];
  riviere: { nom: string; d: number; key: "no3" | "gly"; annees: number[]; moy: (number | null)[]; max: (number | null)[]; t: Tendance }[];
  nappe: { nom: string; d: number; annees: number[]; moy: (number | null)[]; max: (number | null)[]; t: Tendance } | null;
  air: { nom: string; commune: string; d: number; annees: number[]; series: { key: AirKey; v: (number | null)[]; t: Tendance }[] } | null;
  industrie: { id: string; nom: string; commune: string; d: number; annees: number[]; key: IndKey; v: (number | null)[]; t: Tendance }[];
  depEau: Record<string, (number | null)[]>;
};

/**
 * Séries d'une commune : son eau du robinet année par année, la station de rivière et le point d'eau
 * souterraine les mieux suivis à proximité, la station de mesure de l'air la plus proche, et les
 * rejets des industriels voisins. `deps` : départements où chercher (celui de la commune et ses voisins).
 */
export async function communeTendances(insee: string, here: { lon: number; lat: number }, deps: string[]): Promise<CommuneTendances | null> {
  "use cache";
  cacheLife("days");
  const files = (await Promise.all(deps.map((d) => depTendances(d)))).filter((x): x is DepTendances => !!x);
  const own = files[0];
  if (!own) return null;
  const partielle = own.annee_partielle;
  const split = (s: Point[] | undefined) => ({ moy: (s ?? []).map((p) => (p ? p[0] : null)), max: (s ?? []).map((p) => (p ? p[1] : null)) });

  const c = own.communes[insee] ?? {};
  const eau: CommuneTendances["eau"] = (["no3", "pest", "pfas"] as const)
    .filter((k) => mesurees(c[k]) > 0)
    .map((k) => {
      const annees = own.annees.eau[k] ?? [];
      const { moy, max } = split(c[k]);
      return { key: k, annees, moy, max, t: tendance(annees, k === "no3" ? moy : max, partielle) };
    });

  // station la plus proche parmi celles suivies au moins 8 années (à défaut, 5), à moins de 15 km
  const pick = <T extends { lon: number; lat: number }>(items: [string, T][], score: (x: T) => number, maxKm: number) => {
    let best: { id: string; x: T; d: number } | null = null;
    for (const [id, x] of items) {
      const d = km(here, x);
      if (d > maxKm) continue;
      const s = score(x);
      if (s < 5) continue;
      // une station bien suivie l'emporte sur une plus proche mais lacunaire
      const rank = d - Math.min(s, 15) * 0.6;
      if (!best || rank < best.d - Math.min(score(best.x), 15) * 0.6) best = { id, x, d };
    }
    return best;
  };

  const riv = pick(files.flatMap((f) => Object.entries(f.rivieres)), (x) => mesurees(x.no3), 15);
  const riviere: CommuneTendances["riviere"] = [];
  if (riv)
    for (const k of ["no3", "gly"] as const) {
      const s = riv.x[k];
      if (mesurees(s) < 5) continue;
      const annees = own.annees.rivieres[k] ?? [];
      const { moy, max } = split(s);
      riviere.push({ nom: riv.x.nom, d: riv.d, key: k, annees, moy, max, t: tendance(annees, k === "no3" ? moy : max, partielle) });
    }

  const nap = pick(files.flatMap((f) => Object.entries(f.nappes)), (x) => mesurees(x.no3), 12);
  const nappe: CommuneTendances["nappe"] = nap
    ? (() => {
        const annees = own.annees.nappes.no3 ?? [];
        const { moy, max } = split(nap.x.no3);
        return { nom: nap.x.nom, d: nap.d, annees, moy, max, t: tendance(annees, moy, partielle) };
      })()
    : null;

  let air: CommuneTendances["air"] = null;
  {
    let best: { x: DepTendances["air"][string]; d: number } | null = null;
    for (const f of files)
      for (const x of Object.values(f.air)) {
        const d = km(here, x);
        if (d <= 20 && (!best || d < best.d)) best = { x, d };
      }
    if (best) {
      const annees = own.annees.air;
      air = {
        nom: best.x.nom,
        commune: best.x.commune,
        d: best.d,
        annees,
        series: (["no2", "pm10", "pm25", "o3"] as const)
          .filter((k) => mesurees(best!.x[k]) > 0)
          .map((k) => ({ key: k, v: best!.x[k]!, t: tendance(annees, best!.x[k]!, partielle) })),
      };
    }
  }

  const industrie: CommuneTendances["industrie"] = [];
  for (const f of files)
    for (const [id, x] of Object.entries(f.industrie)) {
      const d = km(here, x);
      if (d > 10) continue;
      // polluant le plus représentatif : CO₂ s'il est déclaré, sinon le premier renseigné
      const key = (["co2", "nox", "so2", "pm10", "nh3", "cov", "metaux"] as const).find((k) => mesurees(x[k]) >= 3);
      if (!key) continue;
      const annees = own.annees.industrie;
      industrie.push({ id, nom: x.nom, commune: x.commune, d, annees, key, v: x[key]!, t: tendance(annees, x[key]!, partielle) });
    }
  industrie.sort((a, b) => a.d - b.d);

  const fr = await france();
  const depZone = `d${own.dep}`;
  const depEau: CommuneTendances["depEau"] = {};
  for (const k of ["robinet_no3", "riv_no3", "nap_no3", "air_no2"]) {
    const z = fr?.indicateurs[k]?.zones[depZone];
    if (z) depEau[k] = z;
  }

  return { partielle, eau, riviere, nappe, air, industrie: industrie.slice(0, 6), depEau };
}
