// Tests du calcul de tendance (Theil-Sen + Mann-Kendall) : npm test
import assert from "node:assert/strict";
import { test } from "node:test";
import { phrase, tendance, variationTotale } from "../src/lib/tendance.ts";

const ans = Array.from({ length: 12 }, (_, i) => 2010 + i);

test("baisse régulière détectée, pente exacte", () => {
  const t = tendance(ans, ans.map((y) => 40 - (y - 2010)));
  assert.equal(t.sens, "baisse");
  assert.equal(t.pente, -1);
  assert.ok(t.p < 0.001);
  assert.equal(t.a, 40);
  assert.equal(t.b, 29);
  // moyenne 2010-2012 = 39, moyenne 2019-2021 = 30
  assert.ok(Math.abs(variationTotale(t)! - (-900 / 39)) < 1e-9);
  assert.match(phrase(t), /^En baisse de .* entre 2010 et 2021$/);
});

test("une valeur extrême ne fait pas une tendance", () => {
  const v = ans.map(() => 20);
  v[11] = 200;
  assert.equal(tendance(ans, v).sens, "stable");
});

test("série trop courte, années manquantes et année incomplète ignorées", () => {
  const v: (number | null)[] = [10, null, null, 12, null, 13, null, null, null, null, null, 99];
  const t = tendance(ans, v, 2021);
  assert.equal(t.sens, "court");
  assert.equal(t.n, 3);
});

test("hausse lente sous 1 %/an annoncée comme stable", () => {
  const t = tendance(ans, ans.map((y) => 100 + 0.5 * (y - 2010)));
  assert.equal(t.sens, "stable");
  assert.ok(t.p < 0.05);
});

test("hausse nette", () => {
  const t = tendance(ans, [1, 1.2, 1.1, 1.5, 1.6, 1.4, 1.9, 2, 2.2, 2.1, 2.6, 2.8]);
  assert.equal(t.sens, "hausse");
  assert.ok(t.penteRel! > 5);
});

test("baisse qui ralentit : la variation totale suit les mesures, pas la droite", () => {
  // NOx industriels déclarés, 2003-2025 : la droite annonçait -95 %, les mesures -75 %
  const nox = [199097, 301748, 308863, 271283, 257804, 223820, 204427, 203378, 177278, 175354, 219673, 135415, 120652, 111796, 115533, 107727, 86424, 80503, 84357, 79909, 68680, 66699, 63961];
  const t = tendance(nox.map((_, i) => 2003 + i), nox);
  assert.equal(Math.round(variationTotale(t)!), -75);
  assert.equal(variationTotale(tendance([2021, 2022, 2023, 2024, 2025], [9, 8, 7, 6, 5])), null);
});
