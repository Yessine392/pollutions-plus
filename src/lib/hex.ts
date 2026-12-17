// Maille hexagonale en projection Mercator : on range des points mesurés dans des hexagones
// de taille constante à l'écran, puis on résume chaque hexagone (moyenne, somme, dépassements).
// Aucune valeur n'est inventée : un hexagone sans mesure n'est pas dessiné, ou l'est en creux.

export type HexPoint = { lon: number; lat: number; v: number | null; over?: boolean };
export type HexCell = { ring: [number, number][]; n: number; empty: number; mean: number; sum: number; max: number; over: number };

const mx = (lon: number) => (lon + 180) / 360;
const my = (lat: number) => 0.5 - Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360)) / (2 * Math.PI);
const lon = (x: number) => x * 360 - 180;
const lat = (y: number) => (Math.atan(Math.exp((0.5 - y) * 2 * Math.PI)) * 360) / Math.PI - 90;

/** Rayon (en Mercator normalisé) donnant environ `px` pixels au niveau de zoom entier `z`. */
export const hexRadius = (z: number, px = 20) => px / (512 * 2 ** z);

export function hexBin(points: HexPoint[], R: number, shrink = 0.9): HexCell[] {
  const cells = new Map<string, { q: number; r: number; n: number; empty: number; sum: number; max: number; over: number }>();
  const s3 = Math.sqrt(3);
  for (const p of points) {
    const x = mx(p.lon);
    const y = my(p.lat);
    // coordonnées axiales (hexagones pointe en haut), puis arrondi cubique
    const qf = ((s3 / 3) * x - y / 3) / R;
    const rf = ((2 / 3) * y) / R;
    let q = Math.round(qf);
    let r = Math.round(rf);
    const s = Math.round(-qf - rf);
    const dq = Math.abs(q - qf);
    const dr = Math.abs(r - rf);
    const ds = Math.abs(s + qf + rf);
    if (dq > dr && dq > ds) q = -r - s;
    else if (dr > ds) r = -q - s;
    const key = `${q},${r}`;
    let c = cells.get(key);
    if (!c) cells.set(key, (c = { q, r, n: 0, empty: 0, sum: 0, max: 0, over: 0 }));
    if (p.v == null) {
      c.empty++;
      continue;
    }
    c.n++;
    c.sum += p.v;
    if (p.v > c.max) c.max = p.v;
    if (p.over) c.over++;
  }
  const out: HexCell[] = [];
  for (const c of cells.values()) {
    const cx = R * s3 * (c.q + c.r / 2);
    const cy = R * 1.5 * c.r;
    const ring: [number, number][] = [];
    for (let i = 0; i <= 6; i++) {
      const a = (Math.PI / 3) * i + Math.PI / 6;
      ring.push([lon(cx + R * shrink * Math.cos(a)), lat(cy + R * shrink * Math.sin(a))]);
    }
    out.push({ ring, n: c.n, empty: c.empty, mean: c.n ? c.sum / c.n : 0, sum: c.sum, max: c.max, over: c.over });
  }
  return out;
}
