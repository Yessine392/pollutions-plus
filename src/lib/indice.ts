// Indice Pollutions+ : une note par commune, calculée à partir des données publiques déjà présentes dans public/data.
// Rien n'est inventé : chaque note est soit un rapport à une limite réglementaire (eau), soit un rang parmi les communes
// françaises (air, industrie, sols). La méthode est affichée sur le site (/methode#indice).
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { cacheLife } from "next/cache";
import { RIVER, WATER, type WaterKey, satAt, type SatData } from "@/lib/pollutants";

type Table = { columns: string[]; rows: (string | number | null | unknown[])[][]; [k: string]: unknown };

const memo = new Map<string, Promise<unknown>>();
export function loadData<T = Table>(name: string): Promise<T | null> {
  if (!memo.has(name)) {
    memo.set(
      name,
      readFile(join(process.cwd(), "public", "data", `${name}.json`), "utf8")
        .then((t) => JSON.parse(t) as T)
        .catch(() => null),
    );
  }
  return memo.get(name) as Promise<T | null>;
}

import { DOMAIN_KEYS, GRADE_POINTS, GRADES, type DomainKey, type Grade, type Indice, type Note } from "@/lib/indice-shared";
export * from "@/lib/indice-shared";

function ratioGrade(r: number): Grade {
  if (r <= 0.25) return "A";
  if (r <= 0.5) return "B";
  if (r <= 1) return "C";
  if (r <= 2) return "D";
  return "E";
}
function rankGrade(p: number): Grade {
  return GRADES[Math.min(4, Math.floor(p * 5))];
}
export function scoreGrade(s: number): Grade {
  if (s >= 80) return "A";
  if (s >= 65) return "B";
  if (s >= 50) return "C";
  if (s >= 35) return "D";
  return "E";
}

export function depOf(code: string) {
  return code.startsWith("97") ? code.slice(0, 3) : code.slice(0, 2);
}

const fr = (v: number, d = 2) => v.toLocaleString("fr-FR", { maximumFractionDigits: d });

// Grille de 0,1° pour les recherches de voisinage
class Grid<T> {
  cells = new Map<string, { lon: number; lat: number; v: T }[]>();
  add(lon: number, lat: number, v: T) {
    const k = `${Math.floor(lon * 10)}:${Math.floor(lat * 10)}`;
    let c = this.cells.get(k);
    if (!c) this.cells.set(k, (c = []));
    c.push({ lon, lat, v });
  }
  near(lon: number, lat: number, km: number) {
    const out: { d: number; v: T }[] = [];
    const rLat = Math.ceil(km / 11.1);
    const rLon = Math.ceil(km / (11.1 * Math.max(0.2, Math.cos((lat * Math.PI) / 180))));
    const x0 = Math.floor(lon * 10);
    const y0 = Math.floor(lat * 10);
    for (let dx = -rLon; dx <= rLon; dx++)
      for (let dy = -rLat; dy <= rLat; dy++) {
        const c = this.cells.get(`${x0 + dx}:${y0 + dy}`);
        if (!c) continue;
        for (const p of c) {
          const d = haversine(lat, lon, p.lat, p.lon);
          if (d <= km) out.push({ d, v: p.v });
        }
      }
    return out;
  }
}
function haversine(lat1: number, lon1: number, lat2: number, lon2: number) {
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const x = Math.sin(dLat / 2) ** 2 + Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.sin(dLon / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(x));
}

// Rang « strictement inférieur » : les ex aequo partagent la même note (0 site = A)
function ranker(values: number[]) {
  const sorted = [...values].sort((a, b) => a - b);
  return (v: number) => {
    let lo = 0;
    let hi = sorted.length;
    while (lo < hi) {
      const m = (lo + hi) >> 1;
      if (sorted[m] < v) lo = m + 1;
      else hi = m;
    }
    return lo / sorted.length;
  };
}

type Built = { list: Indice[]; byCode: Map<string, Indice> };
let built: Promise<Built> | null = null;

/** Calcule l'indice de toutes les communes (une fois par processus serveur, environ une seconde). */
export function allIndices(): Promise<Built> {
  built ??= build();
  return built;
}

async function build(): Promise<Built> {
  const [eau, ind, sols, riv, sat] = await Promise.all([
    loadData("eau"),
    loadData("industrie"),
    loadData("sols"),
    loadData("rivieres"),
    loadData<SatData>("no2_sat"),
  ]);
  if (!eau) return { list: [], byCode: new Map() };
  const c = eau.columns;
  const col = (k: string) => c.indexOf(k);

  const gInd = new Grid<number>();
  if (ind) {
    const ic = ind.columns;
    const iLon = ic.indexOf("lon");
    const iLat = ic.indexOf("lat");
    ind.rows.forEach((r, i) => gInd.add(r[iLon] as number, r[iLat] as number, i));
  }
  const gSols = new Grid<string>();
  if (sols) for (const r of sols.rows) gSols.add(r[4] as number, r[5] as number, String(r[1] || r[0]));
  const gRiv = new Grid<number>();
  const rc = riv?.columns ?? [];
  if (riv) riv.rows.forEach((r, i) => gRiv.add(r[2] as number, r[3] as number, i));

  type Raw = { code: string; nom: string; lon: number; lat: number; eau: Note; riviere: Note; no2: number | null; nInd: number; nSols: number };
  const raws: Raw[] = [];
  for (const row of eau.rows) {
    const code = row[0] as string;
    const lon = row[2] as number;
    const lat = row[3] as number;
    // Eau du robinet
    let worst: { k: WaterKey; r: number; v: number } | null = null;
    for (const k of Object.keys(WATER) as WaterKey[]) {
      if (!row[col(`${k}_n`)]) continue;
      const v = (row[col(`${k}_max`)] as number) ?? 0;
      const r = v / WATER[k].limit;
      if (!worst || r > worst.r) worst = { k, r, v };
    }
    const eauNote: Note = worst
      ? {
          grade: ratioGrade(worst.r),
          detail:
            worst.v > 0
              ? `${WATER[worst.k].short} : ${fr(worst.v, 3)} ${WATER[worst.k].unit}, ${fr(worst.r * 100, 0)} % de la limite`
              : "Rien de détecté sur 12 mois",
        }
      : null;
    // Rivière la plus proche
    let rivNote: Note = null;
    if (riv) {
      const near = gRiv.near(lon, lat, 15).sort((a, b) => a.d - b.d)[0];
      if (near) {
        const r = riv.rows[near.v];
        let w: { k: "no3" | "gly" | "ampa"; r: number; v: number } | null = null;
        for (const k of ["no3", "gly", "ampa"] as const) {
          const v = r[rc.indexOf(`${k}_max`)] as number | null;
          if (v == null) continue;
          const x = v / RIVER[k].ref;
          if (!w || x > w.r) w = { k, r: x, v };
        }
        if (w)
          rivNote = {
            grade: ratioGrade(w.r),
            detail: `${String(r[1]).slice(0, 40)} (${fr(near.d, 0)} km) · ${RIVER[w.k].short} ${fr(w.v, w.k === "no3" ? 0 : 3)} ${RIVER[w.k].unit}`,
          };
      }
    }
    const no2 = sat ? satAt(sat, lat, lon) : null;
    const nInd = gInd.near(lon, lat, 10).length;
    const nSols = new Set(gSols.near(lon, lat, 3).map((x) => x.v)).size;
    raws.push({ code, nom: row[1] as string, lon, lat, eau: eauNote, riviere: rivNote, no2, nInd, nSols });
  }

  const rNo2 = ranker(raws.filter((r) => r.no2 != null).map((r) => r.no2!));
  const rInd = ranker(raws.map((r) => r.nInd));
  const rSols = ranker(raws.map((r) => r.nSols));

  const list: Indice[] = raws.map((r) => {
    const notes: Record<DomainKey, Note> = {
      eau: r.eau,
      riviere: r.riviere,
      air: r.no2 == null ? null : { grade: rankGrade(rNo2(r.no2)), detail: `${fr(r.no2, 0)} µmol/m² de NO₂ en moyenne sur 30 jours` },
      industrie: {
        grade: rankGrade(rInd(r.nInd)),
        detail: r.nInd === 0 ? "Aucun site déclarant à moins de 10 km" : `${r.nInd} site${r.nInd > 1 ? "s" : ""} déclarant des rejets à moins de 10 km`,
      },
      sols: {
        grade: rankGrade(rSols(r.nSols)),
        detail: r.nSols === 0 ? "Aucun site pollué recensé à moins de 3 km" : `${r.nSols} site${r.nSols > 1 ? "s" : ""} pollué${r.nSols > 1 ? "s" : ""} à moins de 3 km`,
      },
    };
    const pts = DOMAIN_KEYS.map((k) => notes[k]).filter((n): n is NonNullable<Note> => !!n).map((n) => GRADE_POINTS[n.grade]);
    const score = Math.round(pts.reduce((a, b) => a + b, 0) / pts.length);
    return { code: r.code, nom: r.nom, dep: depOf(r.code), lon: r.lon, lat: r.lat, notes, score, grade: scoreGrade(score), rang: 0, nInd: r.nInd, nSols: r.nSols };
  });
  for (const x of list) x.rang = rankWorseThan(list, x.score);
  return { list, byCode: new Map(list.map((x) => [x.code, x])) };
}

let scoresSorted: number[] | null = null;
// Part des communes dont le score est strictement meilleur (plus élevé)
function rankWorseThan(list: Indice[], s: number) {
  scoresSorted ??= list.map((x) => x.score).sort((a, b) => a - b);
  let lo = 0;
  let hi = scoresSorted.length;
  while (lo < hi) {
    const m = (lo + hi) >> 1;
    if (scoresSorted[m] <= s) lo = m + 1;
    else hi = m;
  }
  return (scoresSorted.length - lo) / scoresSorted.length;
}

export async function indiceCommune(code: string): Promise<Indice | null> {
  "use cache";
  cacheLife("days");
  const { byCode } = await allIndices();
  return byCode.get(code) ?? null;
}
