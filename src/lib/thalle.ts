// Forme des lichens de la carte de l'azote : des rosettes de lobes bombés, calculées une fois et rangées dans une
// planche de textures (pente, creux, silhouette) que la carte graphique éclaire ensuite.

export const COTE = 256; // pixels d'une rosette
export const COLS = 4; // variantes
/** Rayon en largeurs de lobe : une petite rosette a peu de lobes, une grande beaucoup */
export const TAILLES = [2.3, 3.5, 4.9];
export const MARGE = 1.1; // la vignette dépasse un peu le rayon

/** Tirage reproductible (mulberry32). */
export function hasard(graine: number) {
  let a = graine >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Une rosette : hauteur (-1 hors du lichen) et éclat du lobe (0 au bord, 1 au sommet), rayon 1. */
export function rosette(taille: number, graine: number, n = COTE): { z: Float32Array; s: Float32Array } {
  const al = hasard(graine);
  const entre = (a: number, b: number) => a + (b - a) * al();
  const z = new Float32Array(n * n).fill(-1);
  const s = new Float32Array(n * n);
  const l = 1 / taille;
  const px = (2 * MARGE) / n;
  let rang = 0;
  for (let rc = 1 - l * 0.95; rc > l * 0.3; rc -= l * 1.02, rang++) {
    const m = Math.max(6, Math.round((2 * Math.PI * rc) / (l * 0.78)));
    const t0 = entre(0, 6.28);
    for (let k = 0; k < m; k++) {
      const a = t0 + ((k + entre(-0.28, 0.28)) * 2 * Math.PI) / m;
      const r = rc + entre(-0.35, 0.18) * l * (rang ? 0.7 : 1);
      const b = l * entre(0.36, 0.52);
      const L = Math.min(l * entre(0.95, 1.5), 1.07 - r); // reste dans la vignette
      const fourche = al() < (rang ? 0.35 : 0.7) ? [-0.38, 0.38] : [0];
      for (const da of fourche) lobe(r * Math.cos(a), r * Math.sin(a), a + da, b, L, rang);
    }
  }
  function lobe(cx: number, cy: number, a: number, b: number, L: number, rang: number) {
    const [ca, sa] = [Math.cos(a), Math.sin(a)];
    const borne = (v: number) => Math.max(0, Math.min(n, Math.round((v + MARGE) / px)));
    for (let j = borne(cy - L); j < borne(cy + L); j++)
      for (let i = borne(cx - L); i < borne(cx + L); i++) {
        const [x, y] = [(i + 0.5) * px - MARGE - cx, (j + 0.5) * px - MARGE - cy];
        const u = x * ca + y * sa;
        const v = y * ca - x * sa;
        const w = b * (1 + 0.22 * Math.max(-1, Math.min(1, u / L)));
        const d = 1 - (u / L) ** 2 - (v / w) ** 2;
        if (d <= 0) continue;
        const h = Math.sqrt(d) * b * 0.62 + 0.07 * l * rang ** 0.7 + 0.12 * u;
        const q = j * n + i;
        if (h > z[q]) {
          z[q] = h;
          s[q] = Math.sqrt(d);
        }
      }
  }
  return { z, s };
}

/** La planche, en RVBA : pentes est et nord, éclat, silhouette. Une ligne par taille. */
export function planche(n = COTE): { data: Uint8Array; w: number; h: number } {
  const w = n * COLS;
  const h = n * TAILLES.length;
  const data = new Uint8Array(w * h * 4);
  const px = (2 * MARGE) / n;
  TAILLES.forEach((t, li) => {
    for (let co = 0; co < COLS; co++) {
      const { z, s } = rosette(t, 101 + li * 17 + co * 7, n);
      const al = hasard(li * 31 + co + 1);
      // grain de la surface, adouci sur deux pixels
      const g = Float32Array.from({ length: n * n }, () => al() - 0.5);
      const grain = (q: number) => (g[q] + g[q + 1] + g[q + n] + g[q + n + 1]) * 0.006;
      for (let j = 2; j < n - 2; j++)
        for (let i = 2; i < n - 2; i++) {
          const q = j * n + i;
          const o = ((li * n + j) * w + co * n + i) * 4;
          data[o] = data[o + 1] = 128;
          if (z[q] <= -1) continue;
          const v = (p: number) => (z[p] <= -1 ? 0 : z[p]) + grain(p);
          const gx = (v(q + 1) - v(q - 1)) / (2 * px);
          const gy = (v(q + n) - v(q - n)) / (2 * px);
          const k = 1 / Math.hypot(gx, gy, 1);
          data[o] = Math.round(128 - gx * k * 127);
          data[o + 1] = Math.round(128 - gy * k * 127);
          data[o + 2] = Math.round(Math.max(0, Math.min(1, s[q])) * 255);
          data[o + 3] = 255;
        }
    }
  });
  return { data, w, h };
}
export const ligneTaille = (rayonEnLobes: number) => TAILLES.reduce((m, t, k) => (Math.abs(t - rayonEnLobes) < Math.abs(TAILLES[m] - rayonEnLobes) ? k : m), 0);
