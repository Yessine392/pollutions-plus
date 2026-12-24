// Données complémentaires de la fiche commune : sol et géologie (radon, pesticides achetés, anciens
// sites industriels, zone vulnérable aux nitrates, chlordécone aux Antilles).
// Lit public/data/*.json côté serveur ; chaque fichier peut manquer (couche pas encore collectée).
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { cacheLife } from "next/cache";
import { codesDe } from "@/lib/communes";

const memo = new Map<string, Promise<unknown>>();
function load<T>(name: string): Promise<T | null> {
  if (!memo.has(name))
    memo.set(
      name,
      readFile(join(process.cwd(), "public", "data", `${name}.json`), "utf8")
        .then((t) => JSON.parse(t))
        .catch(() => null),
    );
  return memo.get(name) as Promise<T | null>;
}

function km(a: { lat: number; lon: number }, b: { lat: number; lon: number }) {
  const R = 6371;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLon = ((b.lon - a.lon) * Math.PI) / 180;
  const x = Math.sin(dLat / 2) ** 2 + Math.cos((a.lat * Math.PI) / 180) * Math.cos((b.lat * Math.PI) / 180) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(x));
}

type Ring = [number, number][];
function inRing(ring: Ring, x: number, y: number) {
  let ok = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) ok = !ok;
  }
  return ok;
}
function inGeom(g: { type: string; coordinates: unknown }, x: number, y: number) {
  const polys = (g.type === "MultiPolygon" ? g.coordinates : [g.coordinates]) as Ring[][];
  return polys.some((p) => inRing(p[0], x, y) && !p.slice(1).some((h) => inRing(h, x, y)));
}

type Pest = { annee: number; rows: [string, number, number, number, number, number, string[]][] };
type Casias = { v: Record<string, [number, number, number]> };
type Radon = { v: Record<string, 1 | 2 | 3> };
type Zv = { features: { properties: { bassin: string; maj: string }; geometry: { type: string; coordinates: unknown } }[] };
type Chlord = {
  debut: string;
  limite: number;
  annees: string[];
  rows: [string, string, "riv" | "nap", number, number, number, number, number, number, number, string, number | null, (number | null)[]][];
  robinet: Record<string, [string, number, number, number, number, number, string, number | null, (number | null)[]]>;
};

export type CommuneExtra = {
  drom: boolean;
  radon: 1 | 2 | 3 | null;
  pesticides: { annee: number; cp: string; communes: number; kg: number; kgKm2: number; cmr: number; gly: number } | null;
  casias: { n: number; actifs: number; parKm2: number } | null;
  zv: { bassin: string; maj: string } | false | null; // null : couche pas encore collectée
  chlordecone: {
    debut: string;
    limite: number;
    annees: string[];
    robinet: { n: number; nq: number; over: number; max: number; date: string } | null;
    proches: { nom: string; milieu: "riv" | "nap"; d: number; max: number; nq: number; n: number; annuel: (number | null)[] }[];
  } | null;
};

const DROM_ANTILLES = ["971", "972"];

export async function communeExtra(insee: string, here: { lon: number; lat: number }): Promise<CommuneExtra> {
  "use cache";
  cacheLife("days");
  const [radon, pest, casias, zv, chlord] = await Promise.all([
    load<Radon>("radon"),
    load<Pest>("pesticides"),
    load<Casias>("casias"),
    load<Zv>("nitrates_zv"),
    load<Chlord>("chlordecone"),
  ]);

  const pr = pest?.rows.find((r) => r[6].includes(insee));
  // radon.json et casias.json gardent les codes d'avant fusion, et les arrondissements de Paris, Lyon et Marseille :
  // on additionne les anciens sites et on retient le potentiel radon le plus élevé
  const codes = await codesDe(insee);
  const rd = codes.flatMap((c) => radon?.v[c] ?? []);
  const cas = codes.flatMap((c) => (casias?.v[c] ? [casias.v[c]] : []));
  const cs = cas.length ? { n: cas.reduce((a, x) => a + x[0], 0), actifs: cas.reduce((a, x) => a + x[1], 0), km2: cas.reduce((a, x) => a + x[2], 0) } : null;

  let zvHit: CommuneExtra["zv"] = null;
  if (zv && !insee.startsWith("97")) {
    // couche métropolitaine : rien à dire outre-mer
    zvHit = false;
    for (const f of zv.features)
      if (inGeom(f.geometry, here.lon, here.lat)) {
        zvHit = { bassin: f.properties.bassin, maj: f.properties.maj };
        break;
      }
  }

  let ch: CommuneExtra["chlordecone"] = null;
  if (chlord && DROM_ANTILLES.includes(insee.slice(0, 3))) {
    const rb = chlord.robinet[insee];
    ch = {
      debut: chlord.debut,
      limite: chlord.limite,
      annees: chlord.annees,
      robinet: rb ? { max: rb[1], n: rb[3], nq: rb[4], over: rb[5], date: rb[6] } : null,
      proches: chlord.rows
        .map((r) => ({ nom: r[1], milieu: r[2], d: km(here, { lon: r[3], lat: r[4] }), max: r[5], n: r[7], nq: r[8], annuel: r[12] }))
        .filter((x) => x.d < 8)
        .sort((a, b) => a.d - b.d)
        .slice(0, 4),
    };
  }

  return {
    drom: insee.startsWith("97"),
    radon: rd.length ? (Math.max(...rd) as 1 | 2 | 3) : null,
    pesticides: pr ? { annee: pest!.annee, cp: pr[0], communes: pr[6].length, kgKm2: pr[1], kg: pr[2], cmr: pr[3], gly: pr[4] } : null,
    casias: cs ? { n: cs.n, actifs: cs.actifs, parKm2: cs.km2 > 0 ? cs.n / cs.km2 : 0 } : null,
    zv: zvHit,
    chlordecone: ch,
  };
}
