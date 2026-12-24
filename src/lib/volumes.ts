// Volumes vus de près : où les poser et de quelle taille, à chaque zoom. Les rendus Blender (papier.ts) portent
// la carte jusqu'au zoom 8 ; ces volumes, dessinés en direct (volumeLayer.ts), prennent leur suite aux mêmes
// places, puis s'adaptent à l'échelle : une colonne trop large se partage en quatre plus fines, qui lisent
// chacune la commune sous leur pied. Séparé de WebGL pour se tester sans navigateur.
import type { Repere } from "./repere.ts";

/** Les volumes remplacent peu à peu les images entre ces deux zooms */
export const ZOOM_PRES: [number, number] = [7.6, 8.4];
export const lisse = (a: number, b: number, x: number) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

export type Trame = {
  forme: "hexa" | "carre";
  /** km, largeur d'une case dans le rendu */
  largeur: number;
  /** orientation de la grille, en radians */
  angle: number;
  /** largeur en pixels sous laquelle une case ne se partage plus */
  mini: number;
};
// mêmes grilles que scripts/rendus/pesticides.py et artif.py
export const TRAMES = {
  pesticides: { forme: "hexa", largeur: 7.2, angle: 0, mini: 44 },
  artif: { forme: "carre", largeur: 5, angle: (24 * Math.PI) / 180, mini: 30 },
} satisfies Record<string, Trame>;
const NIVEAU_MAX = 5; // cases de 200 m environ : plus fin, on ne verrait plus que la même commune

/** Pixels par kilomètre au sol. */
export const pxParKm = (zoom: number, kmUnite: number) => (512 * 2 ** zoom) / kmUnite;
/** Nombre de partages d'une case à ce zoom : elle garde ainsi à l'écran entre `mini` et deux fois `mini`. */
export const niveau = (t: Trame, pxKm: number) => Math.max(0, Math.min(NIVEAU_MAX, Math.floor(Math.log2((t.largeur * pxKm) / t.mini))));

export type Case = { i: number; j: number; x: number; y: number };
/** Centre d'une case, en km. */
export function centreCase(t: Trame, n: number, i: number, j: number): [number, number] {
  const l = t.largeur / 2 ** n;
  if (t.forme === "hexa") return [l * (i + j / 2), l * (Math.sqrt(3) / 2) * j];
  const [a, b] = [(i + 0.5) * l, (j + 0.5) * l];
  const [c, s] = [Math.cos(t.angle), Math.sin(t.angle)];
  return [a * c - b * s, a * s + b * c];
}
/** Case qui contient un point (km). */
export function caseEn(t: Trame, n: number, x: number, y: number): [number, number] {
  const l = t.largeur / 2 ** n;
  if (t.forme === "carre") {
    const [c, s] = [Math.cos(t.angle), Math.sin(t.angle)];
    return [Math.floor((x * c + y * s) / l), Math.floor((-x * s + y * c) / l)];
  }
  const r = (2 * y) / (Math.sqrt(3) * l);
  const q = x / l - r / 2;
  let [i, j] = [Math.round(q), Math.round(r)];
  const k = Math.round(-q - r);
  const [di, dj, dk] = [Math.abs(i - q), Math.abs(j - r), Math.abs(k + q + r)];
  if (di > dj && di > dk) i = -j - k;
  else if (dj > dk) j = -i - k;
  return [i, j];
}
/** Cases dont le centre tombe dans un rectangle (km), du nord au sud : celles du sud se dessinent devant. */
export function casesDans(t: Trame, n: number, [x0, y0, x1, y1]: [number, number, number, number]): Case[] {
  const l = t.largeur / 2 ** n;
  const out: Case[] = [];
  const garder = (i: number, j: number) => {
    const [x, y] = centreCase(t, n, i, j);
    if (x >= x0 && x <= x1 && y >= y0 && y <= y1) out.push({ i, j, x, y });
  };
  if (t.forme === "hexa") {
    const h = l * (Math.sqrt(3) / 2);
    for (let j = Math.floor(y1 / h); j >= Math.ceil(y0 / h); j--) for (let i = Math.ceil(x0 / l - j / 2); i <= x1 / l - j / 2; i++) garder(i, j);
    return out;
  }
  const coins = [
    [x0, y0],
    [x1, y0],
    [x0, y1],
    [x1, y1],
  ].map(([x, y]) => caseEn(t, n, x, y));
  const [is, js] = [coins.map((c) => c[0]), coins.map((c) => c[1])];
  for (let j = Math.min(...js); j <= Math.max(...js); j++) for (let i = Math.min(...is); i <= Math.max(...is); i++) garder(i, j);
  return out.sort((a, b) => b.y - a.y);
}

/** Points de lecture d'une case : son centre, et six autour tant qu'elle peut couvrir plusieurs communes. */
export function sondes(t: Trame, n: number, x: number, y: number): [number, number][] {
  const out: [number, number][] = [[x, y]];
  if (n < 3) for (let k = 0; k < 6; k++) out.push([x + (t.largeur / 2 ** n) * 0.34 * Math.cos((k * Math.PI) / 3), y + (t.largeur / 2 ** n) * 0.34 * Math.sin((k * Math.PI) / 3)]);
  return out;
}

/** Hauteur d'une colonne de pesticides, en km de la scène Blender (pesticides.py). */
export const hautPesticides = (v: number) => 3 + v * 0.044;
/** Blocs d'une case de sols consommés. Un bloc vaut 10 hectares dans une case de 5 km, quatre fois moins à chaque
 * partage : le nombre de blocs dit la même densité à tous les zooms. `pct` : part du sol consommée. */
export function blocs(pct: number, i: number, j: number): number {
  const n = (pct * 25) / 10; // 1 % du sol = 1 hectare par km²
  // l'arrondi tombe d'un côté ou de l'autre selon la case : en moyenne, le compte est juste
  const h = Math.sin(i * 127.1 + j * 311.7) * 43758.5453;
  return Math.floor(n + (h - Math.floor(h)));
}

/** Hauteur à l'écran : celle de l'image au passage de relais, puis plus tassée pour ne pas cacher le voisinage. */
export function tassement(zoom: number, reste: number): number {
  return 1 - (1 - reste) * lisse(ZOOM_PRES[1], 10.2, zoom);
}
/** Taille des objets posés un à un (perles, billes) : celle de l'image au zoom 7,6, puis une croissance douce. */
export const croissance = (zoom: number, parZoom = 1.18) => parZoom ** (Math.max(zoom, 6) - ZOOM_PRES[0]);

export type Rampe = { seuils: number[]; couleurs: string[] };
export const rgb = (h: string): [number, number, number] => [1, 3, 5].map((k) => parseInt(h.slice(k, k + 2), 16) / 255) as [number, number, number];
/** Couleur fondue entre les paliers. */
export function teinteRampe({ seuils, couleurs }: Rampe, v: number): [number, number, number] {
  let k = 0;
  while (k < seuils.length - 2 && v > seuils[k + 1]) k++;
  const t = Math.max(0, Math.min(1, (v - seuils[k]) / (seuils[k + 1] - seuils[k])));
  const [a, b] = [rgb(couleurs[k]), rgb(couleurs[k + 1])];
  return [0, 1, 2].map((c) => a[c] + (b[c] - a[c]) * t) as [number, number, number];
}

/** Rayon des billes d'accident selon la gravité (0 à 4), en pixels au zoom 7,6 */
export const RAYON_BILLE = [8, 8.6, 10, 12.6, 17];
export type Bille = { k: number; dx: number; dy: number; z: number; r: number };
/** Tas de billes autour d'un point : chacune se pose au plus bas près du centre, les plus graves en dernier.
 * `gravites` : une par bille ; positions en pixels, y vers le nord, z vers le haut, dans l'ordre du dessin. */
export function empiler(gravites: number[]): Bille[] {
  const ordre = gravites.map((_, k) => k).sort((a, b) => gravites[a] - gravites[b] || a - b);
  const pose: Bille[] = [];
  const essais = Math.min(260, 24 + gravites.length * 6);
  for (const k of ordre) {
    const r = RAYON_BILLE[Math.min(4, gravites[k])];
    let mieux: Bille | null = null;
    let cout = Infinity;
    for (let e = 0; e < essais; e++) {
      const s = 4.4 * Math.sqrt(e);
      const [dx, dy] = [s * Math.cos(e * 2.39996), s * Math.sin(e * 2.39996)];
      let z = r;
      if (s + 1.3 * z >= cout) break; // plus loin, même au sol, ce sera moins bon
      for (const p of pose) {
        const d2 = (p.dx - dx) ** 2 + (p.dy - dy) ** 2;
        const c2 = (r + p.r) ** 2;
        if (d2 < c2) z = Math.max(z, p.z + Math.sqrt(c2 - d2));
      }
      if (s + 1.3 * z < cout) [mieux, cout] = [{ k, dx, dy, z, r }, s + 1.3 * z];
    }
    pose.push(mieux!);
  }
  return pose.sort((a, b) => a.z * 0.89 - a.dy * 0.45 - (b.z * 0.89 - b.dy * 0.45));
}

/** Places d'objets posés au même endroit, en anneaux serrés autour du centre ; `pas` : écart entre deux voisins. */
export function anneaux(n: number, pas: number): [number, number][] {
  const out: [number, number][] = n > 0 ? [[0, 0]] : [];
  for (let k = 1; out.length < n; k++) {
    const m = Math.min(6 * k, n - out.length);
    for (let i = 0; i < m; i++) {
      const a = (i / m) * 2 * Math.PI + (k % 2) * 0.5;
      out.push([k * pas * Math.cos(a), k * pas * Math.sin(a)]);
    }
  }
  return out;
}

/** Réunit les lieux trop proches pour ce zoom (distance en unités Mercator) ; ils se séparent en approchant. */
export function grouper<T extends { x: number; y: number }>(lieux: T[], distance: number): { x: number; y: number; membres: T[] }[] {
  const casier = new Map<string, { x: number; y: number; membres: T[] }[]>();
  const out: { x: number; y: number; membres: T[] }[] = [];
  for (const l of lieux) {
    const [i, j] = [Math.floor(l.x / distance), Math.floor(l.y / distance)];
    let g: (typeof out)[number] | undefined;
    for (let a = -1; a <= 1 && !g; a++) for (let b = -1; b <= 1 && !g; b++) g = casier.get(`${i + a},${j + b}`)?.find((c) => Math.hypot(c.x - l.x, c.y - l.y) < distance);
    if (g) {
      g.membres.push(l);
      continue;
    }
    g = { x: l.x, y: l.y, membres: [l] };
    out.push(g);
    const c = `${i},${j}`;
    const v = casier.get(c);
    if (v) v.push(g);
    else casier.set(c, [g]);
  }
  for (const g of out) {
    g.x = g.membres.reduce((s, m) => s + m.x, 0) / g.membres.length;
    g.y = g.membres.reduce((s, m) => s + m.y, 0) / g.membres.length;
  }
  return out.sort((a, b) => a.y - b.y);
}

/** Emprise de l'écran en km, élargie : une colonne haute au sud de l'écran y dépasse encore. */
export function empriseKm(r: Repere, [ox, ny, ex, sy]: [number, number, number, number], margeKm: number, sudKm: number): [number, number, number, number] {
  const p = [r.vers(ox, ny), r.vers(ex, ny), r.vers(ox, sy), r.vers(ex, sy)];
  const [xs, ys] = [p.map((q) => q[0]), p.map((q) => q[1])];
  return [Math.min(...xs) - margeKm, Math.min(...ys) - margeKm - sudKm, Math.max(...xs) + margeKm, Math.max(...ys) + margeKm];
}
