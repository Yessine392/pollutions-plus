import assert from "node:assert/strict";
import { test } from "node:test";
import { hexagone, paver } from "../src/lib/vagueLayer.ts";

test("le pavage couvre l'écran et la vague avance du sud-ouest au nord-est", () => {
  const [w, h, r] = [1280, 800, 20];
  const l = paver(w, h, r, [-200, -250], [450, 300]);
  // chaque point de l'écran est à moins d'un rayon du centre d'une case
  for (const [x, y] of [[-w / 2, -h / 2], [w / 2, h / 2], [w / 2, -h / 2], [-w / 2, h / 2], [3, 7], [123, -211]])
    assert.ok(Math.min(...l.map((c) => Math.hypot(c[0] - x, c[1] - y))) <= r + 1e-6);
  const retard = (x: number, y: number) => l.reduce((a, c) => (Math.hypot(c[0] - x, c[1] - y) < Math.hypot(a[0] - x, a[1] - y) ? c : a))[2];
  assert.ok(retard(-200, -250) < 0.05 && retard(450, 300) > 0.95);
  assert.ok(retard(-100, -100) < retard(100, 50) && retard(100, 50) < retard(300, 200));
  // du nord au sud : une case levée passe devant celles de derrière
  assert.ok(l.every((c, i) => !i || c[1] <= l[i - 1][1]));
  assert.ok(l.every((c) => c[2] >= 0 && c[2] <= 1));
});

test("l'hexagone a trente sommets de cinq nombres", () => assert.equal(hexagone().length, 150));
