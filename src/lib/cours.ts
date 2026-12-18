// Cours d'eau du réseau détaillé (carte/reseau.json) : chaque tronçon appartient à un cours d'eau, de sa
// source à sa confluence (ou à la mer). Le découpage et les noms viennent de scripts/build_carte.mjs
// (le plus fort débit continue le cours, les libellés des stations Hub'Eau donnent le nom).
import type { ReseauCarte } from "./rivers.ts";

export type Cours = {
  id: number;
  nom: string | null;
  /** cours d'eau rejoint à la confluence, -1 : la mer (ou la frontière) */
  aval: number;
  km: number;
  debit: number;
  stations: number;
  /** par paramètre : [stations, moyenne, stations au-dessus du repère] */
  mesures: Record<string, [number, number, number] | null>;
};

const coursCache = new WeakMap<ReseauCarte, { cours: Cours[]; troncons: number[][]; affluents: number[][] }>();

/** Les cours d'eau du réseau, les tronçons de chacun (de l'aval vers l'amont) et leurs affluents directs. */
export function coursDuReseau(d: ReseauCarte) {
  const hit = coursCache.get(d);
  if (hit) return hit;
  const cc = d.colonnes_cours ?? [];
  const keys = cc.slice(5);
  const cours: Cours[] = (d.cours ?? []).map((r, id) => ({
    id,
    nom: r[0] as string | null,
    aval: r[1] as number,
    km: r[2] as number,
    debit: r[3] as number,
    stations: r[4] as number,
    mesures: Object.fromEntries(keys.map((k, j) => [k, (r[5 + j] as [number, number, number] | null) ?? null])),
  }));
  const iCours = d.colonnes.indexOf("cours");
  const troncons: number[][] = cours.map(() => []);
  if (iCours >= 0) d.troncons.forEach((t, i) => troncons[t[iCours] as number]?.push(i));
  const affluents: number[][] = cours.map(() => []);
  for (const c of cours) if (c.aval >= 0) affluents[c.aval]?.push(c.id);
  for (const a of affluents) a.sort((x, y) => cours[y].debit - cours[x].debit);
  const res = { cours, troncons, affluents };
  coursCache.set(d, res);
  return res;
}

/** Le cours d'eau et, si demandé, tout ce qui s'y jette en amont (son bassin). */
export function coursSelection(d: ReseauCarte, id: number, bassin: boolean): Set<number> {
  const { affluents } = coursDuReseau(d);
  const sel = new Set([id]);
  if (!bassin) return sel;
  const pile = [id];
  while (pile.length)
    for (const a of affluents[pile.pop()!] ?? [])
      if (!sel.has(a)) {
        sel.add(a);
        pile.push(a);
      }
  return sel;
}

/** « Loire », ou pour un cours sans nom : « Affluent de la Vienne » (le premier nom trouvé en aval). */
export function nomCours(cours: Cours[], id: number): string {
  const c = cours[id];
  if (!c) return "Cours d'eau";
  if (c.nom) return c.nom;
  let a = c.aval;
  for (let n = 0; a >= 0 && n < 50; n++, a = cours[a].aval) if (cours[a].nom) return `Affluent : ${cours[a].nom}`;
  return "Cours d'eau sans nom";
}

/** Liste pour la recherche : cours nommés, du plus long au plus court ; homonymes précisés par leur aval. */
export function coursRecherche(cours: Cours[]): { id: number; label: string }[] {
  const named = cours.filter((c) => c.nom && c.km >= 3).sort((a, b) => b.km - a.km);
  const compte = new Map<string, number>();
  for (const c of named) compte.set(c.nom!, (compte.get(c.nom!) ?? 0) + 1);
  return named.map((c) => ({
    id: c.id,
    label: compte.get(c.nom!)! > 1 ? `${c.nom} (${c.aval >= 0 ? `vers ${nomCours(cours, c.aval)}` : "vers la mer"}, ${c.km} km)` : c.nom!,
  }));
}

/** Emprise [ouest, sud, est, nord] des tronçons choisis. */
export function emprise(d: ReseauCarte, troncons: Iterable<number>, decode: (f: number[]) => [number, number][]) {
  let w = 180, s = 90, e = -180, n = -90;
  for (const i of troncons)
    for (const [x, y] of decode(d.troncons[i][0] as number[])) {
      if (x < w) w = x;
      if (x > e) e = x;
      if (y < s) s = y;
      if (y > n) n = y;
    }
  return w <= e ? ([w, s, e, n] as [number, number, number, number]) : null;
}

const cle = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z]+/g, " ").trim();

/** Le plus long cours d'eau qui porte ce nom (« Aisne et Oise » : le premier nom suffit), -1 sinon. */
export function coursParNom(d: ReseauCarte, nom: string): number {
  const { cours } = coursDuReseau(d);
  const k = cle(nom.split(/ et /)[0]);
  let best = -1;
  for (const c of cours) if (c.nom && cle(c.nom) === k && (best < 0 || c.km > cours[best].km)) best = c.id;
  return best;
}
