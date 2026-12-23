import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { deplier, indexer } from "../src/lib/colonnes.ts";

test("colonnes : celle de devant (la plus au sud) l'emporte, le vide ne répond pas", () => {
  const carre = (x: number, y: number, h: number) => [x, y, x + 0.05, y, x + 0.05, y + h, x, y + h];
  const c = indexer([carre(2, 47, 0.05), carre(2, 46.9, 0.13)]); // du nord au sud
  assert.equal(c.trouver(2.02, 47.02), 1); // la pile du sud, haute, cache le pied de l'autre
  assert.equal(c.trouver(2.02, 47.04), 0);
  assert.equal(c.trouver(2.2, 47.02), -1);
  assert.deepEqual(c.contour(0)[0], c.contour(0).at(-1));
});

test("colonnes : contours en écarts", () => {
  assert.deepEqual(deplier([1500, 43000, 50, 0, 0, -20]), [1.5, 43, 1.55, 43, 1.55, 42.98]);
});

test("sols consommés : chaque pile se retrouve par son sommet, et le total suit les données", () => {
  const d = JSON.parse(readFileSync("public/data/rendus/artif.json", "utf8"));
  const contours = d.rows.map((r: [number, number, number, number[]]) => deplier(r[3]));
  const col = indexer(contours);
  const rate = contours.filter((c: number[]) => {
    const n = c.length / 2;
    const [x, y] = [0, 1].map((k) => c.reduce((s, v, i) => s + (i % 2 === k ? v : 0), 0) / n);
    return col.trouver(x, y) < 0;
  });
  assert.equal(rate.length, 0);
  const com = JSON.parse(readFileSync("public/data/artif.json", "utf8")).v as Record<string, [number | null]>;
  const total = Object.entries(com).reduce((s, [c, r]) => s + (c.startsWith("97") ? 0 : (r[0] ?? 0)), 0);
  const dessine = d.rows.reduce((s: number, r: [number]) => s + r[0], 0);
  // les cases de quelques hectares, sans bloc à elles, sont comptées dans les blocs voisins
  assert.ok(dessine <= total && dessine > 0.9 * total, `${dessine} ha dessinés pour ${total}`);
});
