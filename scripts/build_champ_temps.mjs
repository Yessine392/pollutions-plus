// Séries par point de mesure pour toute la France, pour le champ continu du mode animation
// (src/components/animation). Dérivées à chaque build des fichiers par département
// public/data/tendances/dep/*.json : elles suivent donc la collecte data-tendances.yml.
//
// Sortie : public/data/carte/temps/<indicateur>.json
//   { annees: [2000, …], ref: 50, pts: [[lon, lat, i0, v, v, …], …] }
//   - i0 : indice de la première année mesurée (les années d'avant sont omises, comme les dernières sans mesure) ;
//   - v : valeur rapportée au repère, en centièmes (100 = le repère), -1 sans mesure cette année-là.
// Le robinet est placé au centre de la commune (contours de public/data/geo/communes.geojson).
//
// Usage : node scripts/build_champ_temps.mjs [dossier public/data]
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const root = process.argv[2] ?? join(import.meta.dirname, "..", "public", "data");
const depDir = join(root, "tendances", "dep");
const out = join(root, "carte", "temps");

/** indicateur → où lire la série, statistique (0 moyenne, 1 pire analyse) et repère */
export const SERIES = {
  robinet_no3: { src: "communes", champ: "no3", stat: 0, ref: 50 },
  robinet_no3_part: { src: "communes", champ: "no3", stat: 1, ref: 50 },
  robinet_pest_part: { src: "communes", champ: "pest", stat: 1, ref: 0.5 },
  robinet_pfas_part: { src: "communes", champ: "pfas", stat: 1, ref: 0.1 },
  riv_no3: { src: "rivieres", champ: "no3", stat: 0, ref: 50 },
  riv_gly_part: { src: "rivieres", champ: "gly", stat: 1, ref: 0.1 },
  nap_no3: { src: "nappes", champ: "no3", stat: 0, ref: 50 },
  air_no2: { src: "air", champ: "no2", ref: 10 },
  air_pm10: { src: "air", champ: "pm10", ref: 15 },
  air_pm25: { src: "air", champ: "pm25", ref: 5 },
};

/** Centre approximatif de chaque commune : moyenne des sommets de son plus grand anneau. */
function centres(geo) {
  const c = {};
  for (const f of geo.features) {
    const code = String(f.properties.code ?? f.properties.code_insee ?? f.properties.insee ?? "");
    if (!code) continue;
    if (!f.geometry) continue;
    const polys = f.geometry.type === "Polygon" ? [f.geometry.coordinates] : f.geometry.type === "MultiPolygon" ? f.geometry.coordinates : [];
    let best = null;
    for (const p of polys) if (!best || p[0].length > best.length) best = p[0];
    if (!best?.length) continue;
    let x = 0,
      y = 0;
    for (const [lon, lat] of best) {
      x += lon;
      y += lat;
    }
    c[code] = [Math.round((x / best.length) * 1e4) / 1e4, Math.round((y / best.length) * 1e4) / 1e4];
  }
  return c;
}

/** [lon, lat, i0, v…] pour une série alignée sur `annees`, ou null si elle n'a aucune mesure. */
export function encode(lon, lat, vals, ref) {
  const v = vals.map((x) => (x == null || !Number.isFinite(x) ? -1 : Math.max(0, Math.round((x / ref) * 100))));
  let a = 0;
  let b = v.length - 1;
  while (a <= b && v[a] < 0) a++;
  while (b >= a && v[b] < 0) b--;
  if (a > b) return null;
  return [lon, lat, a, ...v.slice(a, b + 1)];
}

export function build(deps, centresCommunes) {
  const res = {};
  for (const [k, s] of Object.entries(SERIES)) {
    let annees = null;
    const pts = [];
    for (const d of deps) {
      const an = s.src === "communes" ? d.annees.eau[s.champ] : s.src === "air" ? d.annees.air : d.annees[s.src][s.champ];
      if (!an?.length) continue;
      annees ??= an;
      // tous les départements partagent la même liste d'années ; sinon on aligne sur la première
      const idx = an.map((y) => annees.indexOf(y));
      const aligne = (serie) => {
        const o = new Array(annees.length).fill(null);
        serie.forEach((p, i) => {
          if (idx[i] >= 0) o[idx[i]] = p == null ? null : Array.isArray(p) ? p[s.stat ?? 0] : p;
        });
        return o;
      };
      if (s.src === "communes") {
        for (const [insee, c] of Object.entries(d.communes)) {
          const serie = c[s.champ];
          const pos = centresCommunes[insee];
          if (!serie || !pos) continue;
          const e = encode(pos[0], pos[1], aligne(serie), s.ref);
          if (e) pts.push(e);
        }
      } else {
        for (const st of Object.values(d[s.src])) {
          const serie = st[s.champ];
          if (!serie || st.lon == null || st.lat == null) continue;
          const e = encode(Math.round(st.lon * 1e4) / 1e4, Math.round(st.lat * 1e4) / 1e4, aligne(serie), s.ref);
          if (e) pts.push(e);
        }
      }
    }
    if (annees && pts.length) res[k] = { annees, ref: s.ref, pts };
  }
  return res;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  if (!existsSync(depDir)) {
    console.log("build_champ_temps : pas de séries par département, rien à faire");
    process.exit(0);
  }
  const deps = readdirSync(depDir)
    .filter((f) => f.endsWith(".json"))
    .sort()
    .map((f) => JSON.parse(readFileSync(join(depDir, f), "utf8")));
  const geoF = join(root, "geo", "communes.geojson");
  const cc = existsSync(geoF) ? centres(JSON.parse(readFileSync(geoF, "utf8"))) : {};
  mkdirSync(out, { recursive: true });
  for (const [k, d] of Object.entries(build(deps, cc))) {
    const s = JSON.stringify(d);
    writeFileSync(join(out, `${k}.json`), s);
    console.log(`carte/temps/${k}.json : ${d.pts.length} points, ${Math.round(s.length / 1024)} Ko`);
  }
}
