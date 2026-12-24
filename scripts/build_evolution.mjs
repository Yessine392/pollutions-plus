// Vingt ans de nitrates : les points de mesure suivis du début à la fin, et leur écart entre les deux bouts de la
// période (carte en sequins de la vue Territoire). Dérivé à chaque build des séries par département
// public/data/tendances/dep/*.json : la carte suit donc la collecte data-tendances.yml.
//
// Un point compte s'il est mesuré au moins 4 années sur 5 au début, 4 sur 5 à la fin et 80 % des années en tout ;
// en rivière, une année ne vaut qu'à partir de 6 analyses (trois analyses d'hiver donnent une année très haute).
// `av` et `ap` : médiane des moyennes annuelles des cinq premières et des cinq dernières années complètes.
//
// Sortie : public/data/carte/evolution.json
//   { source, updated, annees, avant: [2000, 2004], apres: [2021, 2025], columns, rivieres: [[…]], nappes: [[…]] }
//
// Usage : node scripts/build_evolution.mjs [dossier public/data]
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const root = process.argv[2] ?? join(import.meta.dirname, "..", "public", "data");
const BOUT = 5; // années à chaque bout
const MIN_BOUT = 4;
const MIN_PART = 0.8;
export const MIN_ANALYSES = { rivieres: 6, nappes: 1 };
export const COLONNES = ["id", "nom", "dep", "lon", "lat", "av", "ap", "serie"];

const mediane = (l) => {
  const s = [...l].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
const dixieme = (v) => Math.round(v * 10) / 10;

/** Ligne d'un point ([moyenne, maximum, analyses] par année), ou null s'il n'est pas suivi du début à la fin. */
export function suivi(serie, minAnalyses) {
  const v = serie.map((x) => (x && x[2] >= minAnalyses ? x[0] : null));
  const mesures = (l) => l.filter((x) => x != null);
  const [av, ap] = [mesures(v.slice(0, BOUT)), mesures(v.slice(-BOUT))];
  if (av.length < MIN_BOUT || ap.length < MIN_BOUT || mesures(v).length < MIN_PART * v.length) return null;
  return { av: dixieme(mediane(av)), ap: dixieme(mediane(ap)), serie: v };
}

/** `deps` : contenu des fichiers tendances/dep/*.json. */
export function build(deps, partielle) {
  const res = { rivieres: [], nappes: [] };
  let annees = null;
  for (const [milieu, rows] of Object.entries(res)) {
    const vus = new Set();
    for (const d of deps) {
      const a = d.annees?.[milieu]?.no3;
      if (!a || String(d.dep).startsWith("97")) continue; // carte de métropole
      const n = a.filter((y) => y < partielle).length;
      annees ??= a.slice(0, n);
      for (const [id, s] of Object.entries(d[milieu] ?? {})) {
        const r = s.no3 && !vus.has(id) && suivi(s.no3.slice(0, n), MIN_ANALYSES[milieu]);
        if (!r) continue;
        vus.add(id);
        rows.push([id, s.nom, d.dep, s.lon, s.lat, r.av, r.ap, r.serie]);
      }
    }
  }
  return annees && { annees, avant: [annees[0], annees[BOUT - 1]], apres: [annees.at(-BOUT), annees.at(-1)], columns: COLONNES, ...res };
}

if (import.meta.filename === process.argv[1]) {
  const dir = join(root, "tendances", "dep");
  const france = join(root, "tendances", "france.json");
  if (!existsSync(dir) || !existsSync(france)) {
    console.log("build_evolution : pas de séries par département, rien à faire");
    process.exit(0);
  }
  const { updated, annee_partielle } = JSON.parse(readFileSync(france, "utf-8"));
  const deps = readdirSync(dir)
    .filter((f) => f.endsWith(".json"))
    .sort()
    .map((f) => JSON.parse(readFileSync(join(dir, f), "utf-8")));
  const d = build(deps, annee_partielle);
  if (!d?.rivieres.length || !d.nappes.length) throw new Error("build_evolution : aucun point suivi sur toute la période");
  mkdirSync(join(root, "carte"), { recursive: true });
  const texte = JSON.stringify({ source: "Hub'Eau (agences de l'eau, OFB, BRGM), Licence Ouverte 2.0", updated, ...d });
  writeFileSync(join(root, "carte", "evolution.json"), texte);
  console.log(`build_evolution : ${d.rivieres.length} points en rivière, ${d.nappes.length} dans les nappes, ${Math.round(texte.length / 1024)} Ko`);
}
