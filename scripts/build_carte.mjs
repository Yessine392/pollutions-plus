// Fichiers allégés pour la carte, dérivés des fichiers nationaux de public/data à chaque build
// (npm run build les régénère : ils suivent donc toujours les collectes quotidiennes).
//
// - eau|rivieres|nappes-<polluant>.json : mêmes colonnes que le fichier complet, réduites à un
//   polluant (sans dernière valeur ni date), et seulement les lignes qui ont au moins une analyse. La carte n'affiche qu'un
//   polluant à la fois : PFAS du robinet passe de 3,3 Mo à 0,6 Mo (850 → 210 Ko compressés).
// - sols-carte.json : sites pollués sans le texte descriptif (colonne « extrait », 60 % du poids),
//   et sols-extraits.json { code: extrait }, lu seulement au premier survol d'un site.
//
// Usage : node scripts/build_carte.mjs [dossier public/data]
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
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
  console.log(sizes.map(([f, s]) => `${f} ${Math.round(s / 1024)} Ko`).join(" · "));
}
