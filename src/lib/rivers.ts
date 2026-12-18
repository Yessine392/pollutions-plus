// Les rivières comme tracés qui s'écoulent (FlowLayer) : réseau détaillé HydroRIVERS quand il est publié
// (public/data/carte/reseau.json, voir scripts/build_reseau.py et build_carte.mjs), sinon les grands
// cours d'eau des rubans (Natural Earth). Couleur : la moyenne de la station la plus proche le long du
// cours d'eau, rapportée au repère, sur le dégradé de l'eau ; gris là où aucune station n'est assez proche.
import type { FlowPath } from "./flowLayer.ts";

export type ReseauCarte = {
  source: string;
  url?: string;
  refs: Record<string, number>;
  portee_km: number;
  colonnes: string[];
  // [tracé en différences, distance à l'embouchure (km, point aval), débit (m³/s), longueur (km), puis par
  //  paramètre : valeur / repère (-1 : aucune) et distance à la station (km)]
  troncons: (number[] | number)[][];
  /** cours d'eau (voir src/lib/cours.ts) : [nom, aval, km, débit, stations, puis par paramètre [n, moyenne, dépassements]] */
  colonnes_cours?: string[];
  cours?: (string | number | null | [number, number, number])[][];
};

export type RubansLike = {
  fleuves: { nom: string; sens: boolean; km?: number }[];
  troncons: [number, [number, number][], number | null, number | null, number | null][];
};

const RIV_KEYS = ["no3", "gly", "ampa"] as const;
type Ramp = [number, [number, number, number]][];

/** Couleur 0..1 d'un rapport valeur / repère sur le dégradé ; gris bleuté sans mesure. */
export function rampColor(ramp: Ramp, t: number | null): [number, number, number] {
  if (t === null || t < 0) return [0.45, 0.52, 0.6];
  let c = ramp[ramp.length - 1][1];
  if (t <= ramp[0][0]) c = ramp[0][1];
  else
    for (let i = 1; i < ramp.length; i++)
      if (t <= ramp[i][0]) {
        const f = (t - ramp[i - 1][0]) / (ramp[i][0] - ramp[i - 1][0]);
        const a = ramp[i - 1][1];
        const b = ramp[i][1];
        c = [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f];
        break;
      }
  return [c[0] / 255, c[1] / 255, c[2] / 255];
}

export function decodeTrace(flat: number[]): [number, number][] {
  const pts: [number, number][] = [];
  let x = 0;
  let y = 0;
  for (let i = 0; i < flat.length; i += 2) {
    x += flat[i];
    y += flat[i + 1];
    pts.push([x / 1e4, y / 1e4]);
  }
  return pts;
}

const km = (a: [number, number], b: [number, number]) => {
  const k = Math.cos(((a[1] + b[1]) / 2) * (Math.PI / 180));
  return Math.hypot((a[0] - b[0]) * 111.32 * k, (a[1] - b[1]) * 110.57);
};

/** Période de la pulsation, en km : une traînée lumineuse tous les PERIODE_KM le long du réseau. */
export const PERIODE_KM = 28;

/** Largeur (px au zoom 7) selon le débit moyen : de 0,8 px pour un ruisseau à ~6 px pour le Rhône. */
export const widthFromDischarge = (q: number) => Math.max(0.8, Math.min(6.5, 0.6 + 1.05 * Math.log10(1 + q) ** 1.6));

// Géométrie du réseau décodée une seule fois par fichier : changer de polluant ne refait que les couleurs.
type ReseauGeom = { coords: [number, number][]; along: number[]; width: number }[];
const reseauGeomCache = new WeakMap<ReseauCarte, ReseauGeom>();

function reseauGeometry(d: ReseauCarte): ReseauGeom {
  let g = reseauGeomCache.get(d);
  if (g) return g;
  g = d.troncons.map((t) => {
    const coords = decodeTrace(t[0] as number[]);
    // distance à l'embouchure de chaque point : on remonte depuis le point aval
    const along = new Array<number>(coords.length);
    let dist = t[1] as number;
    along[coords.length - 1] = -dist / PERIODE_KM;
    for (let i = coords.length - 2; i >= 0; i--) {
      dist += km(coords[i], coords[i + 1]);
      // l'eau descend : la position croît quand la distance à la mer diminue
      along[i] = -dist / PERIODE_KM;
    }
    return { coords, along, width: widthFromDischarge(t[2] as number) };
  });
  reseauGeomCache.set(d, g);
  return g;
}

/**
 * `sel` : tronçons du cours d'eau choisi (ou de son bassin) ; ils restent visibles à tous les zooms,
 * les autres s'estompent (opacité négative, voir FLOW_FS).
 */
export function reseauPaths(d: ReseauCarte, key: string, ramp: Ramp, sel?: Set<number> | null): FlowPath[] {
  const k = RIV_KEYS.indexOf(key as (typeof RIV_KEYS)[number]);
  const i0 = d.colonnes.indexOf(key);
  const iVal = k >= 0 ? (i0 >= 0 ? i0 : 4 + k * 2) : -1;
  const geom = reseauGeometry(d);
  const iCours = d.colonnes.indexOf("cours");
  return d.troncons.map((t, i) => {
    const v = iVal >= 0 ? (t[iVal] as number) : -1;
    const measured = v >= 0;
    let ghost = measured ? 0.6 : 0.3;
    if (sel && iCours >= 0) ghost = sel.has(t[iCours] as number) ? 2 + Math.max(0.75, ghost) : -0.1;
    return { ...geom[i], colors: rampColor(ramp, measured ? v : null), ghost, phase: 0 };
  });
}

/**
 * Les rubans (grands cours d'eau, tronçons de 4 km dans l'ordre amont → aval quand `sens`) : un seul
 * tracé par fleuve, pour qu'aucune jointure ne se voie ; la couleur varie le long du tracé, fondue
 * entre les tronçons. Opacité de la trace : celle du tronçon mesuré le plus proche.
 */
export function rubansPaths(d: RubansLike, key: string, ramp: Ramp): FlowPath[] {
  const k = RIV_KEYS.indexOf(key as (typeof RIV_KEYS)[number]);
  const byFleuve = new Map<number, RubansLike["troncons"]>();
  for (const t of d.troncons) {
    if (!byFleuve.has(t[0])) byFleuve.set(t[0], []);
    byFleuve.get(t[0])!.push(t);
  }
  const paths: FlowPath[] = [];
  for (const [f, tr] of byFleuve) {
    const fl = d.fleuves[f];
    const width = Math.max(1.6, Math.min(5, 0.8 + Math.log10(1 + (fl.km ?? 200)) * 1.3));
    const coords: [number, number][] = [];
    const along: number[] = [];
    const colors: [number, number, number][] = [];
    let s = 0;
    let measured = 0;
    tr.forEach((t, j) => {
      const v = k >= 0 ? (t[2 + k] as number | null) : null;
      if (v !== null && v >= 0) measured++;
      const next = tr[j + 1];
      const vn = next && k >= 0 ? (next[2 + k] as number | null) : v;
      const c0 = rampColor(ramp, v);
      const c1 = rampColor(ramp, vn ?? v);
      const n = t[1].length;
      t[1].forEach((p, i) => {
        // le premier point d'un tronçon est le dernier du précédent : on ne le répète pas
        if (j > 0 && i === 0) return;
        const prev = coords[coords.length - 1];
        if (prev) s += km(prev, p);
        coords.push(p);
        along.push(fl.sens ? s / PERIODE_KM : 0);
        const f2 = n > 1 ? (i / (n - 1)) * 0.5 : 0;
        colors.push([c0[0] + (c1[0] - c0[0]) * f2, c0[1] + (c1[1] - c0[1]) * f2, c0[2] + (c1[2] - c0[2]) * f2]);
      });
    });
    paths.push({ coords, along, colors, width, ghost: measured ? 0.6 : 0.3, phase: 0 });
  }
  return paths;
}
