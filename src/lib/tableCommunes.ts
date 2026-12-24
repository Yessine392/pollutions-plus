// Une valeur par commune dans une expression MapLibre, sans énumérer 35 000 codes. MapLibre joint l'expression
// d'une couche à chaque tuile que ses processus lui rendent : une longue liste « match » est alors recopiée puis
// relue, entrée par entrée, à chaque tuile, et la carte saccade. Ici, une lettre par commune, rangée à son numéro
// dans des chaînes de cent : la même table se recopie d'un bloc.
import type { ExpressionSpecification } from "maplibre-gl";

/** Identifiant numérique des tuiles du site : 2A004 → 200004, 2B004 → 201004, 01004 → 1004. */
export const numeroCommune = (code: string) => Number(code.replace("2A", "200").replace("2B", "201"));

const CENT = 100;
const RANGS = 2100; // la Corse finit à 201 999
const LETTRES = "0123456789abcdefghijklmnopqrstuvwxyz";

/** Où lire la commune : identifiant des tuiles du site, ou code INSEE en propriété (tuiles de l'IGN). */
export type Cle = "id" | "code_insee";
const NUMERO: Record<Cle, unknown> = {
  id: ["to-number", ["id"], 0],
  code_insee: [
    "let",
    "code",
    ["to-string", ["get", "code_insee"]],
    ["to-number", ["var", "code"], ["+", ["case", ["in", "2B", ["var", "code"]], 201000, 200000], ["to-number", ["slice", ["var", "code"], 2], 0]]],
  ],
};

/** Rang du groupe où se trouve la commune, en une lettre (« 0 », « 1 »…) ; une espace si elle n'est dans aucun. */
export function groupeCommune(groupes: string[][], cle: Cle): unknown[] {
  const table = Array.from({ length: RANGS }, () => "");
  const lignes = new Map<number, string[]>();
  groupes.forEach((codes, g) => {
    for (const c of codes) {
      const n = numeroCommune(c);
      const k = Math.floor(n / CENT);
      if (!(k >= 0 && k < RANGS)) continue;
      let l = lignes.get(k);
      if (!l) lignes.set(k, (l = Array<string>(CENT).fill(" ")));
      l[n % CENT] = LETTRES[g];
    }
  });
  for (const [k, l] of lignes) table[k] = l.join("");
  const n = ["var", "n"];
  const rang = ["%", n, CENT];
  return ["let", "n", NUMERO[cle], ["slice", ["at", ["min", RANGS - 1, ["floor", ["/", n, CENT]]], ["literal", table]], rang, ["+", rang, 1]]];
}

/** Couleur de chaque commune selon son groupe. */
export function couleurCommune(groupes: string[][], couleurs: string[], defaut: string, cle: Cle): ExpressionSpecification | string {
  const cas = groupes.flatMap((codes, g) => (codes.length ? [LETTRES[g], couleurs[g]] : []));
  if (!cas.length) return defaut;
  return ["match", groupeCommune(groupes, cle), ...cas, defaut] as unknown as ExpressionSpecification;
}
