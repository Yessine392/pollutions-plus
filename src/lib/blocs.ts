// Repérage à l'avance de ce que les strates ont à dessiner : par bloc de mailles, entre quels paliers passe le
// champ, et y a-t-il de la terre, de la mer ? Le bloc compte aussi ses huit voisins : un pixel sait ainsi,
// d'une seule lecture, qu'aucune feuille plus haute n'est à portée d'ombre, et s'épargne la recherche. Le
// dessin est le même ; un téléphone le fait plusieurs fois plus vite. Séparé de WebGL pour se tester sans navigateur.

/** Mailles par côté d'un bloc, au niveau le plus fin ; il double à chaque niveau. */
export const COTE_BLOC = 4;
export type Blocs = {
  /** largeur et hauteur du niveau 0 (puissances de deux) */
  l: number;
  h: number;
  /** par niveau, quatre octets par bloc : paliers franchis au moins, au plus, terre, mer */
  niveaux: Uint8Array[];
};
type Rect = [number, number, number, number];
export type Etats = { n: number; /** 1 : terre, 2 : mer, 3 : les deux */ v: Uint8Array };

/** Résume une silhouette (carré de `t` pixels RVBA) en n × n cases ; `n` divise `t`. */
export function resumer(px: ArrayLike<number>, t: number, n: number): Etats {
  const v = new Uint8Array(n * n);
  const k = t / n;
  for (let y = 0, o = 0; y < t; y++) {
    const ligne = Math.floor(y / k) * n;
    for (let c = 0; c < n; c++) {
      let e = 0;
      for (let x = 0; x < k; x++, o += 4) e |= px[o] === 0 ? 2 : px[o] === 255 ? 1 : 3;
      v[ligne + c] |= e;
    }
  }
  return { n, v };
}

const pot = (n: number) => 2 ** Math.ceil(Math.log2(Math.max(1, n)));
const fusion = (d: Uint8Array, o: number, s: Uint8Array, p: number) => {
  if (s[p + 2] === 0 && s[p + 3] === 0) return; // bloc hors du champ
  d[o] = Math.min(d[o], s[p]);
  d[o + 1] = Math.max(d[o + 1], s[p + 1]);
  d[o + 2] |= s[p + 2];
  d[o + 3] |= s[p + 3];
};
const vide = (l: number, h: number) => {
  const b = new Uint8Array(l * h * 4);
  for (let i = 0; i < b.length; i += 4) b[i] = 255;
  return b;
};

/** `a`, `b` : champ avant et après ; `rect` : son emprise ; `pays` : la silhouette et son emprise. */
export function faireBlocs(a: ArrayLike<number>, b: ArrayLike<number>, nx: number, ny: number, paliers: number[], rect: Rect, pays: { etats: Etats; rect: Rect } | null): Blocs {
  const [l, h] = [pot(nx / COTE_BLOC), pot(ny / COTE_BLOC)];
  const [cx, cy] = [Math.ceil(nx / COTE_BLOC), Math.ceil(ny / COTE_BLOC)];
  // la texture arrondit les valeurs (demi-flottants) : un palier tout proche compte comme franchi ou non
  const franchis = (v: number, sens: number) => {
    const w = v + sens * (Math.abs(v) * 0.002 + 1e-4);
    let n = 0;
    while (n < paliers.length && w >= paliers[n]) n++;
    return n;
  };
  const etat = (i: number, j: number) => {
    if (!pays) return 1;
    const { etats, rect: r } = pays;
    const enCase = (u: number, k: 0 | 1) => {
      const m = rect[k] + (rect[k + 2] - rect[k]) * u;
      return ((m - r[k]) / (r[k + 2] - r[k])) * etats.n;
    };
    const [x0, x1] = [enCase((i * COTE_BLOC) / nx, 0) - 0.2, enCase(((i + 1) * COTE_BLOC) / nx, 0) + 0.2].map(Math.floor);
    const [y0, y1] = [enCase((j * COTE_BLOC) / ny, 1) - 0.2, enCase(((j + 1) * COTE_BLOC) / ny, 1) + 0.2].map(Math.floor);
    let e = 0;
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) e |= x < 0 || y < 0 || x >= etats.n || y >= etats.n ? 2 : etats.v[y * etats.n + x];
    return e;
  };
  let seul = vide(l, h);
  for (let j = 0; j < cy; j++)
    for (let i = 0; i < cx; i++) {
      let [min, max] = [Infinity, -Infinity];
      // une maille de plus autour : l'interpolation la lit
      for (let y = Math.max(0, j * COTE_BLOC - 1); y <= Math.min(ny - 1, (j + 1) * COTE_BLOC); y++)
        for (let x = Math.max(0, i * COTE_BLOC - 1); x <= Math.min(nx - 1, (i + 1) * COTE_BLOC); x++) {
          const [p, q] = [a[y * nx + x], b[y * nx + x]];
          if (p < min) min = p;
          if (q < min) min = q;
          if (p > max) max = p;
          if (q > max) max = q;
        }
      const e = etat(i, j);
      seul.set([franchis(min, -1), franchis(max, 1), e & 1 ? 255 : 0, e & 2 ? 255 : 0], (j * l + i) * 4);
    }
  const niveaux: Uint8Array[] = [];
  for (let [m, n] = [l, h]; ; ) {
    const large = vide(m, n);
    for (let j = 0; j < n; j++)
      for (let i = 0; i < m; i++)
        for (let y = Math.max(0, j - 1); y <= Math.min(n - 1, j + 1); y++) for (let x = Math.max(0, i - 1); x <= Math.min(m - 1, i + 1); x++) fusion(large, (j * m + i) * 4, seul, (y * m + x) * 4);
    niveaux.push(large);
    if (m === 1 && n === 1) break;
    const [m2, n2] = [Math.max(1, m >> 1), Math.max(1, n >> 1)];
    const moitie = vide(m2, n2);
    for (let j = 0; j < n; j++) for (let i = 0; i < m; i++) fusion(moitie, (Math.floor((j * n2) / n) * m2 + Math.floor((i * m2) / m)) * 4, seul, (j * m + i) * 4);
    seul = moitie;
    [m, n] = [m2, n2];
  }
  return { l, h, niveaux };
}

/** Premier niveau dont un bloc couvre `portee` (même unité que `rect`) dans les deux sens. */
export function niveauBlocs(b: Blocs, nx: number, ny: number, rect: Rect, portee: number): number {
  const maille = Math.min((rect[2] - rect[0]) / nx, (rect[3] - rect[1]) / ny);
  let k = 0;
  while (k < b.niveaux.length - 1 && maille * COTE_BLOC * 2 ** k < portee) k++;
  return k;
}
