// La maison de « Niveau de vie et pollution » : une seule géométrie, vue de biais, pour la carte (planche d'images
// lue par volumeLayer.ts), le récit (canvas) et les légendes (SVG). Le toit dit le niveau de vie de la commune, le
// sol gris un air au-dessus du repère de l'OMS, la cheminée rayée un site Seveso proche. Sans navigateur ici, sauf
// `peindre` et `planche`, qui reçoivent un canvas.

export type Pt = [number, number];
export type Face = { p: Pt[]; c: string };
export type Aspect = {
  /** cinquième de niveau de vie, 0 (le plus modeste) à 4 (le plus aisé) */
  toit: number;
  /** NO₂ au-dessus du repère de l'OMS */
  air: boolean;
  /** site Seveso à moins de 5 km de la mairie */
  usine: boolean;
};
export type Teintes = { toits: string[]; pre: string; sale: string; mur: string; ombre: string };

/** Toits du plus modeste au plus aisé ; le jaune du milieu sépare deux familles lisibles par les daltoniens. */
export const MAISON: Record<"clair" | "sombre", Teintes> = {
  clair: { toits: ["#C8432D", "#EE9A48", "#F5DD8E", "#5FB0AD", "#1B5F86"], pre: "#C6CFAB", sale: "#4A474C", mur: "#F4EFE4", ombre: "rgba(40,30,24,.26)" },
  sombre: { toits: ["#E2543A", "#F2A04C", "#F4DC8C", "#62BDB8", "#3F8FC4"], pre: "#33463B", sale: "#8A828C", mur: "#E3DFD8", ombre: "rgba(0,0,0,.42)" },
};

// Unité : la demi-largeur du sol sous la maison. x vers l'est, y vers le haut de l'écran.
const ANGLE = -0.36; // le faîte descend un peu vers la droite : on voit la façade et un pignon
const [C, S] = [Math.cos(ANGLE), Math.sin(ANGLE)];
const [L, W, MUR, FAITE] = [0.62, 0.38, 0.5, 0.93]; // demi-longueur, demi-largeur, hauteurs des murs et du faîte
const [DEBORD, RIVE] = [0.08, 0.05]; // débord du toit, sur les pignons et sur les façades
/** Point de la maison (le long du faîte, en travers, hauteur) → plan de l'image. */
const pt = (u: number, v: number, z: number): Pt => [u * C - v * S, u * S + v * C + z];
const pente = (FAITE - MUR) / W;
const bas = MUR - pente * RIVE; // bord du toit

/** Assombrit (k < 1) ou éclaircit (k > 1) une couleur #rrggbb. */
export function nuance(hex: string, k: number): string {
  const n = parseInt(hex.slice(1), 16);
  const f = (v: number) => Math.round(k <= 1 ? v * k : v + (255 - v) * (k - 1));
  return `rgb(${f(n >> 16)},${f((n >> 8) & 255)},${f(n & 255)})`;
}

const ellipse = (x: number, y: number, a: number, b: number, de = 0, vers = 2 * Math.PI, n = 14): Pt[] =>
  Array.from({ length: n + 1 }, (_, i) => {
    const t = de + ((vers - de) * i) / n;
    return [x + a * Math.cos(t), y + b * Math.sin(t)];
  });

const [CX, CY, CR, CH] = [0.7, 0.42, 0.135, 1.62]; // cheminée : place, rayon, hauteur

/** Les faces d'une maison, de la plus lointaine à la plus proche. */
export function faces({ toit, air, usine }: Aspect, t: Teintes, sol = true): Face[] {
  const base = t.toits[toit];
  const out: Face[] = [];
  if (sol) out.push({ p: [[-1, -0.9], [1, -0.9], [1, 0.9], [-1, 0.9]], c: air ? t.sale : t.pre });
  // ombre portée vers le sud-est
  const o = (u: number, v: number, z: number): Pt => {
    const [x, y] = pt(u, v, 0);
    return [x + z * 0.62, y - z * 0.3];
  };
  const [lu, lv] = [L + DEBORD, W + RIVE];
  out.push({ p: [pt(-L, W, 0), o(-lu, 0, FAITE), o(lu, 0, FAITE), o(lu, -lv, bas), pt(L, -W, 0), pt(-L, -W, 0)], c: t.ombre });
  if (usine) {
    out.push({ p: [[CX - 0.06, CY + 0.1], [CX + 0.42, CY - 0.18], [CX + 0.42, CY - 0.42], [CX, CY - 0.13]], c: t.ombre });
    const n = 5;
    for (let i = 0; i < n; i++) {
      const [y0, y1] = [CY + (CH * i) / n, CY + (CH * (i + 1)) / n];
      const c = i % 2 ? "#FBFAF6" : "#D7263D";
      // un corps, puis son flanc est à l'ombre
      out.push({ p: [...ellipse(CX, y0, CR, CR * 0.55, Math.PI, 2 * Math.PI, 8), ...ellipse(CX, y1, CR, CR * 0.55, 2 * Math.PI, Math.PI, 8)], c });
      out.push({ p: [...ellipse(CX, y0, CR, CR * 0.55, 1.62 * Math.PI, 2 * Math.PI, 5), ...ellipse(CX, y1, CR, CR * 0.55, 2 * Math.PI, 1.62 * Math.PI, 5)], c: nuance(c.length === 7 ? c : "#D7263D", 0.76) });
    }
    out.push({ p: ellipse(CX, CY + CH, CR, CR * 0.55), c: "#B01C31" }, { p: ellipse(CX, CY + CH, CR * 0.68, CR * 0.36), c: "#2B2628" });
  }
  out.push({ p: [pt(-lu, lv, bas), pt(lu, lv, bas), pt(lu, 0, FAITE), pt(-lu, 0, FAITE)], c: nuance(base, 1.22) });
  out.push({ p: [pt(L, -W, 0), pt(L, W, 0), pt(L, W, MUR), pt(L, 0, FAITE), pt(L, -W, MUR)], c: nuance(t.mur, 0.68) });
  out.push({ p: [pt(-L, -W, 0), pt(L, -W, 0), pt(L, -W, MUR), pt(-L, -W, MUR)], c: t.mur });
  const facade = (u: number, l: number, z0: number, z1: number): Pt[] => [pt(u - l, -W, z0), pt(u + l, -W, z0), pt(u + l, -W, z1), pt(u - l, -W, z1)];
  out.push({ p: facade(-0.02, 0.085, 0, 0.3), c: "#37333A" }, { p: facade(-0.36, 0.085, 0.13, 0.29), c: "#4B5560" }, { p: facade(0.32, 0.085, 0.13, 0.29), c: "#4B5560" });
  // ombre du toit sur la façade, puis le versant du sud, son bord et le faîte
  out.push({ p: facade(0, L, MUR - 0.12, MUR), c: "rgba(40,30,30,.22)" });
  out.push({ p: [pt(-lu, -lv, bas), pt(lu, -lv, bas), pt(lu, 0, FAITE), pt(-lu, 0, FAITE)], c: base });
  for (const k of [0.33, 0.66]) {
    const [v, z] = [-lv * k, FAITE - pente * lv * k];
    out.push({ p: [pt(-lu, v, z), pt(lu, v, z), pt(lu, v - 0.018, z - 0.02), pt(-lu, v - 0.018, z - 0.02)], c: nuance(base, 0.86) });
  }
  out.push({ p: [pt(-lu, -lv, bas), pt(lu, -lv, bas), pt(lu, -lv, bas - 0.05), pt(-lu, -lv, bas - 0.05)], c: nuance(base, 0.72) });
  out.push({ p: [pt(-lu, 0, FAITE), pt(lu, 0, FAITE), pt(lu, -0.03, FAITE - 0.03), pt(-lu, -0.03, FAITE - 0.03)], c: nuance(base, 1.4) });
  return out;
}

/** Cadre d'une image de maison, dans la même unité : assez large pour la cheminée et son ombre. */
export const CADRE = { x0: -1.05, x1: 1.25, y0: -1, y1: 2.2 } as const;
export const numero = (a: Aspect) => a.toit + 5 * ((a.air ? 1 : 0) + (a.usine ? 2 : 0));

type Ctx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
/** Dessine une maison, pied en (x, y), `r` pixels par unité. */
export function peindre(ctx: Ctx, x: number, y: number, r: number, a: Aspect, t: Teintes, sol = true) {
  ctx.lineJoin = "round";
  for (const { p, c } of faces(a, t, sol)) {
    ctx.beginPath();
    p.forEach(([u, v], i) => (i ? ctx.lineTo(x + u * r, y - v * r) : ctx.moveTo(x + u * r, y - v * r)));
    ctx.closePath();
    ctx.fillStyle = c;
    ctx.fill();
    if (!c.startsWith("rgba")) {
      // un filet de la même couleur ferme les coutures entre deux faces
      ctx.strokeStyle = c;
      ctx.lineWidth = 0.6;
      ctx.stroke();
    }
  }
}

/** Les vingt maisons possibles, cinq par rangée, sur un canvas ; `r` pixels par unité. */
export function planche(canvas: HTMLCanvasElement, r: number, t: Teintes): { colonnes: number; rangees: number } {
  const [w, h] = [Math.ceil((CADRE.x1 - CADRE.x0) * r), Math.ceil((CADRE.y1 - CADRE.y0) * r)];
  canvas.width = w * 5;
  canvas.height = h * 4;
  const ctx = canvas.getContext("2d")!;
  for (let i = 0; i < 20; i++) {
    const [col, rang] = [i % 5, Math.floor(i / 5)];
    peindre(ctx, col * w - CADRE.x0 * r, rang * h + CADRE.y1 * r, r, { toit: col, air: (rang & 1) === 1, usine: rang >= 2 }, t);
  }
  return { colonnes: 5, rangees: 4 };
}

// ── Une maison pour plusieurs communes ────────────────────────────────────

export type Commune = { i: number; x: number; y: number; pop: number; toit: number; air: boolean; usine: boolean };
export type Groupe = Aspect & { x: number; y: number; pop: number; /** ligne de la commune la plus peuplée */ i: number; communes: number; /** habitants : au-dessus du repère de l'air, près d'un site Seveso */ parAir: number; parUsine: number };

/** Rassemble les communes voisines : la plus peuplée garde sa place et prend celles qui sont à moins de `distance`.
 * L'aspect est celui du plus grand nombre d'habitants. `communes` : de la plus à la moins peuplée. */
export function rassembler(communes: Commune[], distance: number): Groupe[] {
  type G = Groupe & { toits: number[] };
  const casier = new Map<number, G[]>();
  const cle = (i: number, j: number) => i * 2 ** 22 + j;
  const out: G[] = [];
  for (const c of communes) {
    const [i, j] = [Math.floor(c.x / distance), Math.floor(c.y / distance)];
    let g: G | undefined;
    let mieux = distance;
    for (let a = -1; a <= 1; a++)
      for (let b = -1; b <= 1; b++)
        for (const v of casier.get(cle(i + a, j + b)) ?? []) {
          const d = Math.hypot(v.x - c.x, v.y - c.y);
          if (d < mieux) [mieux, g] = [d, v];
        }
    if (!g) {
      g = { x: c.x, y: c.y, pop: 0, i: c.i, communes: 0, parAir: 0, parUsine: 0, toits: [0, 0, 0, 0, 0], toit: 0, air: false, usine: false };
      out.push(g);
      const k = cle(i, j);
      const v = casier.get(k);
      if (v) v.push(g);
      else casier.set(k, [g]);
    }
    g.pop += c.pop;
    g.communes++;
    g.toits[c.toit] += c.pop;
    if (c.air) g.parAir += c.pop;
    if (c.usine) g.parUsine += c.pop;
  }
  for (const g of out) {
    g.toit = g.toits.indexOf(Math.max(...g.toits));
    g.air = g.parAir * 2 > g.pop;
    g.usine = g.parUsine * 2 > g.pop;
  }
  return out.sort((a, b) => a.y - b.y);
}

/** Taille d'une maison à l'écran, en pixels, selon ses habitants (avant l'effet du zoom). */
export const tailleMaison = (pop: number) => Math.max(5.5, Math.min(14, 6.4 + 2.2 * Math.log10(Math.max(pop, 1) / 1000)));
