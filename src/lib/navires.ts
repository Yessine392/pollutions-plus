// Pollution de l'air par les navires dans les eaux françaises de métropole (scripts/build_navires.py) : lecture du
// fichier, couleurs, infobulle. Une corde est d'autant plus épaisse et sombre que les
// navires rejettent d'oxydes d'azote. Sans carte ni React ; le filet est noué dans filet.ts, dessiné dans filetLayer.ts.

export type NaviresData = {
  source: string;
  url: string;
  updated: string;
  annee: number;
  /** année des positions de navires : les grilles suivantes reprennent la même carte, à un facteur près par mer */
  annee_routes: number;
  annees: number[];
  mers: string[];
  /** tonnes par mer (dans l'ordre de `mers`) et par année */
  serie: Record<"nox" | "sox", number[][]>;
  /** particules fines de la dernière année, en tonnes */
  pm25: number;
  /** limite au large des eaux françaises, simplifiée */
  limite: [number, number][][];
  columns: string[];
  /** x, y (dixièmes de degré du coin sud-ouest), part de la maille dans nos eaux, mer, tonnes de NOx, SOx et PM2,5 */
  rows: [number, number, number, number, number, number, number][];
};

export const total = (d: NaviresData, k: "nox" | "sox", annee = d.annee) => d.serie[k].reduce((s, m) => s + m[d.annees.indexOf(annee)], 0);

/** Surface d'une maille de 0,1°, en km² */
export const km2 = (y: number) => 11.1195 ** 2 * Math.cos((((y + 0.5) / 10) * Math.PI) / 180);
/** Tonnes de NOx par km² et par an */
export const densite = (r: NaviresData["rows"][number]) => r[4] / km2(r[1]);

export const cleMaille = (r: NaviresData["rows"][number]) => `${r[0]}_${r[1]}`;
const index = new WeakMap<NaviresData, Map<string, number>>();
function lignes(d: NaviresData) {
  let m = index.get(d);
  if (!m) index.set(d, (m = new Map(d.rows.map((r, i) => [cleMaille(r), i]))));
  return m;
}
export const ligneNavires = (d: NaviresData, cle: string) => lignes(d).get(cle) ?? -1;
/** Maille sous un point, ou -1 hors de nos eaux */
export const mailleEn = (d: NaviresData, lon: number, lat: number) => ligneNavires(d, `${Math.floor(lon * 10)}_${Math.floor(lat * 10)}`);
export const centreMaille = (r: NaviresData["rows"][number]): [number, number] => [(r[0] + 0.5) / 10, (r[1] + 0.5) / 10];

/** Part des mailles françaises qui reçoivent moins que celle-ci (0 à 1) */
export function rang(d: NaviresData, i: number) {
  const v = densite(d.rows[i]);
  return d.rows.filter((r) => densite(r) < v).length / d.rows.length;
}

const VILLES: [string, number, number][] = [
  ["Dunkerque", 2.37, 51.04], ["Calais", 1.86, 50.96], ["Boulogne-sur-Mer", 1.6, 50.73], ["Dieppe", 1.08, 49.92], ["Fécamp", 0.37, 49.76],
  ["Le Havre", 0.11, 49.49], ["Caen", -0.36, 49.18], ["Cherbourg", -1.62, 49.64], ["Granville", -1.6, 48.84], ["Saint-Malo", -2.01, 48.65],
  ["Paimpol", -3.05, 48.78], ["Roscoff", -3.98, 48.73], ["Ouessant", -5.1, 48.46], ["Brest", -4.49, 48.39], ["Penmarc'h", -4.34, 47.81],
  ["Lorient", -3.37, 47.75], ["Belle-Île-en-Mer", -3.15, 47.35], ["Saint-Nazaire", -2.21, 47.27], ["Les Sables-d'Olonne", -1.79, 46.5],
  ["La Rochelle", -1.15, 46.16], ["Royan", -1.03, 45.62], ["Arcachon", -1.17, 44.65], ["Mimizan", -1.29, 44.21], ["Biarritz", -1.56, 43.48],
  ["Perpignan", 2.9, 42.7], ["Sète", 3.7, 43.4], ["Fos-sur-Mer", 4.94, 43.44], ["Marseille", 5.37, 43.3], ["Toulon", 5.93, 43.12],
  ["Saint-Tropez", 6.64, 43.27], ["Nice", 7.27, 43.7], ["Calvi", 8.76, 42.57], ["Bastia", 9.45, 42.7], ["Ajaccio", 8.74, 41.92], ["Bonifacio", 9.16, 41.39],
];
/** La ville de la côte la plus proche, et sa distance */
export function repere(lon: number, lat: number) {
  const dist = (x: number, y: number) => 111.195 * Math.hypot((x - lon) * Math.cos((lat * Math.PI) / 180), y - lat);
  const [nom, x, y] = VILLES.reduce((a, b) => (dist(b[1], b[2]) < dist(a[1], a[2]) ? b : a));
  return { nom, km: dist(x, y) };
}
export function nomMaille(r: NaviresData["rows"][number]) {
  const { nom, km } = repere(...centreMaille(r));
  const de = nom.startsWith("Le ") ? `du ${nom.slice(3)}` : nom.startsWith("Les ") ? `des ${nom.slice(4)}` : /^[AEIO]/.test(nom) ? `d'${nom}` : `de ${nom}`;
  return km < 12 ? `Devant ${nom}` : `À ${Math.round(km)} km ${de}`;
}
/** Autour de Marseille, l'inventaire compte six fois moins qu'à Fos pour une présence de navires voisine : sans doute trop bas */
export const tropBas = (r: NaviresData["rows"][number]) => {
  const [lon, lat] = centreMaille(r);
  return Math.hypot((lon - 5.34) * Math.cos((lat * Math.PI) / 180), lat - 43.33) * 111.195 < 13;
};

type Rgb = [number, number, number];
export const PLACES = [0, 0.18, 0.38, 0.58, 0.78, 1];
export const RAMPE = {
  papier: ["#F6E9C6", "#EBC063", "#E88A2A", "#CF3F27", "#7E1432", "#1E0B1C"],
  sombre: ["#4A6474", "#7E8A72", "#D0A048", "#F2792E", "#FF4F5E", "#FFD9CF"],
};
/** Bornes des classes de la légende et de la version à plat, en tonnes par km² et par an */
export const SEUILS_NAVIRES = [0.1, 0.5, 2, 5];
/** Bornes de l'échelle des couleurs et des épaisseurs, en tonnes par km² */
export const BAS = 0.08;
export const HAUT = 12;
const rgb = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)) as Rgb;
/** Place sur l'échelle des couleurs, de 0 à 1 (logarithmique : les routes portent cent fois plus que le large) */
export const placeNavires = (v: number) => Math.max(0, Math.min(1, Math.log(Math.max(v, 1e-4) / BAS) / Math.log(HAUT / BAS)));
export function teinteNavires(v: number, papier: boolean): Rgb {
  const t = placeNavires(v);
  const c = RAMPE[papier ? "papier" : "sombre"].map(rgb);
  const i = Math.max(1, PLACES.findIndex((p) => p >= t));
  const f = (t - PLACES[i - 1]) / (PLACES[i] - PLACES[i - 1]);
  return c[i].map((b, k) => c[i - 1][k] + (b - c[i - 1][k]) * f) as Rgb;
}
/** Une couleur par classe, prise au milieu de la classe */
export const couleursNavires = (papier: boolean) =>
  [0.06, 0.22, 1, 3.2, 9].map((v) => `#${teinteNavires(v, papier).map((x) => Math.round(x).toString(16).padStart(2, "0")).join("")}`);

const nb = (v: number, max = 1) => v.toLocaleString("fr-FR", { maximumFractionDigits: max });
/** « 1 240 t », « 3,2 t », « 80 kg » */
export const tonnesFr = (t: number) => (t >= 10 ? `${nb(t, 0)} t` : t >= 1 ? `${nb(t)} t` : `${nb(t * 1000, 0)} kg`);
export const densiteFr = (v: number) => (v >= 1 ? `${nb(v)} t par km²` : `${nb(Math.max(1, v * 1000), 0)} kg par km²`);

export function naviresHtml(d: NaviresData, i: number, papier: boolean) {
  const r = d.rows[i];
  const v = densite(r);
  const c = teinteNavires(v, papier).map(Math.round).join(",");
  const petit = (t: string) => `<div style="opacity:.8;font-size:12px;margin-top:2px">${t}</div>`;
  return (
    `<div style="font-weight:600">${nomMaille(r)}</div>${petit(d.mers[r[3]])}` +
    `<div style="font-size:12px;margin-top:3px"><span style="display:inline-block;width:8px;height:8px;border-radius:9px;background:rgb(${c})"></span> Oxydes d'azote : <b>${densiteFr(v)}</b> en ${d.annee}</div>` +
    petit("Estimation, pas une mesure") +
    `<div style="opacity:.55;font-size:10.5px;margin-top:5px">Cliquer : le détail de ces 8 km sur 11</div>`
  );
}

/** Mailles en carrés, pour la version à plat et le contour sous le pointeur */
export const carre = (r: NaviresData["rows"][number]): GeoJSON.Polygon => {
  const [x, y] = [r[0] / 10, r[1] / 10];
  return { type: "Polygon", coordinates: [[[x, y], [x + 0.1, y], [x + 0.1, y + 0.1], [x, y + 0.1], [x, y]]] };
};
export const naviresGeoJSON = (d: NaviresData): GeoJSON.FeatureCollection => ({
  type: "FeatureCollection",
  features: d.rows.map((r) => ({ type: "Feature", geometry: carre(r), properties: { v: densite(r) } })),
});
