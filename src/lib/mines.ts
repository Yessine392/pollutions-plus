// Druses des anciennes mines, de près : où pousse un cristal, à chaque niveau de zoom. Le semis d'un niveau contient
// celui du niveau précédent, à la même place : en approchant, rien ne saute, de nouvelles pierres poussent entre les autres.
import { mercX, mercY } from "./flowLayer.ts";
import { type MinesData, contoursMines } from "./territoire.ts";

/** Écart des cristaux (px) au début d'un niveau ; il double jusqu'au suivant, où le semis se resserre. */
export const PAS_SEMIS = 13;
/** Au-delà du dernier niveau, les cristaux s'écartent et laissent voir le sol. */
export const NIVEAUX_SEMIS: [number, number] = [7, 11];

/** Hasard répété à l'identique : 0 à 1, d'après trois entiers. */
export function hasard(i: number, j: number, k: number): number {
  let h = Math.imul(i, 374761393) ^ Math.imul(j, 668265263) ^ Math.imul(k, 2147483647 - 61);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

export type ContourMercator = { polys: Float64Array[][]; boite: [number, number, number, number]; /** petit titre, que le semis de loin manquerait : une pierre y reste à tous les niveaux */ coeur: [number, number] | null };
const PETIT = 4 * (PAS_SEMIS / (512 * 2 ** NIVEAUX_SEMIS[0])) ** 2;
export function contoursMercator(d: MinesData): ContourMercator[] {
  return contoursMines(d).map((polys) => {
    const p = polys.map((poly) => poly.map((a) => new Float64Array(a.flatMap(([lon, lat]) => [mercX(lon), mercY(lat)]))));
    const boite: ContourMercator["boite"] = [Infinity, Infinity, -Infinity, -Infinity];
    for (const [bord] of p)
      for (let k = 0; k < bord.length; k += 2) {
        boite[0] = Math.min(boite[0], bord[k]);
        boite[1] = Math.min(boite[1], bord[k + 1]);
        boite[2] = Math.max(boite[2], bord[k]);
        boite[3] = Math.max(boite[3], bord[k + 1]);
      }
    return { polys: p, boite, coeur: p.reduce((t, [bord]) => t + aire(bord), 0) < PETIT ? coeurDe(p[0]) : null };
  });
}

function aire(a: Float64Array): number {
  let t = 0;
  for (let k = 2; k < a.length; k += 2) t += (a[k - 2] - a[0]) * (a[k + 1] - a[1]) - (a[k] - a[0]) * (a[k - 1] - a[1]);
  return Math.abs(t) / 2;
}

/** Abscisses où la ligne horizontale y traverse le contour, triées : l'intérieur est entre la 1re et la 2e, etc. */
function traversees(polys: Float64Array[][], y: number): number[] {
  const x: number[] = [];
  for (const poly of polys)
    for (const a of poly)
      for (let k = 2; k < a.length; k += 2) {
        const [y0, y1] = [a[k - 1], a[k + 1]];
        if (y0 > y !== y1 > y) x.push(a[k - 2] + ((a[k] - a[k - 2]) * (y - y0)) / (y1 - y0));
      }
  return x.sort((p, q) => p - q);
}
function coeurDe(poly: Float64Array[]): [number, number] {
  const ys = poly[0].filter((_, i) => i % 2 === 1);
  let [mieux, large]: [[number, number], number] = [[poly[0][0], poly[0][1]], 0];
  const [bas, haut] = [ys.reduce((a, b) => Math.min(a, b)), ys.reduce((a, b) => Math.max(a, b))];
  for (const t of [0.5, 0.35, 0.65]) {
    const y = bas + (haut - bas) * t;
    const x = traversees([poly], y);
    for (let k = 1; k < x.length; k += 2) if (x[k] - x[k - 1] > large) [mieux, large] = [[(x[k] + x[k - 1]) / 2, y], x[k] - x[k - 1]];
  }
  return mieux;
}

export type Graine = { x: number; y: number; titre: number; i: number; j: number; /** absente du niveau précédent */ neuf: boolean };

/** Graines d'un niveau dans l'écran, du nord au sud. `contours` va du plus grand titre au plus petit : là où ils
 * se recouvrent, le plus petit l'emporte. */
export function semerTitres(contours: ContourMercator[], niveau: number, [o, n, e, s]: [number, number, number, number]): Graine[] {
  const pas = PAS_SEMIS / (512 * 2 ** niveau);
  const graines = new Map<number, Graine>();
  const LARGE = 1 << 24;
  // place d'un nœud : celle du plus ancien niveau qui le contient, pour qu'il ne bouge jamais
  const place = (i: number, j: number) => {
    let [a, b, p, m] = [i, j, pas, niveau];
    while (m > NIVEAUX_SEMIS[0] && a % 2 === 0 && b % 2 === 0) [a, b, p, m] = [a / 2, b / 2, p * 2, m - 1];
    return { x: i * pas + (hasard(a, b, m) - 0.5) * p * 0.6, y: j * pas + (hasard(b, a, m + 50) - 0.5) * p * 0.6, i: a, j: b, neuf: m === niveau && niveau > NIVEAUX_SEMIS[0] };
  };
  const tenus = new Map<number, ReturnType<typeof place>>();
  const marge = 2 ** (niveau - NIVEAUX_SEMIS[0]); // un nœud ancien s'écarte de plus d'une case
  contours.forEach((c, titre) => {
    const [bo, bn, be, bs] = c.boite;
    if (be < o || bo > e || bs < n || bn > s) return;
    const [i0, i1] = [Math.floor(Math.max(bo, o) / pas) - marge, Math.ceil(Math.min(be, e) / pas) + marge];
    const [j0, j1] = [Math.floor(Math.max(bn, n) / pas) - marge, Math.ceil(Math.min(bs, s) / pas) + marge];
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) {
        const cle = i * LARGE + j;
        let g = tenus.get(cle);
        if (!g) tenus.set(cle, (g = place(i, j)));
        if (g.x < bo || g.x > be || g.y < bn || g.y > bs || !dedans(c.polys, g.x, g.y)) continue;
        graines.set(cle, { ...g, titre });
      }
    if (c.coeur && c.coeur[0] >= o && c.coeur[0] <= e && c.coeur[1] >= n && c.coeur[1] <= s) graines.set(-1 - titre, { x: c.coeur[0], y: c.coeur[1], titre, i: titre, j: 0, neuf: false });
  });
  return [...graines.values()].sort((a, b) => a.y - b.y);
}

function dedans(polys: Float64Array[][], x: number, y: number): boolean {
  let d = false;
  for (const poly of polys)
    for (const a of poly)
      for (let k = 2; k < a.length; k += 2) if (a[k - 1] > y !== a[k + 1] > y && x < a[k - 2] + ((a[k] - a[k - 2]) * (y - a[k - 1])) / (a[k + 1] - a[k - 1])) d = !d;
  return d;
}
