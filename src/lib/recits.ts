// Chiffres et points des récits (nitrates, pesticides, friches, NO₂, niveau de vie, lumière la nuit, sols consommés), tous calculés à partir des fichiers de données du site.
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { cacheLife } from "next/cache";
import { loadData } from "@/lib/indice";
import { kilosPropres } from "@/lib/pesticides";
import type { Pt } from "@/lib/recit-types";
import { depOfInsee } from "@/lib/server-data";
import { type NiveauData, type PartNiveau, partsNiveau } from "@/lib/territoire";

type Row = (string | number | null | unknown[])[];
type Table = { columns: string[]; rows: Row[]; [k: string]: unknown };
type Terr = { dep: Record<string, { nom: string; reg?: string }>; reg: Record<string, { nom: string }> };

const r3 = (x: number) => Math.round(x * 1000) / 1000;
const r1 = (x: number) => Math.round(x * 10) / 10;
const median = (a: number[]) => {
  if (!a.length) return 0;
  const s = [...a].sort((x, y) => x - y);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
const col = (t: Table, k: string) => t.columns.indexOf(k);
const num = (v: unknown) => (typeof v === "number" ? v : 0);

// ── Géographie : point dans un département ────────────────────────────────

type Ring = [number, number][];
type Geo = { features: { properties: { code: string; nom: string }; geometry: { type: string; coordinates: unknown } }[] };
let depGeo: Promise<Geo | null> | null = null;
function loadDeps() {
  depGeo ??= readFile(join(process.cwd(), "public", "data", "geo", "departements.geojson"), "utf8")
    .then((t) => JSON.parse(t) as Geo)
    .catch(() => null);
  return depGeo;
}
function inRing(lon: number, lat: number, ring: Ring) {
  let ins = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (yi > lat !== yj > lat && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) ins = !ins;
  }
  return ins;
}
/** Polygones (anneaux extérieurs) des départements demandés. */
async function depPolys(codes: string[]) {
  const g = await loadDeps();
  const out: Ring[] = [];
  for (const f of g?.features ?? []) {
    if (!codes.includes(f.properties.code)) continue;
    const polys = f.geometry.type === "Polygon" ? [f.geometry.coordinates as Ring[]] : (f.geometry.coordinates as Ring[][]);
    for (const p of polys) out.push(p[0]);
  }
  return out;
}
const inPolys = (lon: number, lat: number, polys: Ring[]) => polys.some((r) => inRing(lon, lat, r));

export const BRETAGNE = ["22", "29", "35", "56"];

// ── Nitrates ──────────────────────────────────────────────────────────────

export async function recitNitrates() {
  "use cache";
  cacheLife("days");
  const [eau, riv, nap, terr] = await Promise.all([loadData<Table>("eau"), loadData<Table>("rivieres"), loadData<Table>("nappes"), loadData<Terr>("territoires")]);
  const bzh = await depPolys(BRETAGNE);

  // Rivières : moyenne des analyses sur deux ans
  const rivPts: Pt[] = [];
  const moyFr: number[] = [];
  const moyBzh: number[] = [];
  const piresRiv: { nom: string; v: number; date: string; bzh: boolean }[] = [];
  let rivOver25 = 0;
  let rivOver50 = 0;
  let rivBzh25 = 0;
  if (riv) {
    const [iN, iMoy, iMax, iDate] = ["no3_n", "no3_moy", "no3_max", "no3_date"].map((k) => col(riv, k));
    for (const r of riv.rows) {
      if (!num(r[iN])) continue;
      const lon = r[2] as number;
      const lat = r[3] as number;
      const moy = num(r[iMoy]);
      const b = inPolys(lon, lat, bzh);
      moyFr.push(moy);
      if (b) moyBzh.push(moy);
      if (moy > 25) rivOver25++;
      if (moy > 25 && b) rivBzh25++;
      if (num(r[iMax]) > 50) rivOver50++;
      piresRiv.push({ nom: r[1] as string, v: num(r[iMax]), date: r[iDate] as string, bzh: b });
      rivPts.push([r3(lon), r3(lat), r1(moy)]);
    }
  }
  piresRiv.sort((a, b) => b.v - a.v);

  // Robinet : pire valeur sur 12 mois
  const robPts: Pt[] = [];
  const robOver: { code: string; nom: string; v: number }[] = [];
  let robN = 0;
  let rob40 = 0;
  const robDeps = new Map<string, number>();
  let robBzhOver = 0;
  if (eau) {
    const [iN, iMax] = ["no3_n", "no3_max"].map((k) => col(eau, k));
    for (const r of eau.rows) {
      if (!num(r[iN])) continue;
      robN++;
      const v = num(r[iMax]);
      if (v > 40) {
        rob40++;
        robPts.push([r3(r[2] as number), r3(r[3] as number), v]);
      }
      if (v > 50) {
        const code = r[0] as string;
        robOver.push({ code, nom: r[1] as string, v });
        const d = depOfInsee(code);
        robDeps.set(d, (robDeps.get(d) ?? 0) + 1);
        if (BRETAGNE.includes(d)) robBzhOver++;
      }
    }
  }
  robOver.sort((a, b) => b.v - a.v);
  const depsOver = [...robDeps.entries()]
    .map(([code, n]) => ({ code, nom: terr?.dep[code]?.nom ?? code, n }))
    .sort((a, b) => b.n - a.n);

  // Nappes
  const napPts: Pt[] = [];
  let napN = 0;
  let nap50 = 0;
  let nap25 = 0;
  if (nap) {
    const [iN, iMax] = ["nno3_n", "nno3_max"].map((k) => col(nap, k));
    for (const r of nap.rows) {
      if (!num(r[iN])) continue;
      napN++;
      const v = num(r[iMax]);
      if (v > 50) nap50++;
      if (v > 25) nap25++;
      napPts.push([r3(r[2] as number), r3(r[3] as number), r1(v)]);
    }
  }

  return {
    rivPts,
    robPts,
    napPts,
    rivN: moyFr.length,
    rivBzhN: moyBzh.length,
    medFr: r1(median(moyFr)),
    medBzh: r1(median(moyBzh)),
    rivOver25,
    rivOver50,
    rivBzh25,
    piresRiv: piresRiv.slice(0, 8),
    piresRivBzh: piresRiv.filter((p) => p.bzh).slice(0, 5),
    robN,
    rob40,
    robOver: robOver.slice(0, 10),
    robOverN: robOver.length,
    robBzhOver,
    depsOver: depsOver.slice(0, 8),
    napN,
    nap50,
    nap25,
    debut: (riv?.debut as string) ?? null,
  };
}

// ── Pesticides ────────────────────────────────────────────────────────────

type PestFile = { annee: number; total?: [number, number, number]; columns: string[]; rows: [string, number, number, number, number, number, string[]][] };

export async function recitPesticides() {
  "use cache";
  cacheLife("days");
  const [pest, eau, riv, terr] = await Promise.all([loadData<PestFile>("pesticides"), loadData<Table>("eau"), loadData<Table>("rivieres"), loadData<Terr>("territoires")]);
  const where = new Map<string, { nom: string; lon: number; lat: number }>();
  for (const r of eau?.rows ?? []) where.set(r[0] as string, { nom: r[1] as string, lon: r[2] as number, lat: r[3] as number });

  const pts: Pt[] = [];
  const groupes: { cp: string; noms: string[]; kgkm2: number; kg: number; gly: number; cmr: number; lon: number; lat: number; dep: string }[] = [];
  // Total national : chaque code postal une seule fois (les groupes de grandes villes recouvrent des codes postaux)
  const seen = new Set<string>();
  let tot: [number, number, number] = [0, 0, 0];
  const deps = new Map<string, number>();
  const propres = kilosPropres(pest?.rows ?? []);
  const rows = [...(pest?.rows ?? [])].sort((a, b) => a[0].split("+").length - b[0].split("+").length);
  for (const [cp, kgkm2, kg, cmr, gly, , communes] of rows) {
    const cps = cp.split("+");
    const fresh = cps.every((c) => !seen.has(c));
    const locs = communes.map((c) => where.get(c)).filter((x): x is NonNullable<typeof x> => !!x);
    const dep = communes.length ? depOfInsee(communes[0]) : cp.slice(0, 2);
    if (fresh) {
      cps.forEach((c) => seen.add(c));
      tot = [tot[0] + kg, tot[1] + cmr, tot[2] + gly];
    }
    deps.set(dep, (deps.get(dep) ?? 0) + (propres.get(cp) ?? 0));
    if (!locs.length) continue;
    const lon = locs.reduce((s, l) => s + l.lon, 0) / locs.length;
    const lat = locs.reduce((s, l) => s + l.lat, 0) / locs.length;
    pts.push([r3(lon), r3(lat), kgkm2]);
    groupes.push({ cp, noms: locs.map((l) => l.nom), kgkm2, kg, gly, cmr, lon, lat, dep });
  }
  const total = pest?.total ?? tot;
  groupes.sort((a, b) => b.kgkm2 - a.kgkm2);
  const medKm2 = median(groupes.map((g) => g.kgkm2));
  const depsTop = [...deps.entries()].map(([code, kg]) => ({ code, nom: terr?.dep[code]?.nom ?? code, kg })).sort((a, b) => b.kg - a.kg);

  // Zooms sur deux vignobles : on additionne les groupes de codes postaux autour d'un point
  // (chaque code postal une seule fois, comme pour le total national)
  const zone = (lon: number, lat: number, km: number) => {
    const g = groupes.filter((x) => Math.hypot((x.lon - lon) * Math.cos((lat * Math.PI) / 180), x.lat - lat) * 111 <= km);
    const kg = g.reduce((s, x) => s + (propres.get(x.cp) ?? 0), 0);
    const n = new Set(g.flatMap((x) => x.cp.split("+"))).size;
    return { n, kg, top: g.slice(0, 5).map((x) => ({ nom: x.noms[0], plus: x.noms.length - 1, kgkm2: x.kgkm2 })) };
  };
  const libournais = zone(-0.16, 44.9, 15);
  const champagne = zone(4.0, 49.1, 25);

  // Rivières : glyphosate et son résidu AMPA
  let glyN = 0;
  let gly01 = 0;
  let glyQ = 0;
  let ampaN = 0;
  let ampa01 = 0;
  const glyPts: Pt[] = [];
  if (riv) {
    const [iGn, iGq, iGm, iAn, iAm] = ["gly_n", "gly_nq", "gly_max", "ampa_n", "ampa_max"].map((k) => col(riv, k));
    for (const r of riv.rows) {
      if (num(r[iGn])) {
        glyN++;
        if (num(r[iGq]) > 0) glyQ++;
        if (num(r[iGm]) > 0.1) gly01++;
        glyPts.push([r3(r[2] as number), r3(r[3] as number), r3(num(r[iGm]))]);
      }
      if (num(r[iAn])) {
        ampaN++;
        if (num(r[iAm]) > 0.1) ampa01++;
      }
    }
  }
  // Robinet : total des pesticides
  let robN = 0;
  let robOver = 0;
  if (eau) {
    const [iN, iMax] = ["pest_n", "pest_max"].map((k) => col(eau, k));
    for (const r of eau.rows) {
      if (!num(r[iN])) continue;
      robN++;
      if (num(r[iMax]) > 0.5) robOver++;
    }
  }
  return {
    annee: pest?.annee ?? null,
    pts,
    glyPts,
    total,
    estime: !pest?.total,
    medKm2: Math.round(medKm2),
    top: groupes.slice(0, 20).map((g) => ({ cp: g.cp, nom: g.noms[0], plus: g.noms.length - 1, kgkm2: g.kgkm2, kg: g.kg })),
    depsTop: depsTop.slice(0, 6),
    libournais,
    champagne,
    glyN,
    glyQ,
    gly01,
    ampaN,
    ampa01,
    robN,
    robOver,
  };
}

// ── Friches et sols pollués ───────────────────────────────────────────────

type Casias = { total: number; v: Record<string, [number, number, number]> };

export async function recitFriches() {
  "use cache";
  cacheLife("days");
  const [cas, sols, sis, eau, artif] = await Promise.all([
    loadData<Casias>("casias"),
    loadData<Table>("sols"),
    loadData<Table>("sis"),
    loadData<Table>("eau"),
    loadData<{ v: Record<string, unknown> }>("artif"),
  ]);
  const where = new Map<string, { nom: string; lon: number; lat: number }>();
  for (const r of eau?.rows ?? []) where.set(r[0] as string, { nom: r[1] as string, lon: r[2] as number, lat: r[3] as number });

  const casPts: Pt[] = [];
  const villes: { code: string; nom: string; n: number; km2: number }[] = [];
  // Communes actuelles : la liste complète vient d'artif.json (eau.json n'a que les communes analysées), et
  // CASIAS garde quelques codes de communes fusionnées, qui ne comptent pas dans la part.
  const actuelles = artif?.v ? new Set(Object.keys(artif.v)) : null;
  let communes = 0;
  for (const [code, [n, , km2]] of Object.entries(cas?.v ?? {})) {
    if (!n) continue;
    if (!actuelles || actuelles.has(code)) communes++;
    const w = where.get(code);
    if (!w) continue;
    casPts.push([r3(w.lon), r3(w.lat), km2 > 0 ? r1(n / km2) : 0]);
    villes.push({ code, nom: w.nom, n, km2 });
  }
  villes.sort((a, b) => b.n - a.n);
  const totalCom = actuelles?.size ?? 0;

  const solPts: Pt[] = [];
  const statuts = { enCours: 0, cloturee: 0 };
  const polluants = new Map<string, number>();
  if (sols) {
    for (const r of sols.rows) {
      const enCours = r[3] === "En cours";
      if (enCours) statuts.enCours++;
      else if (r[3] === "Clôturée") statuts.cloturee++;
      for (const p of (r[6] as string[]) ?? []) polluants.set(p, (polluants.get(p) ?? 0) + 1);
      // valeur : 2 = pollution en cours de traitement ou de surveillance, 1 = dossier clos
      solPts.push([r3(r[4] as number), r3(r[5] as number), enCours ? 2 : 1]);
    }
  }
  const sisPts: Pt[] = (sis?.rows ?? []).map((r) => [r3(r[4] as number), r3(r[5] as number), 1]);
  const usinesGaz = (sis?.rows ?? []).filter((r) => /usine (à|a) gaz/i.test(r[1] as string)).length;
  return {
    casPts,
    solPts,
    sisPts,
    total: cas?.total ?? 0,
    communes,
    totalCom,
    villes: villes.slice(0, 8),
    sols: sols?.rows.length ?? 0,
    statuts,
    polluants: [...polluants.entries()].sort((a, b) => b[1] - a[1]).slice(0, 7),
    sis: (sis as { total?: number } | null)?.total ?? sisPts.length, // un secteur a une ligne par commune
    usinesGaz,
  };
}

// ── NO₂ vu du satellite ───────────────────────────────────────────────────

type Sat = { lats: number[]; lons: number[]; values: (number | null)[]; debut: string; fin: string; jours: number; unite: string };
type Ind = Table;

export const VILLES: { nom: string; lon: number; lat: number }[] = [
  { nom: "Paris", lon: 2.352, lat: 48.857 },
  { nom: "Strasbourg", lon: 7.75, lat: 48.58 },
  { nom: "Lyon", lon: 4.84, lat: 45.76 },
  { nom: "Lille", lon: 3.06, lat: 50.63 },
  { nom: "Marseille", lon: 5.37, lat: 43.3 },
  { nom: "Grenoble", lon: 5.72, lat: 45.19 },
  { nom: "Nice", lon: 7.27, lat: 43.7 },
  { nom: "Toulouse", lon: 1.44, lat: 43.6 },
  { nom: "Bordeaux", lon: -0.58, lat: 44.84 },
  { nom: "Nantes", lon: -1.55, lat: 47.22 },
];

export async function recitNo2() {
  "use cache";
  cacheLife("days");
  const [sat, ind] = await Promise.all([loadData<Sat>("no2_sat"), loadData<Ind>("industrie")]);
  if (!sat) return null;
  const W = sat.lons.length;
  const dLat = sat.lats[1] - sat.lats[0];
  const dLon = sat.lons[1] - sat.lons[0];
  // moyenne des mailles valides dans un carré de 3 × 3 autour du point (≈ 10 km)
  const at = (lon: number, lat: number) => {
    const i = Math.round((lat - sat.lats[0]) / dLat);
    const j = Math.round((lon - sat.lons[0]) / dLon);
    const vals: number[] = [];
    for (let a = -1; a <= 1; a++)
      for (let b = -1; b <= 1; b++) {
        const ii = i + a;
        const jj = j + b;
        if (ii < 0 || jj < 0 || ii >= sat.lats.length || jj >= W) continue;
        const v = sat.values[ii * W + jj];
        if (v != null && v >= 0) vals.push(v);
      }
    return vals.length ? Math.round(vals.reduce((s, v) => s + v, 0) / vals.length) : null;
  };
  const villes = VILLES.map((v) => ({ ...v, v: at(v.lon, v.lat) })).filter((v): v is typeof v & { v: number } => v.v != null);
  villes.sort((a, b) => b.v - a.v);
  // Fond rural : médiane des mailles de la France métropolitaine (approximée par un cadre et des valeurs valides)
  const valid = sat.values.filter((v): v is number => v != null && v >= 0);
  const med = Math.round(median(valid));
  const campagne = [
    { nom: "Guéret (Creuse)", lon: 1.87, lat: 46.17 },
    { nom: "Mende (Lozère)", lon: 3.5, lat: 44.52 },
  ].map((v) => ({ ...v, v: at(v.lon, v.lat) }));
  // Maille la plus chargée de la grille, et la plus chargée en France (cadre métropolitain grossier)
  let maxI = 0;
  sat.values.forEach((v, k) => {
    if ((v ?? -1) > (sat.values[maxI] ?? -1)) maxI = k;
  });
  const maxPt = { lat: sat.lats[Math.floor(maxI / W)], lon: sat.lons[maxI % W], v: sat.values[maxI] ?? 0 };

  // Industrie : sites qui déclarent des oxydes d'azote (NOx) dans l'air
  const indPts: Pt[] = [];
  const topNox: { nom: string; commune: string; t: number }[] = [];
  let noxTot = 0;
  if (ind) {
    const [iNox, iLon, iLat] = ["nox", "lon", "lat"].map((k) => col(ind, k));
    for (const r of ind.rows) {
      const nox = num(r[iNox]);
      if (nox <= 0) continue;
      noxTot += nox;
      const lon = r[iLon] as number;
      const lat = r[iLat] as number;
      // métropole seulement pour la carte
      if (lat > 41 && lat < 52 && lon > -5.5 && lon < 10) indPts.push([r3(lon), r3(lat), Math.round(nox / 1000)]);
      topNox.push({ nom: r[1] as string, commune: r[2] as string, t: Math.round(nox / 1000) });
    }
  }
  topNox.sort((a, b) => b.t - a.t);
  return {
    villes,
    med,
    campagne,
    maxPt,
    debut: sat.debut,
    fin: sat.fin,
    jours: sat.jours,
    unite: sat.unite,
    indPts,
    topNox: topNox.slice(0, 6),
    indN: topNox.length,
    noxTot: Math.round(noxTot / 1000),
    annee: (ind?.annee as number) ?? null,
  };
}

// ── Niveau de vie ─────────────────────────────────────────────────────────

/** Qui vit près d'un site Seveso ou dans un air au-dessus du repère de l'OMS, selon le niveau de vie de sa commune. */
export async function recitNiveauVie() {
  "use cache";
  cacheLife("days");
  const d = await loadData<NiveauData>("niveau_vie");
  if (!d) throw new Error("niveau_vie.json absent");
  const deps = (...l: string[]) => partsNiveau(d, (c) => l.includes(depOfInsee(c.insee)));
  const part = (g: PartNiveau[], k: "usine" | "air") => g.reduce((s, x) => s + x[k] * x.pop, 0) / g.reduce((s, x) => s + x.pop, 0);
  const [tout, ville, campagne] = [partsNiveau(d), partsNiveau(d, (c) => !!c.ville), partsNiveau(d, (c) => !c.ville)];
  const [seineSaintDenis, hautsDeSeine, rhone] = [deps("93"), deps("92"), deps("69")];
  const poids = (g: PartNiveau[], k: number) => g[k].pop / g.reduce((s, x) => s + x.pop, 0);
  const parts = (k: "usine" | "air") => ({ tout: tout.map((g) => g[k]), ville: ville.map((g) => g[k]), campagne: campagne.map((g) => g[k]) });
  return {
    annee: d.annee,
    air: d.annees_air,
    sites: d.sites,
    bornes: d.bornes,
    sansNiveau: d.sans_niveau / d.population,
    parts: { usine: parts("usine"), air: parts("air") },
    ville: tout.map((g, k) => ville[k].pop / g.pop),
    seineSaintDenis: { usine: part(seineSaintDenis, "usine"), modestes: poids(seineSaintDenis, 0) },
    hautsDeSeine: { air: part(hautsDeSeine, "air"), aises: poids(hautsDeSeine, 4) },
    rhone: { modestes: rhone[0].usine, aises: rhone[4].usine },
  };
}

// ── Lumière la nuit ───────────────────────────────────────────────────────

/** nom, population, radiance annuelle, changements détectés (E extinction, R partielle ou rénovation, A rallumage, HT trop sombre), dates */
type Lum = [string, number, (number | null)[], string | null, string | null, string | null, string | null, string | null];
type LumDetail = { annees: number[]; france: { communes: number }; v: Record<string, Lum> };
type LumCarte = { v: Record<string, [number | null, number | null, number]> };
type ArtifDetail = {
  annees: number[];
  france: { ha: number; annuel: number[]; parts: { hab: number; act: number; infra: number; autre: number }; ocs: number; imp: number };
  dep: Record<string, [number, number, number]>;
  v: Record<string, [string, number | null, number | null, number | null, number | null, number | null, number | null, number[] | null, number | null, number | null, unknown, unknown]>;
};
const IDF = ["75", "77", "78", "91", "92", "93", "94", "95"];
const outremer = (code: string) => code.startsWith("97");

/** Dernière date d'une liste « 2017-09, 2023-10 » */
const dernierMois = (d: string | null) => (d ?? "").split(",").map((x) => x.trim()).sort().at(-1) ?? "";

async function lieux() {
  const eau = await loadData<Table>("eau");
  return new Map((eau?.rows ?? []).map((r) => [r[0] as string, { lon: r3(r[2] as number), lat: r3(r[3] as number) }]));
}

export async function recitNuit() {
  "use cache";
  cacheLife("days");
  const [d, carte, artif, ou] = await Promise.all([loadData<LumDetail>("lumiere-communes"), loadData<LumCarte>("lumiere"), loadData<ArtifDetail>("artif-communes"), lieux()]);
  if (!d || !carte || !artif) return null;
  const fin = d.annees.length - 1;
  // Lumière du pays : radiance moyenne de chaque commune, pesée par sa surface
  const parAn = d.annees.map(() => 0);
  let [idf, hexagone, idfHa, hexagoneHa] = [0, 0, 0, 0];
  const extPts: Pt[] = [];
  const ralPts: Pt[] = [];
  const c = { suivies: 0, extinctions: 0, partielles: 0, rallumages: 0, habitants: 0, hiver: 0 };
  const villes: { code: string; nom: string; evol: number; lon: number; lat: number; ext: boolean }[] = [];
  const vives: { code: string; nom: string; v: number }[] = [];
  for (const [code, [nom, pop, serie, ch, dExt, , dAban]] of Object.entries(d.v)) {
    const ha = artif.v[code]?.[6] ?? 0;
    serie.forEach((v, i) => (parAn[i] += (v ?? 0) * ha));
    const v1 = serie[fin] ?? 0;
    if (!outremer(code)) {
      hexagone += v1 * ha;
      hexagoneHa += ha;
      if (IDF.includes(depOfInsee(code))) {
        idf += v1 * ha;
        idfHa += ha;
      }
    }
    vives.push({ code, nom, v: v1 });
    const w = ou.get(code);
    // rallumée : l'abandon est l'événement le plus récent (quelques communes ont rallumé puis éteint de nouveau)
    const rallumee = !!ch?.includes("A") && dernierMois(dAban) > dernierMois(dExt);
    if (ch && ch !== "HT") c.suivies++;
    if (ch && ch !== "HT" && ch.includes("R")) c.partielles++;
    if (ch && ch !== "HT" && ch.includes("E")) {
      c.extinctions++;
      const mois = (dExt ?? "").slice(0, 7);
      if (mois >= "2022-09" && mois <= "2022-12") c.hiver++;
      if (w && mois) extPts.push([w.lon, w.lat, Number(mois.slice(0, 4))]);
      if (rallumee) {
        c.rallumages++;
        if (w) ralPts.push([w.lon, w.lat, 1]);
      } else c.habitants += pop;
    }
    const v0 = serie[0];
    if (pop > 100_000 && !outremer(code) && v0 && w) villes.push({ code, nom, evol: Math.round((v1 / v0 - 1) * 100), lon: w.lon, lat: w.lat, ext: !!ch && ch.includes("E") && !rallumee });
  }
  villes.sort((a, b) => a.evol - b.evol);
  vives.sort((a, b) => b.v - a.v);
  // évolutions publiées sur la carte : deux premières années contre deux dernières, communes assez lumineuses seulement
  const evols = Object.values(carte.v).flatMap((r) => (r[1] == null ? [] : [r[1]]));
  return {
    annees: d.annees,
    parAn: parAn.map((v) => Math.round((v / parAn[0]) * 100)),
    evol: Math.round((parAn[fin] / parAn[0] - 1) * 100),
    idfLumiere: Math.round((idf / hexagone) * 100),
    idfSurface: Math.round((idfHa / hexagoneHa) * 100),
    ...c,
    extPts,
    ralPts,
    villes,
    vives: vives.slice(0, 5),
    comparees: evols.length,
    moitie: evols.filter((e) => e <= -50).length,
    hausse: evols.filter((e) => e > 0).length,
  };
}

// ── Sols consommés ────────────────────────────────────────────────────────

export async function recitSols() {
  "use cache";
  cacheLife("days");
  const [d, terr, ou] = await Promise.all([loadData<ArtifDetail>("artif-communes"), loadData<Terr>("territoires"), lieux()]);
  if (!d) return null;
  const { annees, france, v } = d;
  const i21 = annees.indexOf(2021);
  const moy = (a: number[]) => a.reduce((s, x) => s + x, 0) / a.length;
  const ref = moy(france.annuel.slice(0, i21));
  // Communes qui perdent des habitants d'un recensement à l'autre (2011 et 2022), sur les mêmes années
  const moinsPts: Pt[] = [];
  const top: { code: string; nom: string; ha: number }[] = [];
  let [moinsN, moinsHa, tousHa] = [0, 0, 0];
  for (const [code, r] of Object.entries(v)) {
    const [nom, ha, , , , , , annuel, p0, p1] = r;
    if (ha) top.push({ code, nom, ha: Math.round(ha) });
    if (!annuel) continue;
    const ici = annuel.slice(0, i21 + 1).reduce((s, x) => s + x, 0);
    tousHa += ici;
    if (!p0 || !p1 || p1 >= p0 || !ici) continue;
    moinsN++;
    moinsHa += ici;
    const w = ou.get(code);
    // un point par commune au-dessus d'un hectare : les plus petites surfaces ne se verraient pas
    if (w && ici >= 1) moinsPts.push([w.lon, w.lat, r1(ici)]);
  }
  top.sort((a, b) => b.ha - a.ha);
  const total = Object.values(france.parts).reduce((s, x) => s + x, 0);
  const pct = (x: number) => Math.round((x / total) * 100);
  const nj = annees[annees.length - 1] % 4 ? 365 : 366;
  const der = france.annuel[france.annuel.length - 1];
  const deps = Object.entries(d.dep)
    .map(([code, [ha]]) => ({ code, nom: terr?.dep[code]?.nom ?? code, ha: Math.round(ha) }))
    .sort((a, b) => b.ha - a.ha);
  return {
    annees,
    annuel: france.annuel,
    ha: france.ha,
    paris: Math.round(france.ha / (v["75056"]?.[6] ?? 10_543)),
    derniere: annees[annees.length - 1],
    der,
    parJour: Math.round(der / nj),
    ref: Math.round(ref),
    depuis21: Math.round(moy(france.annuel.slice(i21))),
    cible: Math.round(ref / 2),
    baisseDer: Math.round((1 - der / ref) * 100),
    baisse21: Math.round((1 - moy(france.annuel.slice(i21)) / ref) * 100),
    parts: { hab: pct(france.parts.hab), act: pct(france.parts.act), infra: pct(france.parts.infra), autre: pct(france.parts.autre) },
    ocs: france.ocs,
    imp: france.imp,
    top: top.slice(0, 8),
    deps: deps.slice(0, 6),
    moinsPts,
    moinsN,
    moinsPart: Math.round((moinsHa / tousHa) * 100),
    moinsHa: Math.round(moinsHa),
  };
}

// ── Index ─────────────────────────────────────────────────────────────────

export async function recitsChiffres() {
  "use cache";
  cacheLife("days");
  const [n, p, f, a, v, l, s] = await Promise.all([recitNitrates(), recitPesticides(), recitFriches(), recitNo2(), recitNiveauVie(), recitNuit(), recitSols()]);
  const paris = a?.villes.find((v) => v.nom === "Paris");
  const creuse = a?.campagne[0];
  return {
    nitrates: { rivBzh: n.medBzh, rivFr: n.medFr, robOver: n.robOverN },
    pesticides: { tonnes: Math.round(p.total[0] / 1000), annee: p.annee },
    friches: { total: f.total, communes: f.communes },
    niveau: { modestes: v.parts.usine.tout[0], aises: v.parts.usine.tout[4] },
    no2: { ratio: paris?.v && creuse?.v ? Math.round(paris.v / creuse.v) : null },
    nuit: { evol: l?.evol ?? null, debut: l?.annees[0] ?? null },
    sols: { ha: s?.ha ?? null, debut: s?.annees[0] ?? null },
  };
}
