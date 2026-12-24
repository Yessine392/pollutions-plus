// Le filet de pêche qui dessine la pollution des navires : où sont les nœuds, quelles cordes les relient, quelle
// épaisseur elles ont. La section d'une corde suit la quantité rejetée. Le dessin est dans filetLayer.ts.
import { mercX, mercY } from "./flowLayer.ts";
import { HAUT, type NaviresData, centreMaille, densite, km2 } from "./navires.ts";

/** Rayon d'une corde en km : section proportionnelle à la quantité, avec un plancher (0,2 t/km²) pour rester visible */
export const rayonCorde = (v: number) => Math.min(4.6, Math.max(0.55, 4.1 * Math.sqrt(v / HAUT)));

export type Filet = { noeuds: { x: number; y: number; v: number; km: number }[]; cordes: [number, number][] };
const kmMercator = (lat: number) => 1 / (40075 * Math.cos((lat * Math.PI) / 180));

/** Le filet vu de loin, noué sur des cases de `pas` × `pas` mailles de l'inventaire : un nœud une case sur deux, qui
 * porte sa case et le quart de ses quatre voisines. Le total est ainsi gardé. */
export function filetLoin(d: NaviresData, pas: number): Filet {
  const cases = new Map<string, { x: number; y: number; t: number; a: number; n: number }>();
  for (const r of d.rows) {
    const [x, y] = [Math.floor(r[0] / pas), Math.floor(r[1] / pas)];
    const c = cases.get(`${x}_${y}`) ?? { x, y, t: 0, a: 0, n: 0 };
    cases.set(`${x}_${y}`, { x, y, t: c.t + r[4], a: c.a + km2(r[1]), n: c.n + 1 });
  }
  const place = new Map<string, number>();
  const noeuds: Filet["noeuds"] = [];
  for (const [cle, c] of cases) {
    if ((c.x + c.y) % 2 || c.n < (pas * pas) / 2) continue;
    let { t, a } = c;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const v = cases.get(`${c.x + dx}_${c.y + dy}`);
      if (v) [t, a] = [t + v.t / 4, a + v.a / 4];
    }
    const [lon, lat] = [((c.x + 0.5) * pas) / 10, ((c.y + 0.5) * pas) / 10];
    place.set(cle, noeuds.length);
    noeuds.push({ x: mercX(lon), y: mercY(lat), v: t / a, km: kmMercator(lat) });
  }
  const cordes: Filet["cordes"] = [];
  for (const [cle, i] of place) {
    const [x, y] = cle.split("_").map(Number);
    for (const dx of [-1, 1]) {
      const j = place.get(`${x + dx}_${y + 1}`);
      if (j != null) cordes.push([i, j]);
    }
  }
  return { noeuds, cordes };
}

/** Le filet vu de près : un nœud au centre de chaque case, un à chaque coin (moyenne des cases qui s'y touchent). */
export function filetPres(d: NaviresData): Filet {
  const noeuds: Filet["noeuds"] = [];
  const coins = new Map<string, { s: number; n: number; de: number[] }>();
  for (const r of d.rows) {
    const [lon, lat] = centreMaille(r);
    const v = densite(r);
    for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
      const cle = `${r[0] + dx}_${r[1] + dy}`;
      const c = coins.get(cle) ?? { s: 0, n: 0, de: [] };
      coins.set(cle, { s: c.s + v, n: c.n + 1, de: [...c.de, noeuds.length] });
    }
    noeuds.push({ x: mercX(lon), y: mercY(lat), v, km: kmMercator(lat) });
  }
  const cordes: Filet["cordes"] = [];
  // au bord, un coin sans vis-à-vis pendrait dans le vide ; il ne sert que si une case n'a pas d'autre attache
  const tenus = new Set([...coins.values()].filter((c) => c.n > 2).flatMap((c) => c.de));
  for (const [cle, c] of coins) {
    if (c.n < 2 || (c.n === 2 && c.de.every((i) => tenus.has(i)))) continue;
    const [x, y] = cle.split("_").map((v) => Number(v) / 10);
    for (const i of c.de) cordes.push([i, noeuds.length]);
    noeuds.push({ x: mercX(x), y: mercY(y), v: c.s / c.n, km: kmMercator(y) });
  }
  return { noeuds, cordes };
}
