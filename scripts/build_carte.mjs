// Fichiers allégés pour la carte, dérivés des fichiers nationaux de public/data à chaque build
// (npm run build les régénère : ils suivent donc toujours les collectes quotidiennes).
//
// - eau|rivieres|nappes-<polluant>.json : mêmes colonnes que le fichier complet, réduites à un
//   polluant (sans dernière valeur ni date), et seulement les lignes qui ont au moins une analyse. La carte n'affiche qu'un
//   polluant à la fois : PFAS du robinet passe de 3,3 Mo à 0,6 Mo (850 → 210 Ko compressés).
// - sols-carte.json : sites pollués sans le texte descriptif (colonne « extrait », 60 % du poids),
//   et sols-extraits.json { code: extrait }, lu seulement au premier survol d'un site.
// - reseau.json : le réseau hydrographique détaillé (geo/reseau.json, HydroRIVERS) avec, pour chaque
//   tronçon et chaque paramètre suivi en rivière, la moyenne de la station la plus proche le long du
//   réseau (jusqu'à PORTEE_KM en amont ou en aval), rapportée au repère, et la distance à cette station.
//
// Usage : node scripts/build_carte.mjs [dossier public/data]
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const root = process.argv[2] ?? join(import.meta.dirname, "..", "public", "data");
const out = join(root, "carte");
mkdirSync(out, { recursive: true });

const read = (f) => JSON.parse(readFileSync(join(root, f), "utf8"));
const write = (f, d) => {
  const s = JSON.stringify(d);
  writeFileSync(join(out, f), s);
  return s.length;
};
const BASE = ["code", "nom", "lon", "lat"];
const DROP = ["last", "date"];
const round = (v, d) => (typeof v === "number" ? Math.round(v * 10 ** d) / 10 ** d : v);

export function splitByKey(d) {
  const c = d.columns;
  const keys = c.filter((x) => x.endsWith("_n")).map((x) => x.slice(0, -2));
  const base = BASE.map((b) => c.indexOf(b));
  if (base.some((i) => i < 0)) throw new Error(`colonnes de base absentes : ${c.join(",")}`);
  const res = {};
  for (const k of keys) {
    // dernière valeur et date de prélèvement : utiles à la fiche lieu (fichier complet), pas à la carte
    const idx = c.map((x, i) => (x.startsWith(`${k}_`) && !DROP.some((s) => x === `${k}_${s}`) ? i : -1)).filter((i) => i >= 0);
    const iN = c.indexOf(`${k}_n`);
    const cols = [...base, ...idx];
    const { columns: _c, rows: _r, ...meta } = d;
    res[k] = {
      ...meta,
      columns: cols.map((i) => c[i]),
      // coordonnées à 4 décimales (une dizaine de mètres) : invisible à l'échelle de la carte
      rows: d.rows.filter((r) => r[iN]).map((r) => cols.map((i, j) => (j === 2 || j === 3 ? round(r[i], 4) : r[i]))),
    };
  }
  return res;
}

export function splitSols(d) {
  const iEx = d.columns.indexOf("extrait");
  if (iEx < 0) return { carte: d, extraits: {} };
  const { rows, columns, ...meta } = d;
  const extraits = {};
  for (const r of rows) if (r[iEx]) extraits[r[0]] = r[iEx];
  return { carte: { ...meta, columns: columns.filter((_, i) => i !== iEx), rows: rows.map((r) => r.filter((_, i) => i !== iEx)) }, extraits };
}

const RIV_KEYS = ["no3", "gly", "ampa"];
const RIV_REFS = { no3: 50, gly: 0.1, ampa: 0.1 };
const PORTEE_KM = 25; // au-delà, un tronçon n'a pas de valeur (gris)
const ACCROCHE_KM = 1.5; // distance maximale d'une station au tracé

/** Décode un tracé en différences (entiers au 1/10 000 de degré) en [lon, lat]. */
export function decodeTrace(flat) {
  const pts = [];
  let x = 0;
  let y = 0;
  for (let i = 0; i < flat.length; i += 2) {
    x += flat[i];
    y += flat[i + 1];
    pts.push([x / 1e4, y / 1e4]);
  }
  return pts;
}

const kmBetween = (a, b) => {
  const k = Math.cos(((a[1] + b[1]) / 2) * (Math.PI / 180));
  return Math.hypot((a[0] - b[0]) * 111.32 * k, (a[1] - b[1]) * 110.57);
};

/** Le réseau coloré par les stations de rivière : voir l'en-tête. */
export function reseauCarte(reseau, riv) {
  const tr = reseau.troncons;
  const n = tr.length;
  const pts = tr.map((t) => decodeTrace(t[4]));
  const len = pts.map((p) => p.slice(1).reduce((s, q, i) => s + kmBetween(p[i], q), 0));
  const index = new Map(tr.map((t, i) => [t[0], i]));
  // voisins dans le réseau : aval et amont, avec la distance entre les milieux des tronçons
  const voisins = Array.from({ length: n }, () => []);
  tr.forEach((t, i) => {
    const j = index.get(t[1]);
    if (j === undefined) return;
    const d = (len[i] + len[j]) / 2;
    voisins[i].push([j, d]);
    voisins[j].push([i, d]);
  });
  // index spatial des sommets (cases de 0,05°)
  const cell = (x, y) => `${Math.floor(x / 0.05)},${Math.floor(y / 0.05)}`;
  const grid = new Map();
  pts.forEach((p, i) => {
    for (const q of p) {
      const c = cell(q[0], q[1]);
      if (!grid.has(c)) grid.set(c, new Set());
      grid.get(c).add(i);
    }
  });
  const segDist = (p, a, b) => {
    const k = Math.cos(p[1] * (Math.PI / 180));
    const ax = (a[0] - p[0]) * 111.32 * k, ay = (a[1] - p[1]) * 110.57;
    const bx = (b[0] - p[0]) * 111.32 * k, by = (b[1] - p[1]) * 110.57;
    const dx = bx - ax, dy = by - ay;
    const L = dx * dx + dy * dy;
    const t = L ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / L)) : 0;
    return Math.hypot(ax + t * dx, ay + t * dy);
  };
  const c = riv.columns;
  const cols = { lon: c.indexOf("lon"), lat: c.indexOf("lat") };
  const out = tr.map((t, i) => [t[4], t[2], t[3], Math.round(len[i] * 10) / 10]);
  for (const k of RIV_KEYS) {
    const iMoy = c.indexOf(`${k}_moy`);
    const iN = c.indexOf(`${k}_n`);
    const sum = new Float64Array(n);
    const cnt = new Uint16Array(n);
    if (iMoy >= 0 && iN >= 0)
      for (const r of riv.rows) {
        if (!r[iN] || typeof r[iMoy] !== "number") continue;
        const p = [r[cols.lon], r[cols.lat]];
        let best = ACCROCHE_KM;
        let bi = -1;
        const cx = Math.floor(p[0] / 0.05), cy = Math.floor(p[1] / 0.05);
        for (let dx = -1; dx <= 1; dx++)
          for (let dy = -1; dy <= 1; dy++)
            for (const i of grid.get(`${cx + dx},${cy + dy}`) ?? []) {
              const q = pts[i];
              for (let s = 0; s < q.length - 1; s++) {
                const d = segDist(p, q[s], q[s + 1]);
                // à distance presque égale, le plus gros cours d'eau l'emporte (stations sur les confluences)
                if (d < best - 0.2 || (d < best + 0.2 && bi >= 0 && tr[i][3] > tr[bi][3] && d < ACCROCHE_KM)) {
                  best = Math.min(best, d);
                  bi = i;
                }
              }
            }
        if (bi >= 0) {
          sum[bi] += r[iMoy] / RIV_REFS[k];
          cnt[bi]++;
        }
      }
    // propagation le long du réseau : la station la plus proche (Dijkstra multi-sources, tas simple)
    const dist = new Float64Array(n).fill(Infinity);
    const val = new Float64Array(n).fill(-1);
    const heap = [];
    const push = (d, i) => {
      heap.push([d, i]);
      let j = heap.length - 1;
      while (j > 0) {
        const p = (j - 1) >> 1;
        if (heap[p][0] <= heap[j][0]) break;
        [heap[p], heap[j]] = [heap[j], heap[p]];
        j = p;
      }
    };
    const pop = () => {
      const top = heap[0];
      const last = heap.pop();
      if (heap.length) {
        heap[0] = last;
        let j = 0;
        for (;;) {
          const l = 2 * j + 1, r = l + 1;
          let m = j;
          if (l < heap.length && heap[l][0] < heap[m][0]) m = l;
          if (r < heap.length && heap[r][0] < heap[m][0]) m = r;
          if (m === j) break;
          [heap[m], heap[j]] = [heap[j], heap[m]];
          j = m;
        }
      }
      return top;
    };
    for (let i = 0; i < n; i++)
      if (cnt[i]) {
        dist[i] = 0;
        val[i] = sum[i] / cnt[i];
        push(0, i);
      }
    while (heap.length) {
      const [d, i] = pop();
      if (d > dist[i]) continue;
      for (const [j, w] of voisins[i]) {
        const nd = d + w;
        if (nd <= PORTEE_KM && nd < dist[j]) {
          dist[j] = nd;
          val[j] = val[i];
          push(nd, j);
        }
      }
    }
    for (let i = 0; i < n; i++) out[i].push(val[i] < 0 ? -1 : Math.round(val[i] * 1000) / 1000, dist[i] === Infinity ? -1 : Math.round(dist[i]));
  }
  return {
    source: reseau.source,
    url: reseau.url,
    refs: RIV_REFS,
    portee_km: PORTEE_KM,
    colonnes: ["trace", "dist_km", "debit_m3s", "long_km", ...RIV_KEYS.flatMap((k) => [k, `${k}_km`])],
    troncons: out,
  };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const sizes = [];
  for (const f of ["eau", "rivieres", "nappes"]) {
    try {
      for (const [k, d] of Object.entries(splitByKey(read(`${f}.json`)))) sizes.push([`${f}-${k}.json`, write(`${f}-${k}.json`, d)]);
    } catch (e) {
      console.warn(`${f}.json ignoré : ${e.message}`);
    }
  }
  try {
    const { carte, extraits } = splitSols(read("sols.json"));
    sizes.push(["sols-carte.json", write("sols-carte.json", carte)]);
    sizes.push(["sols-extraits.json", write("sols-extraits.json", extraits)]);
  } catch (e) {
    console.warn(`sols.json ignoré : ${e.message}`);
  }
  try {
    if (existsSync(join(root, "geo", "reseau.json"))) sizes.push(["reseau.json", write("reseau.json", reseauCarte(read("geo/reseau.json"), read("rivieres.json")))]);
  } catch (e) {
    console.warn(`réseau hydrographique ignoré : ${e.message}`);
  }
  console.log(sizes.map(([f, s]) => `${f} ${Math.round(s / 1024)} Ko`).join(" · "));
}
