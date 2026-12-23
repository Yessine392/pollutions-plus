import assert from "node:assert/strict";
import { test } from "node:test";
import { themeDuFond } from "../src/lib/fonds.ts";
import { moitie } from "../src/lib/moitie.ts";
import { champDepuisGrille, lisser } from "../src/lib/strateLayer.ts";

test("moitié des rejets : le plus petit nombre de sites, zéros ignorés", () => {
  assert.deepEqual(moitie([0, 10, 60, 30]), { n: 3, parts: [0.6], part: 0.6 });
  assert.equal(moitie([1, 1, 1, 1]).parts.length, 2);
  assert.deepEqual(moitie([]), { n: 0, parts: [], part: 0 });
});

test("thème : les fonds nocturnes appellent le foncé, le papier le clair, le satellite aucun", () => {
  assert.equal(themeDuFond("papier"), "papier");
  assert.equal(themeDuFond("satellite"), null);
  assert.equal(themeDuFond("nuit"), "sombre");
});

test("strates : un champ constant reste constant, quel que soit le sens des latitudes", () => {
  const val = new Array(5 * 4).fill(20);
  for (const lats of [[42, 45, 48, 51], [51, 48, 45, 42]]) {
    const c = champDepuisGrille(val, [-5, -2, 1, 4, 7], lats, 32);
    assert.ok(Object.values(c).some((x) => x instanceof Float32Array && x.every((v) => Math.abs(v - 20) < 1e-3)));
  }
});

test("lissage : les trous du satellite ne tirent pas les valeurs vers zéro", () => {
  const val = new Array(81).fill(50);
  val[40] = -1;
  assert.ok(lisser(val, 9, 9, 1).every((v) => Math.abs(v - 50) < 1e-3));
});
