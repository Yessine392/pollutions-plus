// Mise en scène du récit « Qui vit à côté des usines ? » : où va chaque maison à chaque étape. Sans canvas ni React.
import type { Aspect } from "./maison.ts";

/** public/data/rendus/niveau-vie.json (scripts/rendus/niveau_vie.py). Distances en km, y vers le bas. */
export type VillageData = {
  source: string;
  /** habitants par maison */
  maison: number;
  /** écart entre deux maisons sur la carte déformée */
  pas: number;
  taille: [number, number];
  /** cinquième de niveau de vie, air, usine, ville, commune principale, vraie place, place déformée */
  maisons: [number, 0 | 1, 0 | 1, 0 | 1, string, number, number, number, number][];
  /** sommets : vraie place, place déformée */
  contours: [number, number, number, number][][];
  villes: [string, number, number, number, number][];
};
export type Tri = "usine" | "air";
/** Une étape : la carte (vraie ou déformée), ou les maisons rangées par niveau de vie. */
export type Scene =
  | { genre: "carte"; forme: "vraie" | "deformee"; garder?: Tri; toits?: number[] }
  | { genre: "rangs"; tri: Tri; separer?: boolean };

export type Place = { x: number; y: number; /** demi-largeur du sol */ r: number; /** 1 : pleine, 0 : effacée */ a: number };
/** Un bloc de maisons rangées : son cadre, sa part au-dessus du trait, et ce qu'il compte. */
export type Bloc = { x: number; y: number; l: number; h: number; toit: number; ville: boolean | null; n: number; part: number; trait: number };
export type Cadre = { x: number; y: number; l: number; h: number };

export const aspect = (m: VillageData["maisons"][number]): Aspect => ({ toit: m[0], air: !!m[1], usine: !!m[2] });

/** Échelle et origine de la carte dans le cadre. */
export function cadrer(d: VillageData, c: Cadre) {
  const k = Math.min(c.l / d.taille[0], c.h / d.taille[1]);
  return { k, x: c.x + (c.l - d.taille[0] * k) / 2, y: c.y + (c.h - d.taille[1] * k) / 2 };
}

const RATIO = 1.02; // hauteur d'une rangée par rapport à sa largeur : la cheminée garde un peu de place

/** Range des blocs de `n` maisons l'un sous l'autre dans un cadre : nombre de colonnes et pas (px) le plus grand possible. */
export function trame(n: number[], l: number, h: number): { cols: number; pas: number } {
  let mieux = { cols: 1, pas: 0 };
  for (let cols = 1; cols <= 40; cols++) {
    const pas = Math.min(l / cols, h / (n.reduce((s, x) => s + Math.ceil(x / cols), 0) * RATIO));
    if (pas > mieux.pas) mieux = { cols, pas };
  }
  return mieux;
}

export function placer(d: VillageData, s: Scene, c: Cadre): { places: Place[]; blocs: Bloc[] } {
  if (s.genre === "carte") {
    const o = cadrer(d, c);
    const j = s.forme === "vraie" ? 5 : 7;
    const r = (d.pas / 2) * o.k * (s.forme === "vraie" ? 0.72 : 0.97);
    const places = d.maisons.map((m) => ({
      x: o.x + (m[j] as number) * o.k,
      y: o.y + (m[j + 1] as number) * o.k,
      r,
      a: (s.garder && !m[s.garder === "usine" ? 2 : 1]) || (s.toits && !s.toits.includes(m[0])) ? 0 : 1,
    }));
    return { places, blocs: [] };
  }
  const k = s.tri === "usine" ? 2 : 1;
  const places = new Array<Place>(d.maisons.length);
  const blocs: Bloc[] = [];
  const rangees = s.separer ? [true, false] : [null];
  const marge = Math.min(14, c.l * 0.02);
  const large = (c.l - 4 * marge) / 5;
  const texte = Math.max(38, Math.min(70, c.h * 0.1)); // place des chiffres au-dessus de chaque bloc
  const groupes = rangees.map((v) => [0, 1, 2, 3, 4].map((q) => d.maisons.map((_, i) => i).filter((i) => d.maisons[i][0] === q && (v === null || !!d.maisons[i][3] === v))));
  // même taille de maison partout : les blocs se comparent
  const gros = groupes.map((g) => Math.max(...g.map((x) => x.length)));
  const libre = c.h - rangees.length * texte;
  const { cols, pas } = trame(gros, large, libre);
  let y = c.y;
  rangees.forEach((ville, g) => {
    const haut = Math.ceil(gros[g] / cols) * pas * RATIO;
    y += texte;
    groupes[g].forEach((l, toit) => {
      const x = c.x + toit * (large + marge) + (large - cols * pas) / 2;
      const pied = y + haut;
      const oui = l.filter((i) => d.maisons[i][k]);
      // les maisons concernées en bas : leur hauteur est la part à lire
      [...oui, ...l.filter((i) => !d.maisons[i][k])].forEach((i, n) => {
        places[i] = { x: x + ((n % cols) + 0.5) * pas, y: pied - (Math.floor(n / cols) + 0.5) * pas * RATIO, r: pas * 0.47, a: n < oui.length ? 1 : 0 };
      });
      const h = Math.ceil(l.length / cols) * pas * RATIO;
      blocs.push({ x, y: pied - h, l: cols * pas, h, toit, ville, n: l.length, part: l.length ? oui.length / l.length : 0, trait: pied - (oui.length / cols) * pas * RATIO });
    });
    y = y + haut;
  });
  return { places, blocs };
}
