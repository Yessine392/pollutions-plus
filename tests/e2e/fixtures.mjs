// Réponses factices pour les tests de bout en bout : la CI ne doit dépendre ni d'Open-Meteo,
// ni du LCSQA, ni des fonds de carte CARTO / IGN. Valeurs déterministes et plausibles.
import { readFileSync } from "node:fs";
import { gzipSync } from "node:zlib";

const step = 0.7;
const lats = Array.from({ length: Math.round((52.3 - 40.4) / step) + 1 }, (_, i) => +(40.4 + i * step).toFixed(2));
const lons = Array.from({ length: Math.round((11 - -7.2) / step) + 1 }, (_, i) => +(-7.2 + i * step).toFixed(2));
const VARS = { pm2_5: 12, pm10: 20, nitrogen_dioxide: 18, ozone: 60, alder_pollen: 0, birch_pollen: 0, grass_pollen: 0, olive_pollen: 0, mugwort_pollen: 0, ragweed_pollen: 0 };

export function airGrid(now = new Date()) {
  const pad = (n) => String(n).padStart(2, "0");
  const start = new Date(now.getTime() - 24 * 3600e3);
  start.setMinutes(0, 0, 0);
  const times = Array.from({ length: 96 }, (_, i) => {
    const d = new Date(start.getTime() + i * 3600e3);
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:00`;
  });
  const values = {};
  for (const [k, base] of Object.entries(VARS))
    values[k] = times.map((_, t) => {
      const row = [];
      for (const la of lats) for (const lo of lons) row.push(base ? Math.round(10 * base * (1 + 0.5 * Math.sin(la + t / 6) * Math.cos(lo / 2))) / 10 : 0);
      return row;
    });
  const wl = lats.filter((_, i) => i % 2 === 0);
  const wo = lons.filter((_, i) => i % 2 === 0);
  const n = wl.length * wo.length;
  const wind = { lats: wl, lons: wo, u: times.map(() => Array(n).fill(3)), v: times.map(() => Array(n).fill(1.5)) };
  // comme /api/air : les variables nulles partout (pollens hors saison) sont seulement nommées
  const zeros = Object.keys(values).filter((k) => !VARS[k]);
  for (const k of zeros) delete values[k];
  return { source: "test", generatedAt: now.toISOString(), times, lats, lons, values, wind, zeros };
}

/** Réponse de /api/air?zone=… : mêmes heures, grille de 0,4° de l'emprise demandée (ouest, sud, est, nord). */
export function airZone([o, s, e, n], now = new Date()) {
  const { times } = airGrid(now);
  const suite = (a, b) => Array.from({ length: Math.round((b - a) / 0.4) + 1 }, (_, i) => +(a + i * 0.4).toFixed(2));
  const lats = suite(s, n);
  const lons = suite(o, e);
  const champ = (base) => times.map(() => lats.flatMap((_, j) => lons.map((_, i) => +(base * (0.4 + i / lons.length + j / (2 * lats.length))).toFixed(1))));
  const plat = (v) => times.map(() => Array(lats.length * lons.length).fill(v));
  return { source: "test", generatedAt: now.toISOString(), times, lats, lons, values: { pm2_5: champ(10), pm10: champ(18), nitrogen_dioxide: champ(24), ozone: champ(50) }, wind: { lats, lons, u: plat(-5), v: plat(1) }, zeros: [] };
}

export function stationsLive(root = ".") {
  const meta = JSON.parse(readFileSync(`${root}/public/data/stations.json`, "utf8"));
  const t = new Date().toISOString().slice(0, 13) + ":00";
  const values = {};
  for (const [code] of meta.rows) values[code] = { nitrogen_dioxide: [21.5, t, 18.2], pm10: [17, t, 15], pm2_5: [9, t, 8.1], ozone: [55, t, null] };
  return { source: "test", updated: t, values };
}

// Fond de carte minimal : un fond et une couche « water » (le site insère ses couches sous l'eau)
export const basemapStyle = {
  version: 8,
  sources: { vide: { type: "geojson", data: { type: "FeatureCollection", features: [] } } },
  layers: [
    { id: "background", type: "background", paint: { "background-color": "#0a0f1c" } },
    { id: "water", type: "fill", source: "vide", paint: { "fill-color": "#050811" } },
  ],
};

// Branche toutes les réponses factices sur une page ou un contexte Playwright
export async function mockExternal(target, root = ".") {
  // compressé comme le ferait le CDN : les mesures de poids restent réalistes
  const air = gzipSync(JSON.stringify(airGrid()));
  const st = JSON.stringify(stationsLive(root));
  // Playwright essaie les routes de la plus récente à la plus ancienne : le blocage général d'abord
  await target.route(/cartocdn\.com|openstreetmap\.(org|fr)|opentopomap\.org|data\.geopf\.fr\/(tms|wmts)|arcgisonline\.com|maps\.eox\.at|gibs\.earthdata\.nasa\.gov|brgm\.fr|elevation-tiles-prod|tiles\.mapterhorn\.com|discomap\.eea\.europa\.eu/, (r) => r.abort());
  await target.route(/basemaps\.cartocdn\.com\/gl\/.*style\.json/, (r) => r.fulfill({ json: basemapStyle }));
  await target.route(/data\.geopf\.fr\/geocodage\/search/, (r) =>
    r.fulfill({
      json: {
        features: [{ geometry: { type: "Point", coordinates: [4.835, 45.758] }, properties: { label: "Lyon", city: "Lyon", citycode: "69123", type: "municipality", context: "69, Rhône, Auvergne-Rhône-Alpes" } }],
      },
    }),
  );
  await target.route(/data\.geopf\.fr\/geocodage\/reverse/, (r) => r.fulfill({ json: { features: [] } }));
  await target.route(/hubeau\.eaufrance\.fr/, (r) => r.fulfill({ json: { data: [], count: 0 } }));
  await target.route(/\/api\/air$/, (r) => r.fulfill({ body: air, headers: { "content-type": "application/json", "content-encoding": "gzip" } }));
  // grille fine absente : la carte garde la grille large
  await target.route(/\/api\/air\/fin/, (r) => r.fulfill({ status: 404, json: { error: "grille fine absente" } }));
  // le modèle dans la maille du lieu : une série plate, reconnaissable dans la fiche
  await target.route(/\/api\/air\/lieu\?/, (r) => {
    const { times } = airGrid();
    const plat = (v) => times.map(() => Array(16).fill(v));
    const q = new URL(r.request().url()).searchParams;
    const [lats, lons] = ["lat", "lon"].map((k) => [-1, 0, 1, 2].map((i) => +q.get(k) + i * 0.1));
    return r.fulfill({ json: { source: "test", times, lats, lons, values: { pm2_5: plat(11), pm10: plat(18), nitrogen_dioxide: plat(33), ozone: plat(44) } } });
  });
  await target.route(/\/api\/stations$/, (r) => r.fulfill({ body: st, contentType: "application/json" }));
}
