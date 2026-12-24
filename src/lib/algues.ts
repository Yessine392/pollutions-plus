// Grille de 25 m des algues en putréfaction, regroupée selon le zoom. Sans carte ni React, donc testable seule.
import type { AlguesGrille } from "./territoire.ts";

export type Bloc = { x: number; y: number; part: number; n: number };

/** Cases de la grille regroupées par carrés de 2^k : place et couverture moyennes des cases touchées (km, L93). */
export function regrouperAlgues(g: AlguesGrille, k: number): Bloc[] {
  const blocs = new Map<number, Bloc>();
  let [i, j] = [0, 0];
  g.parts.forEach((p, n) => {
    i += g.di[n];
    j += g.dj[n];
    const cle = (i >> k) * 1e6 + (j >> k);
    const b = blocs.get(cle) ?? { x: 0, y: 0, part: 0, n: 0 };
    b.x += ((j + 0.5) * g.pas) / 1000;
    b.y += ((0.5 - i) * g.pas) / 1000;
    b.part += p / 100;
    b.n++;
    blocs.set(cle, b);
  });
  return [...blocs.values()].map((b) => ({ x: b.x / b.n, y: b.y / b.n, part: b.part / b.n, n: b.n }));
}
