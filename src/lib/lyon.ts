// Lyon rue par rue : lecture de public/data/lyon.json et de public/data/lyon/ville.bin (scripts/build_lyon.py),
// valeurs au pied d'un immeuble, visée et couleurs. Séparé du dessin (lyonLayer.ts) pour se tester sans navigateur.
// Unités : mètres autour du centre, x vers l'est, y vers le nord ; altitudes en décimètres.
import earcut from "earcut";
import { mercX, mercY } from "./flowLayer.ts";

export type Couche = "air" | "bruit" | "sols";
export const COUCHES: { id: Couche; nom: string }[] = [
  { id: "air", nom: "L'air" },
  { id: "bruit", nom: "Le bruit la nuit" },
  { id: "sols", nom: "Les sols" },
];
export const coucheDepuisParam = (p: string | null): Couche | null => COUCHES.find((c) => c.id === p)?.id ?? null;

export type StationLyon = { quoi: "air" | "bruit"; id: string; nom: string; x: number; y: number; mesure: number; modele: number; annee: number; nuits?: number };
export type SecteurLyon = { nom: string; adresse: string; sorte: "sis" | "sup"; ha: number; url: string; maj: string; x: number; y: number; z: [number, number][][] };
export type LyonInfos = {
  source: string;
  updated: string;
  annee: number;
  annee_bruit: number;
  centre: [number, number];
  /** ouest, sud, est, nord */
  emprise: [number, number, number, number];
  pas: { sol: number; champ: number; masque: number };
  immeubles: number;
  chiffres: { logements: number; no2_min: number; no2_20: number; nuit_45: number; nuit_62: number };
  stations: StationLyon[];
  secteurs: SecteurLyon[];
  quartiers: [string, number, number][];
  tunnels: [string, number, number][];
  /** largeur, puis x, y, altitude de chaque sommet */
  ponts: number[][];
  /** nom, x, y, importance (1 : la plus grande), longueur */
  rues: [string, number, number, number, number][];
};

/** Repère de la scène dans le Mercator de la carte (0 à 1) : `metre` est la longueur d'un mètre. */
export function repereLyon([lon, lat]: [number, number]) {
  const metre = 1 / (2 * Math.PI * 6378137 * Math.cos((lat * Math.PI) / 180));
  const [x0, y0] = [mercX(lon), mercY(lat)];
  return {
    x0,
    y0,
    metre,
    versLonLat: (x: number, y: number): [number, number] => [(x0 + x * metre) * 360 - 180, (360 / Math.PI) * Math.atan(Math.exp(Math.PI * (1 - 2 * (y0 - y * metre)))) - 90],
    versLocal: (lon2: number, lat2: number): [number, number] => [(mercX(lon2) - x0) / metre, (y0 - mercY(lat2)) / metre],
  };
}

export type Grille<T> = { l: number; h: number; v: T };
export type Ville = {
  alt: Grille<Int16Array>;
  no2: Grille<Uint8Array>;
  bruit: Grille<Uint8Array>;
  eau: Grille<Uint8Array>;
  sols: Grille<Uint8Array>;
  ombre: Grille<Uint8Array>;
  /** par sommet : x et y en quarts de mètre, altitude et pied en décimètres */
  sommets: Int16Array;
  triangles: Uint32Array;
  /** début de chaque immeuble dans les triangles, et dans l'anneau extérieur ; un de plus que d'immeubles */
  debuts: Uint32Array;
  anneaux: { de: Uint32Array; a: Uint32Array };
};

/** La grille est écrite en écarts avec la case de gauche. */
function cumuler<T extends Int16Array | Uint8Array>(v: T, l: number, h: number): Grille<T> {
  for (let j = 0; j < h; j++) for (let i = 1, k = j * l + 1; i < l; i++, k++) v[k] += v[k - 1];
  return { l, h, v };
}

export function lireVille(brut: ArrayBuffer, infos: Pick<LyonInfos, "emprise" | "pas">): Ville {
  const tete = new Uint32Array(brut.slice(0, 32));
  const [o, s, e, n] = infos.emprise;
  const taille = (pas: number) => [Math.round((e - o) / pas), Math.round((n - s) / pas)] as const;
  const [sol, champ, masque] = [taille(infos.pas.sol), taille(infos.pas.champ), taille(infos.pas.masque)];
  let ou = 32;
  const bloc = (k: number) => brut.slice(ou, (ou += tete[k]));
  const octets = (k: number, [l, h]: readonly [number, number]) => {
    if (tete[k] !== l * h) throw new Error("ville.bin : une grille n'a pas la taille annoncée");
    return cumuler(new Uint8Array(bloc(k)), l, h);
  };
  if (tete[0] !== sol[0] * sol[1] * 2) throw new Error("ville.bin : relief d'une autre taille");
  const alt = cumuler(new Int16Array(bloc(0)), ...sol);
  const [no2, bruit] = [octets(1, champ), octets(2, champ)];
  const [eau, sols, ombre] = [octets(3, masque), octets(4, masque), octets(5, masque)];
  return { alt, no2, bruit, eau, sols, ombre, ...monterImmeubles(new Uint8Array(bloc(6)), tete[7]) };
}

/** Des contours aux volumes : pour chaque sommet du contour un point au pied et un au toit, les murs puis le toit. */
export function monterImmeubles(b: Uint8Array, nombre: number): Pick<Ville, "sommets" | "triangles" | "debuts" | "anneaux"> {
  let k = 0;
  const lire = () => {
    let [v, d, o] = [0, 0, 0];
    do {
      o = b[k++];
      v |= (o & 127) << d;
      d += 7;
    } while (o > 127);
    return (v >>> 1) ^ -(v & 1);
  };
  // un sommet tient sur deux octets au moins : b.length / 2 borne le compte sans première lecture
  let pts = new Int16Array(b.length * 4);
  let tri = new Uint32Array(b.length * 6);
  const debuts = new Uint32Array(nombre + 1);
  const anneaux = { de: new Uint32Array(nombre), a: new Uint32Array(nombre) };
  let [x, y, np, nt] = [0, 0, 0, 0];
  for (let i = 0; i < nombre; i++) {
    const [na, pied, haut] = [lire(), lire(), lire()];
    const base = np;
    const plan: number[] = [];
    const trous: number[] = [];
    for (let a = 0; a < na; a++) {
      const n = lire();
      const de = np;
      if (a) trous.push(plan.length / 2);
      for (let q = 0; q < n; q++) {
        x += lire();
        y += lire();
        plan.push(x, y);
        pts.set([x, y, pied, pied, x, y, pied + haut, pied], np * 4);
        const suite = q === n - 1 ? de : np + 2;
        tri.set([np, suite, suite + 1, np, suite + 1, np + 1], nt);
        np += 2;
        nt += 6;
      }
      if (!a) [anneaux.de[i], anneaux.a[i]] = [de, np];
    }
    for (const t of earcut(plan, trous)) tri[nt++] = base + t * 2 + 1;
    debuts[i + 1] = nt;
  }
  if (k !== b.length) throw new Error("ville.bin : immeubles illisibles");
  pts = pts.slice(0, np * 4);
  tri = tri.slice(0, nt);
  return { sommets: pts, triangles: tri, debuts, anneaux };
}

/** Valeur d'une grille en un point, entre les quatre cases voisines. */
export function valeurEn(g: Grille<Int16Array | Uint8Array>, emprise: LyonInfos["emprise"], x: number, y: number): number {
  const [o, s, e, n] = emprise;
  const u = Math.max(0, Math.min(g.l - 1.001, ((x - o) / (e - o)) * g.l - 0.5));
  const w = Math.max(0, Math.min(g.h - 1.001, ((n - y) / (n - s)) * g.h - 0.5));
  const [i, j] = [Math.floor(u), Math.floor(w)];
  const [a, b, k] = [u - i, w - j, j * g.l + i];
  return (g.v[k] * (1 - a) + g.v[k + 1] * a) * (1 - b) + (g.v[k + g.l] * (1 - a) + g.v[k + g.l + 1] * a) * b;
}

/** Échelles d'écriture des deux champs dans le fichier */
export const PAR_UNITE = { air: 5, bruit: 3 } as const;
/** Au-delà, le modèle de l'air n'est plus lisible (bouches de tunnel) : on écrit « plus de 45 ». */
export const NO2_MAX = 45;
/** Le fichier du bruit s'arrête là où la route ne s'entend presque plus */
const BRUIT_MIN = 35;

export type Immeuble = { i: number; hauteur: number; x: number; y: number; no2: number; bruit: number | null; secteur: SecteurLyon | null };
/** Ce que disent les cartes au bord d'un immeuble : la case la plus chargée à moins de 5 m, comme dans build_lyon.py. */
export function lireImmeuble(v: Ville, infos: LyonInfos, i: number): Immeuble {
  const p = v.sommets;
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
  for (let k = v.anneaux.de[i]; k < v.anneaux.a[i]; k++) {
    x0 = Math.min(x0, p[k * 4] / 4);
    x1 = Math.max(x1, p[k * 4] / 4);
    y0 = Math.min(y0, p[k * 4 + 1] / 4);
    y1 = Math.max(y1, p[k * 4 + 1] / 4);
  }
  const de = v.anneaux.de[i] * 4;
  const max = (g: Grille<Uint8Array>) => {
    const [o, , , n] = infos.emprise;
    const pas = infos.pas.champ;
    let m = 0;
    for (let b = Math.max(0, Math.floor((n - y1 - 5) / pas)); b <= Math.min(g.h - 1, Math.floor((n - y0 + 5) / pas)); b++)
      for (let a = Math.max(0, Math.floor((x0 - 5 - o) / pas)); a <= Math.min(g.l - 1, Math.floor((x1 + 5 - o) / pas)); a++) m = Math.max(m, g.v[b * g.l + a]);
    return m;
  };
  const bruit = max(v.bruit) / PAR_UNITE.bruit;
  const [x, y] = [(x0 + x1) / 2, (y0 + y1) / 2];
  // pied enterré d'un mètre sous le point le plus bas du sol, hauteur comptée depuis le sol moyen
  const sol = valeurEn(v.alt, infos.emprise, x, y);
  return { i, x, y, hauteur: Math.max(2, Math.round((p[de + 6] - sol) / 10)), no2: max(v.no2) / PAR_UNITE.air, bruit: bruit >= BRUIT_MIN ? bruit : null, secteur: secteurEn(infos, x, y) };
}

const dansAnneau = (z: ArrayLike<number>, de: number, a: number, pas: number, x: number, y: number) => {
  let dedans = false;
  for (let k = de, m = a - pas; k < a; m = k, k += pas) {
    const [xa, ya, xb, yb] = [z[k], z[k + 1], z[m], z[m + 1]];
    if (ya > y !== yb > y && x < ((xb - xa) * (y - ya)) / (yb - ya) + xa) dedans = !dedans;
  }
  return dedans;
};
export function secteurEn(infos: Pick<LyonInfos, "secteurs">, x: number, y: number): SecteurLyon | null {
  return infos.secteurs.find((s) => s.z.some((r) => { const p = r.flat(); return dansAnneau(p, 0, p.length, 2, x, y); })) ?? null;
}

/** Immeubles rangés par cases de 50 m, pour trouver celui que l'on vise. */
export class Viseur {
  private cases = new Map<number, number[]>();
  private readonly ville: Ville;
  private readonly infos: LyonInfos;
  /** au-dessus du plus haut toit, sous le point le plus bas, en mètres */
  readonly haut: number;
  readonly bas: number;
  constructor(ville: Ville, infos: LyonInfos) {
    this.ville = ville;
    this.infos = infos;
    const { sommets: p, anneaux } = ville;
    for (let i = 0; i < anneaux.de.length; i++) {
      let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
      for (let k = anneaux.de[i] * 4; k < anneaux.a[i] * 4; k += 8) {
        x0 = Math.min(x0, p[k]);
        x1 = Math.max(x1, p[k]);
        y0 = Math.min(y0, p[k + 1]);
        y1 = Math.max(y1, p[k + 1]);
      }
      for (let b = Math.floor(y0 / 200); b <= Math.floor(y1 / 200); b++)
        for (let a = Math.floor(x0 / 200); a <= Math.floor(x1 / 200); a++) {
          const c = this.cases.get(b * 4096 + a);
          if (c) c.push(i);
          else this.cases.set(b * 4096 + a, [i]);
        }
    }
    let [haut, bas] = [-Infinity, Infinity];
    for (let k = 2; k < p.length; k += 4) haut = Math.max(haut, p[k]);
    for (const z of ville.alt.v) bas = Math.min(bas, z);
    this.haut = haut / 10 + 1;
    this.bas = bas / 10 - 1;
  }
  /** Immeuble au-dessus de ce point du sol et plus haut que z (décimètres), ou -1. */
  en(x: number, y: number, z = -Infinity): number {
    const { sommets: p, anneaux } = this.ville;
    for (const i of this.cases.get(Math.floor(y / 50) * 4096 + Math.floor(x / 50)) ?? [])
      if (p[anneaux.de[i] * 4 + 6] >= z && dansAnneau(p, anneaux.de[i] * 4, anneaux.a[i] * 4, 8, x * 4, y * 4)) return i;
    return -1;
  }
  /** Une tour cache-t-elle ce point à la caméra ? Tous les cinq mètres, jusqu'au-dessus des toits. */
  masque(p: readonly number[], camera: readonly number[]): boolean {
    const d = camera.map((v, k) => v - p[k]);
    const l = Math.hypot(...d);
    const pas = Math.min(60, l / 5);
    for (let k = 1; k < pas; k++) {
      const [x, y, z] = p.map((v, q) => v + (d[q] / l) * 5 * k);
      if (z > this.haut) return false;
      if (this.en(x, y, z * 10) >= 0) return true;
    }
    return false;
  }
  /** Le long d'un regard, de `a` vers `b` (x, y, altitude en mètres) : le premier immeuble touché, sinon le sol. */
  viser(a: readonly number[], b: readonly number[], plat = false): { i: number; x: number; y: number } | null {
    const [haut, bas] = plat ? [0, 0] : [this.haut, this.bas];
    const pente = b[2] - a[2];
    if (pente >= 0) return null; // le regard passe au-dessus de l'horizon
    const en = (t: number) => a.map((v, k) => v + (b[k] - v) * t);
    const [o, s, e, n] = this.infos.emprise;
    const dedans = (x: number, y: number) => x > o && x < e && y > s && y < n;
    let t = Math.max(0, (haut - a[2]) / pente);
    if (plat) {
      const [x, y] = en(t);
      return dedans(x, y) ? { i: this.en(x, y), x, y } : null;
    }
    const fin = (bas - a[2]) / pente;
    // un pas d'un mètre le long du regard : les murs les plus fins font davantage
    const pas = 1 / Math.hypot(b[0] - a[0], b[1] - a[1], pente);
    for (; t <= fin; t += pas) {
      const [x, y, z] = en(t);
      if (!dedans(x, y)) continue;
      const i = this.en(x, y, z * 10);
      if (i >= 0 || valeurEn(this.ville.alt, this.infos.emprise, x, y) >= z * 10) return { i, x, y };
    }
    return null;
  }
}

// ── couleurs ──
type Rvb = [number, number, number];
type Palier = [valeur: number, teinte: string, lueur: number]; // lueur : force du reflet sur les façades, 0 à 1
const PALETTES: Record<"sombre" | "clair", Record<Couche, Palier[]>> = {
  sombre: {
    air: [[13, "#2a2229", 0], [16, "#43202a", 0.08], [18, "#741c22", 0.3], [20, "#d0300c", 0.6], [25, "#ff5a12", 0.85], [32, "#ff9a2e", 1], [45, "#ffe9b4", 1]],
    bruit: [[40, "#23252e", 0], [45, "#1c2c52", 0.12], [50, "#1c479f", 0.4], [55, "#1f7cff", 0.7], [60, "#4fc0ff", 0.9], [66, "#b4f0ff", 1], [75, "#f2ffff", 1]],
    sols: [[0, "#29272d", 0], [128, "#57802a", 0.4], [255, "#a6dc2c", 0.75]],
  },
  // de jour, la couleur s'assombrit en montant : une braise jaune pâle se perdrait sur le papier
  clair: {
    air: [[13, "#e6dfd2", 0], [16, "#f3cfae", 0.08], [18, "#f5a878", 0.3], [20, "#ee6a3c", 0.6], [25, "#d8361f", 0.85], [32, "#a81522", 1], [45, "#5c0a24", 1]],
    bruit: [[40, "#e2dfd8", 0], [45, "#c9d8e8", 0.12], [50, "#8fbbe6", 0.4], [55, "#3f8fe0", 0.7], [60, "#1a5fc0", 0.9], [66, "#123c8c", 1], [75, "#0b2255", 1]],
    sols: [[0, "#e4dfd4", 0], [128, "#b4c866", 0.4], [255, "#7ba30a", 0.75]],
  },
};
const rvb = (h: string) => [1, 3, 5].map((k) => parseInt(h.slice(k, k + 2), 16)) as Rvb;
export function teinteLyon(c: Couche, v: number, clair: boolean): { rvb: Rvb; lueur: number } {
  const p = PALETTES[clair ? "clair" : "sombre"][c];
  const k = Math.max(1, p.findIndex(([s]) => s >= v) === -1 ? p.length - 1 : p.findIndex(([s]) => s >= v));
  const [[va, ta, la], [vb, tb, lb]] = [p[k - 1], p[k]];
  const t = Math.max(0, Math.min(1, (v - va) / (vb - va)));
  const [a, b] = [rvb(ta), rvb(tb)];
  return { rvb: a.map((x, i) => Math.round(x + (b[i] - x) * t)) as Rvb, lueur: la + (lb - la) * t };
}
/** Table des couleurs lue par la carte graphique : une ligne par couche, l'octet du fichier en colonne, la lueur en alpha. */
export function tableTeintes(clair: boolean): Uint8Array {
  const d = new Uint8Array(256 * 3 * 4);
  COUCHES.forEach(({ id }, l) => {
    for (let o = 0; o < 256; o++) {
      const t = teinteLyon(id, id === "sols" ? o : o / PAR_UNITE[id], clair);
      d.set([...t.rvb, Math.round(t.lueur * 255)], (l * 256 + o) * 4);
    }
  });
  return d;
}
/** Dégradé et repères de la légende, en pourcentage de sa largeur. */
export function legendeLyon(c: "air" | "bruit", clair: boolean) {
  const p = PALETTES[clair ? "clair" : "sombre"][c];
  const [de, a] = [p[0][0], p[p.length - 1][0]];
  const ou = (v: number) => ((v - de) / (a - de)) * 100;
  return { fond: `linear-gradient(90deg, ${p.map(([v, t]) => `${t} ${ou(v).toFixed(1)}%`).join(", ")})`, ou };
}

// ── mots ──
export const direNo2 = (v: number) => (v >= NO2_MAX ? `plus de ${NO2_MAX}` : String(Math.round(v)));
export const REPERES = {
  air: { oms: 10, europe: 20 },
  bruit: { oms: 45, france: 62 },
} as const;
/** « au-dessus du repère A, sous la limite B » ; la valeur est comparée arrondie, telle qu'elle est écrite. */
const juger = (v: number, bas: [number, string], haut: [number, string]) => {
  const r = Math.round(v);
  const [sousBas, surBas] = [`dans le repère de ${bas[1]} (${bas[0]})`, `au-dessus du repère de ${bas[1]} (${bas[0]})`];
  if (r <= bas[0]) return sousBas;
  if (r > haut[0]) return `au-dessus de ${haut[1]} (${haut[0]})`;
  return `${surBas}, ${r === haut[0] ? "juste à" : "sous"} ${haut[1]} (${haut[0]})`;
};
export const jugerNo2 = (v: number) => juger(v, [REPERES.air.oms, "l'OMS"], [REPERES.air.europe, "la limite européenne de 2030"]);
export const jugerBruit = (v: number) => juger(v, [REPERES.bruit.oms, "l'OMS"], [REPERES.bruit.france, "la valeur limite française de nuit"]);
