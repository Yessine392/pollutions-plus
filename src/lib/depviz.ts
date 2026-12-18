// Données des visualisations par département (bulles, rideau, calendrier) : lues côté serveur
// dans public/data, agrégées sans rien estimer. Contours : public/data/geo/departements.geojson.
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { cacheLife } from "next/cache";

const read = <T>(rel: string) =>
  readFile(join(process.cwd(), "public", "data", rel), "utf8")
    .then((t) => JSON.parse(t) as T)
    .catch(() => null);

export type DepShape = { code: string; nom: string; d: string; cx: number; cy: number };
export const VIEW = { w: 1000, h: 960 };

const depOf = (insee: string) => (insee.startsWith("97") ? insee.slice(0, 3) : insee.slice(0, 2));

type Ring = [number, number][];
type Feat = { properties: { code: string; nom: string }; geometry: { type: "Polygon" | "MultiPolygon"; coordinates: Ring[] | Ring[][] } };

const mercY = (lat: number) => Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360));

/** Contours des départements projetés (Mercator ajusté au cadre), avec centre de gravité. */
export async function depShapes(): Promise<DepShape[]> {
  "use cache";
  cacheLife("days");
  const g = await read<{ features: Feat[] }>("geo/departements.geojson");
  if (!g) return [];
  const polys = (f: Feat): Ring[][] => (f.geometry.type === "Polygon" ? [f.geometry.coordinates as Ring[]] : (f.geometry.coordinates as Ring[][]));
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const f of g.features)
    for (const p of polys(f))
      for (const [lon, lat] of p[0]) {
        const y = mercY(lat);
        x0 = Math.min(x0, lon); x1 = Math.max(x1, lon); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
      }
  const kx = (Math.PI / 180);
  const s = Math.min((VIEW.w - 40) / ((x1 - x0) * kx), (VIEW.h - 40) / (y1 - y0));
  const ox = (VIEW.w - (x1 - x0) * kx * s) / 2;
  const oy = (VIEW.h - (y1 - y0) * s) / 2;
  const P = (lon: number, lat: number): [number, number] => [ox + (lon - x0) * kx * s, oy + (y1 - mercY(lat)) * s];
  return g.features.map((f) => {
    let d = "";
    let A = 0, CX = 0, CY = 0;
    for (const poly of polys(f))
      poly.forEach((ring, ri) => {
        let last: [number, number] | null = null;
        const pts: [number, number][] = [];
        for (const [lon, lat] of ring) {
          const q = P(lon, lat);
          if (last && Math.abs(q[0] - last[0]) + Math.abs(q[1] - last[1]) < 1.2) continue;
          pts.push(q);
          last = q;
        }
        if (pts.length < 3) return;
        d += "M" + pts.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join("L") + "Z";
        if (ri === 0)
          for (let i = 0; i < pts.length; i++) {
            const [ax, ay] = pts[i];
            const [bx, by] = pts[(i + 1) % pts.length];
            const c = ax * by - bx * ay;
            A += c; CX += (ax + bx) * c; CY += (ay + by) * c;
          }
      });
    return { code: f.properties.code, nom: f.properties.nom, d, cx: +(CX / (3 * A)).toFixed(1), cy: +(CY / (3 * A)).toFixed(1) };
  });
}

export type DepMetricKey = "pest" | "casias" | "co2" | "nox" | "pfas" | "no3";
export const DEP_METRICS: Record<DepMetricKey, { label: string; short: string; unit: string; how: string; color: string }> = {
  pest: { label: "Pesticides achetés", short: "Pesticides", unit: "t", how: "tonnes de substances actives achetées (BNV-D)", color: "#f472b6" },
  casias: { label: "Anciens sites industriels", short: "Friches", unit: "sites", how: "anciens sites industriels et activités de service recensés (CASIAS)", color: "#fbbf24" },
  co2: { label: "CO₂ rejeté par l'industrie", short: "CO₂", unit: "kt", how: "milliers de tonnes de CO₂ déclarées par les sites industriels (IREP)", color: "#fb923c" },
  nox: { label: "Oxydes d'azote industriels", short: "NOx", unit: "t", how: "tonnes d'oxydes d'azote déclarées par les sites industriels (IREP)", color: "#f87171" },
  pfas: { label: "Communes au-dessus de la limite PFAS", short: "PFAS", unit: "communes", how: "communes dont l'eau du robinet a dépassé 0,1 µg/L de PFAS en un an", color: "#a78bfa" },
  no3: { label: "Communes au-dessus de la limite nitrates", short: "Nitrates", unit: "communes", how: "communes dont l'eau du robinet a dépassé 50 mg/L de nitrates en un an", color: "#22d3ee" },
};

function inRing(x: number, y: number, r: Ring) {
  let ins = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const [xi, yi] = r[i];
    const [xj, yj] = r[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) ins = !ins;
  }
  return ins;
}

/** Totaux par département. Pesticides : chaque code postal compté une fois. Industrie : site rangé
 * dans le département qui contient ses coordonnées. Eau : pire résultat de l'année par commune. */
export async function depMetrics(): Promise<{ v: Record<string, Partial<Record<DepMetricKey, number>>>; sources: string[]; annees: { pest?: number; ind?: number } }> {
  "use cache";
  cacheLife("days");
  const v: Record<string, Partial<Record<DepMetricKey, number>>> = {};
  const add = (dep: string, k: DepMetricKey, x: number) => {
    const o = (v[dep] ??= {});
    o[k] = (o[k] ?? 0) + x;
  };
  const sources: string[] = [];
  const annees: { pest?: number; ind?: number } = {};

  const pest = await read<{ source: string; annee: number; rows: [string, number, number, number, number, number, string[]][] }>("pesticides.json");
  if (pest) {
    sources.push(pest.source);
    annees.pest = pest.annee;
    // les groupes de grandes villes réunissent plusieurs codes postaux déjà présents seuls : on ne garde que le reste
    const known = new Map<string, number>();
    for (const r of pest.rows) if (!r[0].includes("+")) known.set(r[0], r[2]);
    const seen = new Set<string>();
    for (const r of pest.rows) {
      const dep = depOf(r[6][0]);
      if (!r[0].includes("+")) add(dep, "pest", r[2] / 1000);
      else {
        const cps = r[0].split("+");
        const unk = cps.filter((c) => !known.has(c)).join("+");
        if (!unk || seen.has(unk)) continue;
        seen.add(unk);
        add(dep, "pest", Math.max(0, r[2] - cps.reduce((s, c) => s + (known.get(c) ?? 0), 0)) / 1000);
      }
    }
  }
  const cas = await read<{ source: string; v: Record<string, [number, number, number]> }>("casias.json");
  if (cas) {
    sources.push(cas.source);
    for (const [c, [n]] of Object.entries(cas.v)) add(depOf(c), "casias", n);
  }
  const eau = await read<{ source: string; columns: string[]; rows: (string | number | null)[][] }>("eau.json");
  if (eau) {
    sources.push(eau.source);
    const iC = eau.columns.indexOf("code");
    const iP = eau.columns.indexOf("pfas_max");
    const iN = eau.columns.indexOf("no3_max");
    for (const r of eau.rows) {
      const dep = depOf(String(r[iC]));
      if (typeof r[iP] === "number" && r[iP] > 0.1) add(dep, "pfas", 1);
      if (typeof r[iN] === "number" && r[iN] > 50) add(dep, "no3", 1);
    }
  }
  const ind = await read<{ source: string; annee: number; columns: string[]; rows: (string | number | null)[][] }>("industrie.json");
  const g = await read<{ features: Feat[] }>("geo/departements.geojson");
  if (ind && g) {
    sources.push(ind.source);
    annees.ind = ind.annee;
    const c = ind.columns;
    const iLon = c.indexOf("lon"), iLat = c.indexOf("lat"), iCo2 = c.indexOf("co2"), iNox = c.indexOf("nox");
    const boxes = g.features.map((f) => {
      const rings = (f.geometry.type === "Polygon" ? [f.geometry.coordinates as Ring[]] : (f.geometry.coordinates as Ring[][])).map((p) => p[0]);
      let a = Infinity, b = -Infinity, cc = Infinity, dd = -Infinity;
      for (const r of rings) for (const [x, y] of r) { a = Math.min(a, x); b = Math.max(b, x); cc = Math.min(cc, y); dd = Math.max(dd, y); }
      return { code: f.properties.code, rings, bb: [a, b, cc, dd] };
    });
    for (const r of ind.rows) {
      const x = r[iLon] as number, y = r[iLat] as number;
      const hit = boxes.find((b) => x >= b.bb[0] && x <= b.bb[1] && y >= b.bb[2] && y <= b.bb[3] && b.rings.some((ring) => inRing(x, y, ring)));
      if (!hit) continue;
      if (typeof r[iCo2] === "number") add(hit.code, "co2", r[iCo2] / 1e6);
      if (typeof r[iNox] === "number") add(hit.code, "nox", r[iNox] / 1000);
    }
  }
  return { v, sources, annees };
}

export type RivMois = {
  months: string[];
  refs: Record<string, number>;
  bassins: Record<string, string>;
  dep: Record<string, Record<string, [number, number, number | null][]>>;
  depReg: Record<string, string>;
  regNom: Record<string, string>;
  source: string;
};

/** Séries mensuelles des rivières par département ([analyses, dépassements, moyenne]). */
export async function rivMois(): Promise<RivMois | null> {
  "use cache";
  cacheLife("days");
  const d = await read<{ months: string[]; refs: Record<string, number>; bassins: Record<string, string>; dep: RivMois["dep"] }>("rivieres_mois.json");
  const t = await read<{ dep: Record<string, { reg?: string }>; reg: Record<string, { nom: string }> }>("territoires.json");
  if (!d) return null;
  const depReg: Record<string, string> = {};
  for (const [c, x] of Object.entries(t?.dep ?? {})) if (x.reg) depReg[c] = x.reg;
  const regNom: Record<string, string> = {};
  for (const [c, x] of Object.entries(t?.reg ?? {})) regNom[c] = x.nom;
  return { months: d.months, refs: d.refs, bassins: d.bassins, dep: d.dep, depReg, regNom, source: "Hub'Eau, qualité des cours d'eau (agences de l'eau, OFB)" };
}
