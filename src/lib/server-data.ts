import { periodeStation } from "@/lib/outremer";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { cacheLife } from "next/cache";
import { grandAccident } from "@/lib/grandsAccidents";
import { communes } from "@/lib/communes";
import { depassementsArs } from "@/lib/controle";
import type { WaterKey } from "@/lib/pollutants";

type Table = { columns: string[]; rows: (string | number | null | unknown[])[][]; [k: string]: unknown };

const memo = new Map<string, Promise<Table | null>>();
function load(name: string): Promise<Table | null> {
  if (!memo.has(name)) {
    memo.set(
      name,
      readFile(join(process.cwd(), "public", "data", `${name}.json`), "utf8")
        .then((t) => JSON.parse(t) as Table)
        .catch(() => null),
    );
  }
  return memo.get(name)!;
}

export function km(a: { lat: number; lon: number }, b: { lat: number; lon: number }) {
  const R = 6371;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLon = ((b.lon - a.lon) * Math.PI) / 180;
  const x =
    Math.sin(dLat / 2) ** 2 + Math.cos((a.lat * Math.PI) / 180) * Math.cos((b.lat * Math.PI) / 180) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(x));
}

/** « ST MARTIN DE CRAU » et « Saint-Martin-de-Crau » → même clé. */
function cleNom(s: string | null) {
  return (s ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\bst\b/g, "saint")
    .replace(/\bste\b/g, "sainte")
    .replace(/[^a-z]/g, "");
}

export type CommuneSummary = {
  code: string;
  nom: string;
  lon: number;
  lat: number;
  eau: Record<"pfas" | "no3" | "pest", { max: number; last: number; date: string; n: number } | null>;
  industrie: { nom: string; activite: string; d: number; co2: number; top: [string, string, number][] }[];
  sols: { nom: string; statut: string; d: number; polluants: string[] }[];
  riviere: { nom: string; d: number; no3: number | null; gly: number | null; ampa: number | null; periode: string | null } | null;
  /** comptes entiers : les listes ci-dessus et ci-dessous sont coupées pour l'affichage */
  industrieN: number;
  solsN: number;
  sevesoN: { haut: number; bas: number };
  /** sols pollués de la commune situés à plus de 3 km de son centre (grandes communes) */
  solsLoin: { nom: string; statut: string; d: number }[];
  /** contrôle sanitaire complet de l'eau (conclusions de l'ARS) ; null si aucun prélèvement publié */
  sise: CommuneSise | null;
  datacenters: number;
  /** établissements Seveso à moins de 10 km (Géorisques) et accidents liés (ARIA) */
  seveso: { nom: string; seuil: string; commune: string; d: number; accidents: number }[];
  accidents: { aria: number; date: string; titre: string; gravite: number; commune: string; d: number; fiche: string }[];
  accidentsN: number;
  /** sites du plastique à moins de 5 km (Géorisques) et accidents qui citent un plastique à moins de 10 km (ARIA) */
  plastique: { nom: string; cat: string; commune: string; d: number; q: number }[];
  plastiqueN: Record<string, number>;
  plastAcc: { aria: number; date: string; titre: string; incendie: number; commune: string; d: number; fiche: string }[];
  plastAccN: number;
};

export async function communeSummary(insee: string): Promise<CommuneSummary | null> {
  "use cache";
  cacheLife("days");
  const eau = await load("eau");
  if (!eau) return null;
  const c = eau.columns;
  const row = eau.rows.find((r) => r[0] === insee);
  // eau.json ne liste que les communes analysées : les autres ont une fiche aussi, sans mesure d'eau
  const lieu = row ? ([row[1], row[2], row[3]] as [string, number, number]) : (await communes()).v[insee];
  if (!lieu) return null;
  const [nom, lon, lat] = lieu;
  const here = { lon, lat };
  const eauStat = (k: string) => {
    const n = (row?.[c.indexOf(`${k}_n`)] as number) || 0;
    if (!row || !n) return null;
    return {
      max: row[c.indexOf(`${k}_max`)] as number,
      last: row[c.indexOf(`${k}_last`)] as number,
      date: row[c.indexOf(`${k}_date`)] as string,
      n,
    };
  };

  const [ind, sols, riv, dc, sev, acc, pla] = await Promise.all([
    load("industrie"),
    load("sols"),
    load("rivieres"),
    load("datacenters"),
    load("seveso"),
    load("accidents"),
    load("plastique"),
  ]);

  const industrie: CommuneSummary["industrie"] = [];
  if (ind) {
    const ic = ind.columns;
    for (const r of ind.rows) {
      const d = km(here, { lon: r[ic.indexOf("lon")] as number, lat: r[ic.indexOf("lat")] as number });
      if (d < 10)
        industrie.push({
          nom: r[ic.indexOf("nom")] as string,
          activite: r[ic.indexOf("activite")] as string,
          d,
          co2: (r[ic.indexOf("co2")] as number) || 0,
          top: (r[ic.indexOf("top")] as [string, string, number][]) ?? [],
        });
    }
    industrie.sort((a, b) => a.d - b.d);
  }
  const solsNear: CommuneSummary["sols"] = [];
  const solsLoin: CommuneSummary["solsLoin"] = [];
  if (sols) {
    for (const r of sols.rows) {
      const d = km(here, { lon: r[4] as number, lat: r[5] as number });
      if (d < 3) solsNear.push({ nom: (r[1] as string) || "Site sans nom", statut: r[3] as string, d, polluants: (r[6] as string[]) ?? [] });
      // la source donne le nom de la commune sans son code : la distance écarte les homonymes
      else if (d < 25 && cleNom(r[2] as string) === cleNom(nom)) solsLoin.push({ nom: (r[1] as string) || "Site sans nom", statut: r[3] as string, d });
    }
    solsNear.sort((a, b) => a.d - b.d);
    // un même site peut compter plusieurs fiches (une par parcelle) : on garde la plus proche
    const seen = new Set<string>();
    const unique = solsNear.filter((x) => !seen.has(x.nom) && seen.add(x.nom));
    solsNear.splice(0, solsNear.length, ...unique);
    solsLoin.sort((a, b) => a.d - b.d);
    const loin = solsLoin.filter((x) => !seen.has(x.nom) && seen.add(x.nom));
    solsLoin.splice(0, solsLoin.length, ...loin);
  }
  let riviere: CommuneSummary["riviere"] = null;
  if (riv) {
    const rc = riv.columns;
    let best: { r: (typeof riv.rows)[number]; d: number } | null = null;
    for (const r of riv.rows) {
      const d = km(here, { lon: r[2] as number, lat: r[3] as number });
      if (d < 15 && (!best || d < best.d)) best = { r, d };
    }
    if (best)
      riviere = {
        nom: best.r[1] as string,
        d: best.d,
        no3: best.r[rc.indexOf("no3_max")] as number | null,
        gly: best.r[rc.indexOf("gly_max")] as number | null,
        ampa: best.r[rc.indexOf("ampa_max")] as number | null,
        periode: periodeStation(riv as { periodes?: Record<string, [string, string]> }, String(best.r[0]), best.r[2] as number, best.r[3] as number),
      };
  }
  const datacenters = dc ? dc.rows.filter((r) => km(here, { lon: r[2] as number, lat: r[3] as number }) < 10).length : 0;

  const seveso: CommuneSummary["seveso"] = [];
  if (sev) {
    const c = (n: string) => sev.columns.indexOf(n);
    for (const r of sev.rows) {
      const d = km(here, { lon: r[c("lon")] as number, lat: r[c("lat")] as number });
      if (d < 10)
        seveso.push({ nom: (r[c("nom")] as string) || "Établissement", seuil: r[c("seuil")] as string, commune: r[c("commune")] as string, d, accidents: (r[c("accidents")] as number) || 0 });
    }
    seveso.sort((a, b) => (a.seuil === b.seuil ? a.d - b.d : a.seuil === "haut" ? -1 : 1));
  }
  const accidents: CommuneSummary["accidents"] = [];
  if (acc) {
    const c = (n: string) => acc.columns.indexOf(n);
    for (const r of acc.rows) {
      const d = km(here, { lon: r[c("lon")] as number, lat: r[c("lat")] as number });
      if (d < 10)
        accidents.push({ aria: r[c("aria")] as number, date: r[c("date")] as string, titre: r[c("titre")] as string, gravite: (r[c("gravite")] as number) || 0, commune: r[c("commune")] as string, d, fiche: (r[c("fiche")] as string) || "" });
    }
    // les grands accidents d'abord, puis les plus récents
    accidents.sort((a, b) => Number(!!grandAccident(b.aria)) - Number(!!grandAccident(a.aria)) || b.date.localeCompare(a.date));
  }

  const plastique: CommuneSummary["plastique"] = [];
  const plastiqueN: Record<string, number> = {};
  const plastAcc: CommuneSummary["plastAcc"] = [];
  if (pla) {
    const c = (n: string) => pla.columns.indexOf(n);
    for (const r of pla.rows) {
      const d = km(here, { lon: r[c("lon")] as number, lat: r[c("lat")] as number });
      if (d < 5) {
        const cat = r[c("cat")] as string;
        plastiqueN[cat] = (plastiqueN[cat] ?? 0) + 1;
        plastique.push({ nom: (r[c("nom")] as string) || "Établissement", cat, commune: r[c("commune")] as string, d, q: (r[c("q")] as number) || 0 });
      }
    }
    const rang = ["production", "transformation", "dechets", "stockage"];
    plastique.sort((a, b) => (a.cat === b.cat ? a.d - b.d : rang.indexOf(a.cat) - rang.indexOf(b.cat)));
    const pa = pla.accidents as Table | undefined;
    if (pa?.rows) {
      const k = (n: string) => pa.columns.indexOf(n);
      for (const r of pa.rows) {
        const d = km(here, { lon: r[k("lon")] as number, lat: r[k("lat")] as number });
        if (d < 10)
          plastAcc.push({ aria: r[k("aria")] as number, date: r[k("date")] as string, titre: r[k("titre")] as string, incendie: (r[k("incendie")] as number) || 0, commune: r[k("commune")] as string, d, fiche: (r[k("fiche")] as string) || "" });
      }
      plastAcc.sort((a, b) => b.date.localeCompare(a.date));
    }
  }

  return {
    code: insee,
    nom,
    ...here,
    eau: { pfas: eauStat("pfas"), no3: eauStat("no3"), pest: eauStat("pest") },
    industrie: industrie.slice(0, 8),
    sols: solsNear.slice(0, 8),
    solsLoin,
    sise: await communeSise(insee),
    riviere,
    industrieN: industrie.length,
    solsN: solsNear.length,
    sevesoN: { haut: seveso.filter((x) => x.seuil === "haut").length, bas: seveso.filter((x) => x.seuil !== "haut").length },
    datacenters,
    seveso: seveso.slice(0, 10),
    accidents: accidents.slice(0, 6),
    accidentsN: accidents.length,
    plastique: plastique.slice(0, 8),
    plastiqueN,
    plastAcc: plastAcc.slice(0, 4),
    plastAccN: plastAcc.length,
  };
}

// Communes mises en avant (pré-rendues) : celles où la limite PFAS est dépassée
export async function featuredCommunes(): Promise<string[]> {
  "use cache";
  cacheLife("days");
  const eau = await load("eau");
  if (!eau) return [];
  const i = eau.columns.indexOf("pfas_max");
  return eau.rows.filter((r) => ((r[i] as number) ?? 0) > 0.1).map((r) => r[0] as string);
}

export async function allCommunes(): Promise<string[]> {
  "use cache";
  cacheLife("days");
  const [eau, com] = await Promise.all([load("eau"), communes()]);
  return [...new Set([...(eau?.rows ?? []).map((r) => r[0] as string), ...Object.keys(com.v)])];
}

export type Territoire = {
  nom: string;
  reg?: string;
  eau: Record<"pfas" | "no3" | "pest", [number, number, number]>;
  riv: Partial<Record<string, [number, number, number]>>;
  /** rivières : période lue quand la publication est en retard */
  riv_periode?: [string, string];
  ind: Record<string, number>;
  sols: number;
  /** parmi eux, instruction clôturée (absent des fichiers antérieurs au 24 décembre 2026) */
  sols_clos?: number;
  dc: number;
  topInd: [string, string, number][];
  topEau: [string, string, "pfas" | "no3" | "pest", number, number][];
};
type Territoires = { dep: Record<string, Territoire>; reg: Record<string, Territoire>; annee_industrie?: number };

let terrMemo: Promise<Territoires | null> | null = null;
function loadTerr() {
  terrMemo ??= readFile(join(process.cwd(), "public", "data", "territoires.json"), "utf8")
    .then((t) => JSON.parse(t) as Territoires)
    .catch(() => null);
  return terrMemo;
}

export async function territoire(type: string, code: string) {
  "use cache";
  cacheLife("days");
  const d = await loadTerr();
  if (!d || (type !== "dep" && type !== "reg")) return null;
  const t = d[type][code];
  if (!t) return null;
  const deps = type === "reg" ? Object.entries(d.dep).filter(([, x]) => x.reg === code).map(([c, x]) => ({ code: c, nom: x.nom })) : [];
  const region = type === "dep" && t.reg && d.reg[t.reg] ? { code: t.reg, nom: d.reg[t.reg].nom } : null;
  return { t, deps, region, annee: d.annee_industrie ?? null };
}

export async function allTerritoires() {
  "use cache";
  cacheLife("days");
  const d = await loadTerr();
  if (!d) return [];
  return [...Object.keys(d.reg).map((code) => ({ type: "reg", code })), ...Object.keys(d.dep).map((code) => ({ type: "dep", code }))];
}

// ── Liens entre fiches (référencement et navigation) ──────────────────────

/** Département d'une commune d'après son code INSEE (2A/2B en Corse, 3 chiffres outre-mer). */
export function depOfInsee(insee: string): string {
  return insee.startsWith("97") ? insee.slice(0, 3) : insee.slice(0, 2);
}

/** Département, région et communes voisines d'une commune. */
export async function communeContext(insee: string) {
  "use cache";
  cacheLife("days");
  const [com, terr] = await Promise.all([communes(), loadTerr()]);
  const depCode = depOfInsee(insee);
  const dep = terr?.dep[depCode];
  const reg = dep?.reg && terr?.reg[dep.reg] ? { code: dep.reg, nom: terr.reg[dep.reg].nom } : null;
  let voisines: { code: string; nom: string; d: number }[] = [];
  const moi = com.v[insee];
  if (moi) {
    const here = { lon: moi[1], lat: moi[2] };
    voisines = Object.entries(com.v)
      .filter(([code, [, lon, lat]]) => code !== insee && Math.abs(lat - here.lat) < 0.25 && Math.abs(lon - here.lon) < 0.35)
      .map(([code, [nom, lon, lat]]) => ({ code, nom, d: km(here, { lon, lat }) }))
      .sort((a, b) => a.d - b.d)
      .slice(0, 12);
  }
  return { dep: dep ? { code: depCode, nom: dep.nom } : null, reg, voisines };
}

/** Toutes les communes d'un département, de A à Z : limite dépassée dans l'eau du robinet, ou aucune analyse publiée. */
export async function communesOfDep(dep: string) {
  "use cache";
  cacheLife("days");
  const [eau, com] = await Promise.all([load("eau"), communes()]);
  if (!eau) return [];
  const c = eau.columns;
  const vues = new Set(eau.rows.map((r) => r[0] as string));
  const sans = Object.entries(com.v)
    .filter(([code]) => depOfInsee(code) === dep && !vues.has(code))
    .map(([code, [nom]]) => ({ code, nom, over: false, sans: true }));
  const lim: [number, number][] = [
    [c.indexOf("pfas_max"), 0.1],
    [c.indexOf("no3_max"), 50],
    [c.indexOf("pest_max"), 0.5],
  ];
  return eau.rows
    .filter((r) => depOfInsee(r[0] as string) === dep)
    .map((r) => ({ code: r[0] as string, nom: r[1] as string, over: lim.some(([i, l]) => i >= 0 && ((r[i] as number) ?? 0) > l), sans: false }))
    .concat(sans)
    .sort((a, b) => a.nom.localeCompare(b.nom, "fr"));
}

/** Régions et leurs départements, pour la page d'index. */
export async function territoiresIndex() {
  "use cache";
  cacheLife("days");
  const d = await loadTerr();
  if (!d) return [];
  return Object.entries(d.reg)
    .map(([code, r]) => ({
      code,
      nom: r.nom,
      pfasOver: r.eau.pfas[1],
      deps: Object.entries(d.dep)
        .filter(([, x]) => x.reg === code)
        .map(([c, x]) => ({ code: c, nom: x.nom, pfasOver: x.eau.pfas[1], pfasN: x.eau.pfas[0] }))
        .sort((a, b) => a.code.localeCompare(b.code)),
    }))
    .sort((a, b) => a.nom.localeCompare(b.nom, "fr"));
}

/** Date de mise à jour de la carte de l'eau (pour le sitemap). */
export async function eauUpdated(): Promise<string | null> {
  "use cache";
  cacheLife("days");
  const eau = await load("eau");
  return (eau?.updated as string | undefined) ?? null;
}

/** Contrôle sanitaire complet d'une commune (sise.json, scripts/build_sise.py) : conformité des
 * prélèvements sur 12 mois, paramètres en dépassement et TFA. null tant que la collecte n'a pas tourné. */
export type CommuneSise = {
  n: number;
  ncBact: number;
  ncPc: number;
  derniere: string | null;
  derniereNc: string | null;
  tfa: { max: number; last: number; date: string; n: number } | null;
  tfaRepere: number;
  /** prélèvements au-dessus d'une limite chimique, distribués sous dérogation (compris dans n, pas dans ncPc) */
  derog: number;
  paramsNc: [string, number][];
  /** prélèvements où l'ARS a constaté un dépassement, par polluant de la fiche (src/lib/controle.ts) */
  depasse: Record<WaterKey, number>;
  period: { from: string; to: string };
  updated: string;
  url: string;
};

export async function communeSise(insee: string): Promise<CommuneSise | null> {
  const d = await load("sise");
  if (!d) return null;
  const c = d.columns;
  const row = d.rows.find((r) => r[0] === insee);
  if (!row) return null;
  const at = (k: string) => row[c.indexOf(k)];
  const tfaN = (at("tfa_n") as number) || 0;
  const params = (at("params_nc") as [string, number][] | null) ?? [];
  return {
    n: (at("n") as number) || 0,
    ncBact: (at("nc_bact") as number) || 0,
    ncPc: (at("nc_pc") as number) || 0,
    derniere: (at("derniere") as string | null) ?? null,
    derniereNc: (at("derniere_nc") as string | null) ?? null,
    tfa: tfaN ? { max: at("tfa_max") as number, last: at("tfa_last") as number, date: at("tfa_date") as string, n: tfaN } : null,
    derog: (at("derog") as number) || 0,
    tfaRepere: (d.tfa_repere as number) ?? 2.2,
    paramsNc: params.slice(0, 3),
    depasse: { pfas: depassementsArs("pfas", params), no3: depassementsArs("no3", params), pest: depassementsArs("pest", params) },
    period: d.period as { from: string; to: string },
    updated: d.updated as string,
    url: (d.url as string) ?? "",
  };
}

/** Nom des communes demandées, par code INSEE. */
export async function nomsCommunes(codes: string[]): Promise<Record<string, string>> {
  "use cache";
  cacheLife("days");
  const { v } = await communes();
  return Object.fromEntries(codes.filter((c) => v[c]).map((c) => [c, v[c][0]]));
}
