// Les ondes des antennes en cordes vibrantes : la France est une table d'harmonie, une corde la traverse tous
// les 36 km (de moins en moins en approchant) et chaque ventre de corde résume les mesures de son secteur.
// Son écart suit la mesure la plus forte : à LIMITE V/m, la plus basse des limites légales, il touche la corde
// voisine. Ici la disposition et les secteurs, sans carte ni React ; le dessin est dans cordesLayer.ts.
import { type Repere, enMercator, kmParUnite, repereEn } from "./repere.ts";

/** Fichier de scripts/build_ondes.py : aucune adresse, des cases de 0,01 degré. */
export type OndesData = {
  source: string;
  url: string;
  updated: string;
  debut: string;
  /** à partir de ce niveau (V/m), la valeur est exacte et l'avis du laboratoire est connu */
  detail: number;
  n: number;
  sous1: number;
  sous6: number;
  detaillees: number;
  non_conformes: number;
  /** nom, lon, lat, habitants : les plus peuplées d'abord */
  villes: [string, number, number, number][];
  columns: string[];
  /** lon, lat, mesures, dont 1 V/m et plus, plus forte (V/m, arrondie à l'unité inférieure sous `detail`), dont non conformes */
  rows: [number, number, number, number, number, number][];
};

/** Limites légales : 28 à 87 V/m selon la fréquence (décret 2002-775). */
export const LIMITE = 28;
/** Valeur d'attention de l'ANFR : au-delà, une mesure détaillée par fréquence est faite. */
export const ATTENTION = 6;

/** Écart entre deux cordes, en km ; un ventre est deux fois plus long. */
export const PAS = [36, 18, 9, 4.5, 2.25] as const;
export const DERNIER = PAS.length - 1;
const PAS_ECRAN = 17; // pixels entre deux cordes en deçà desquels on garde l'écart plus large
const FONDU = 0.18; // part d'un niveau pendant laquelle les deux écarts se croisent

export type Zone = { id: string; emprise: readonly [number, number, number, number]; rep: Repere; origine: [number, number] };
const zone = (id: string, emprise: Zone["emprise"]): Zone => {
  const [o, s, e, n] = emprise;
  const rep = repereEn((o + e) / 2, (s + n) / 2);
  const [x, y] = rep.vers(...enMercator(o, n));
  // en métropole, la même origine que la maquette ; ailleurs, le coin nord-ouest
  return { id, emprise, rep, origine: id === "fr" ? [0, 7240] : [Math.floor(x), Math.ceil(y)] };
};
export const ZONES: Zone[] = [
  zone("fr", [-5.6, 41.2, 9.8, 51.3]),
  zone("gp", [-61.95, 15.75, -60.95, 16.6]),
  zone("mq", [-61.3, 14.3, -60.75, 14.95]),
  zone("gf", [-54.75, 2, -51.5, 6]),
  zone("re", [55.1, -21.5, 55.95, -20.75]),
  zone("yt", [44.9, -13.1, 45.4, -12.5]),
];
const dans = ([o, s, e, n]: Zone["emprise"], lon: number, lat: number) => lon >= o && lon <= e && lat >= s && lat <= n;
export const zoneEn = (lon: number, lat: number) => ZONES.find((z) => dans(z.emprise, lon, lat)) ?? null;

/** Écart à dessiner à ce zoom, et part du suivant pendant le fondu ; `kmPx` : pixels pour un kilomètre. */
export function niveauxEn(kmPx: number): { bas: number; haut: number; t: number } {
  const f = Math.max(0, Math.min(DERNIER, Math.log2((PAS[0] * kmPx) / PAS_ECRAN)));
  const haut = Math.floor(f);
  const t = Math.min(1, (f - haut) / FONDU);
  return haut === 0 || f === DERNIER ? { bas: haut, haut, t: 1 } : { bas: haut - 1, haut, t: t * t * (3 - 2 * t) };
}

export type Bilan = { n: number; n1: number; max: number; nc: number };
/** Teintes d'un ventre : moins de 5 mesures, puis part des mesures à 1 V/m et plus. */
export const PARTS = [0.2, 0.4, 0.6];
export const PEU = 5;
export const classe = (b: Bilan) => (b.n < PEU ? 0 : 1 + PARTS.filter((p) => b.n1 / b.n >= p).length);
export const ENCRES = {
  papier: { classes: ["#3F5563", "#08758A", "#1C46AE", "#6417A0", "#C10A78"], vide: "#8C7A5C", bois: ["#EFD3A2", "#C99A5F"], bord: "#3A2218", cheville: "#C9973F" },
  sombre: { classes: ["#A9BBC7", "#45D0DC", "#7FA6FF", "#C08BFF", "#FF6FB8"], vide: "#8B7762", bois: ["#3A2619", "#22140D"], bord: "#0C0705", cheville: "#D8AC5A" },
} as const;
export const encreCordes = (papier: boolean) => ENCRES[papier ? "papier" : "sombre"];

/** À plat : la mesure la plus forte de chaque case. */
export const PALIERS = [0, 1, 3, ATTENTION, LIMITE];
const PALIERS_COULEURS = { papier: ["#7FB9B4", "#2D86A8", "#3A4FA8", "#7A1F9A", "#C10A78"], sombre: ["#2F6F78", "#45B7D0", "#7FA6FF", "#C08BFF", "#FF6FB8"] };
export const couleursPaliers = (papier: boolean) => PALIERS_COULEURS[papier ? "papier" : "sombre"];
export const palier = (max: number) => PALIERS.filter((p) => max >= p).length - 1;
export const MOTS_PALIERS = ["moins de 1 V/m", "1 à 3 V/m", "3 à 6 V/m", "6 à 28 V/m", "28 V/m et plus"];

const vide = (): Bilan => ({ n: 0, n1: 0, max: 0, nc: 0 });
type Place = Bilan & { x: number; y: number };
const places = new WeakMap<OndesData, Map<string, Place[]>>();
/** Les cases de mesure d'une zone, en km ; calculées une fois par fichier. */
function placesDe(d: OndesData, z: Zone): Place[] {
  let par = places.get(d);
  if (!par) places.set(d, (par = new Map()));
  let l = par.get(z.id);
  if (!l) {
    l = [];
    for (const [lon, lat, n, n1, max, nc] of d.rows) {
      if (!dans(z.emprise, lon, lat)) continue;
      const [x, y] = z.rep.vers(...enMercator(lon, lat));
      l.push({ x, y, n, n1, max, nc });
    }
    par.set(z.id, l);
  }
  return l;
}

const caseDe = (z: Zone, k: number, x: number, y: number): [number, number] => [Math.floor((x - z.origine[0]) / PAS[k]), Math.floor((z.origine[1] - y) / (2 * PAS[k]))];
const cleDe = (z: Zone, k: number, i: number, j: number) => `${z.id}_${k}_${i}_${j}`;

/** Clé du secteur qui contient ce lieu, pour cet écart de cordes ; null hors des territoires couverts. */
export function cleEn(lon: number, lat: number, k: number): string | null {
  const z = zoneEn(lon, lat);
  return z && cleDe(z, k, ...caseDe(z, k, ...z.rep.vers(...enMercator(lon, lat))));
}

/** `zoom` : celui où les cordes ont cet écart */
export type Secteur = Bilan & { cle: string; pas: number; lon: number; lat: number; zoom: number; nom: string };
const versLonLat = (z: Zone, x: number, y: number): [number, number] => {
  const [mx, my] = z.rep.depuis(x, y);
  return [mx * 360 - 180, (Math.atan(Math.sinh((0.5 - my) * 2 * Math.PI)) * 180) / Math.PI];
};

/** « du Mans », « des Ulis », « d'Orléans », « de Lyon » */
export const de = (nom: string) => (/^Le /.test(nom) ? `du ${nom.slice(3)}` : /^Les /.test(nom) ? `des ${nom.slice(4)}` : /^[AEÉÈÊIÎOÔUYH]/i.test(nom) ? `d'${nom}` : `de ${nom}`);

/** Le secteur que désigne une clé, avec ses mesures et la ville qui le situe ; null si la clé n'a pas de sens. */
export function secteurDe(d: OndesData, cle: string): Secteur | null {
  const m = /^([a-z]{2})_(\d)_(-?\d{1,4})_(-?\d{1,4})$/.exec(cle);
  const z = m && ZONES.find((x) => x.id === m[1]);
  if (!m || !z || !(Number(m[2]) in PAS)) return null;
  const [k, i, j] = [Number(m[2]), Number(m[3]), Number(m[4])];
  const pas = PAS[k];
  const b = vide();
  for (const p of placesDe(d, z)) {
    const [pi, pj] = caseDe(z, k, p.x, p.y);
    if (pi === i && pj === j) ajouter(b, p);
  }
  const [x, y] = [z.origine[0] + (i + 0.5) * pas, z.origine[1] - (j + 0.5) * 2 * pas];
  const [lon, lat] = versLonLat(z, x, y);
  // la plus grande ville du secteur, sinon la plus proche
  let nom = "";
  let proche = Infinity;
  for (const [ville, vlon, vlat] of d.villes) {
    if (!dans(z.emprise, vlon, vlat)) continue;
    const [vx, vy] = z.rep.vers(...enMercator(vlon, vlat));
    const [vi, vj] = caseDe(z, k, vx, vy);
    if (vi === i && vj === j) {
      nom = `${ville} et ses environs`;
      break;
    }
    const km = Math.hypot(vx - x, vy - y);
    if (km < proche) [proche, nom] = [km, `Secteur à ${Math.max(1, Math.round(km))} km ${de(ville)}`];
  }
  const zoom = Math.log2((PAS_ECRAN * 1.5 * kmParUnite(lat)) / (pas * 512));
  return { cle, pas, lon, lat, zoom, nom, ...b };
}
function ajouter(b: Bilan, p: Bilan) {
  b.n += p.n;
  b.n1 += p.n1;
  b.max = Math.max(b.max, p.max);
  b.nc += p.nc;
}

/** « 12,5 V/m » au-dessus de `detail`, « entre 3 et 4 V/m » en dessous. */
export function lireNiveau(max: number, detail: number): string {
  if (max >= detail) return `${max.toLocaleString("fr-FR", { maximumFractionDigits: 1 })} V/m`;
  return max < 1 ? "moins de 1 V/m" : `entre ${max} et ${max + 1} V/m`;
}
/** Valeur dessinée : le milieu de la tranche quand seule la tranche est connue. */
const valeur = (max: number, detail: number) => (max >= detail ? max : max + 0.5);

export type Ventre = {
  /** bouts nord et sud, en Mercator */
  nord: [number, number];
  sud: [number, number];
  /** demi-écart, en part de l'écart entre deux cordes (1 : elle touche sa voisine) */
  ecart: number;
  /** -1 : aucune mesure publiée ; sinon la teinte (`classe`) */
  teinte: number;
  /** la corde s'arrête à ce bout : une cheville la tient */
  chevilles: [boolean, boolean];
  /** place d'ouest en est, de 0 à 1 : la vague d'apparition */
  rang: number;
  cle: string;
};

type Anneaux = number[][][];
const TROU = 2; // km de mer au plus entre deux ventres d'une même corde

/** Toutes les cordes d'une zone pour un écart ; `contour` : anneaux extérieurs du pays (lon, lat). */
export function disposer(d: OndesData, z: Zone, k: number, contour: Anneaux): Ventre[] {
  const pas = PAS[k];
  const long = 2 * pas;
  const [x0, y0] = z.origine;
  const bilans = new Map<string, Bilan & { y: number }>();
  for (const p of placesDe(d, z)) {
    const c = caseDe(z, k, p.x, p.y).join();
    const b = bilans.get(c) ?? { ...vide(), y: 0 };
    b.y = (b.y * b.n + p.y * p.n) / (b.n + p.n);
    ajouter(b, p);
    bilans.set(c, b);
  }
  // où l'axe de chaque corde coupe la côte : entre deux passages successifs, il est à terre
  const cotes = new Map<number, number[]>();
  for (const a of contour) {
    if (!a.some(([lon, lat]) => dans(z.emprise, lon, lat))) continue;
    const pts = a.map(([lon, lat]) => z.rep.vers(...enMercator(lon, lat)));
    for (let q = 0; q < pts.length; q++) {
      const [[ax, ay], [bx, by]] = [pts[q], pts[(q + 1) % pts.length]];
      const [g, h] = ax < bx ? [ax, bx] : [bx, ax];
      for (let i = Math.ceil((g - x0) / pas - 0.5); x0 + (i + 0.5) * pas < h; i++) {
        const x = x0 + (i + 0.5) * pas;
        const l = cotes.get(i);
        const y = ay + ((x - ax) / (bx - ax)) * (by - ay);
        if (l) l.push(y);
        else cotes.set(i, [y]);
      }
    }
  }
  const colonnes = new Map<number, Map<number, [number, number]>>();
  const colonne = (i: number) => colonnes.get(i) ?? (colonnes.set(i, new Map()), colonnes.get(i)!);
  for (const [i, ys] of cotes) {
    ys.sort((a, b) => b - a);
    const col = colonne(i);
    for (let q = 0; q + 1 < ys.length; q += 2)
      for (let j = Math.floor((y0 - ys[q]) / long); y0 - j * long > ys[q + 1]; j++) {
        const haut = Math.min(ys[q], y0 - j * long);
        const bas = Math.max(ys[q + 1], y0 - (j + 1) * long);
        const deja = col.get(j);
        col.set(j, deja ? [Math.max(deja[0], haut), Math.min(deja[1], bas)] : [haut, bas]);
      }
  }
  // des mesures là où l'axe est en mer, ou presque : un ventre court, au plus près d'elles
  for (const [c, b] of bilans) {
    const [i, j] = c.split(",").map(Number);
    const col = colonne(i);
    const s = col.get(j);
    if (s && s[0] - s[1] >= 0.35 * long) continue;
    const [haut, bas] = [y0 - j * long, y0 - (j + 1) * long];
    const m = Math.min(haut - 0.18 * long, Math.max(bas + 0.18 * long, s ? (s[0] + s[1]) / 2 : b.y));
    col.set(j, [m + 0.18 * long, m - 0.18 * long]);
  }
  const is = [...colonnes.keys()];
  const [ouest, est] = [Math.min(...is), Math.max(...is)];
  const v: Ventre[] = [];
  for (const [i, col] of colonnes) {
    const x = x0 + (i + 0.5) * pas;
    for (const [j, [haut, bas]] of col) {
      const b = bilans.get(`${i},${j}`);
      if (!b && haut - bas < 0.12 * long) continue;
      const [avant, apres] = [col.get(j - 1), col.get(j + 1)];
      v.push({
        nord: z.rep.depuis(x, haut),
        sud: z.rep.depuis(x, bas),
        ecart: b ? valeur(b.max, d.detail) / LIMITE : 0,
        teinte: b ? classe(b) : -1,
        chevilles: [!avant || avant[1] - haut > TROU, !apres || bas - apres[0] > TROU],
        rang: (i - ouest) / Math.max(1, est - ouest),
        cle: cleDe(z, k, i, j),
      });
    }
  }
  // les plus amples dessous : une corde calme reste visible à côté d'une corde qui vibre
  return v.sort((a, b) => (a.teinte < 0 ? -1 : 0) - (b.teinte < 0 ? -1 : 0) || b.ecart - a.ecart);
}
