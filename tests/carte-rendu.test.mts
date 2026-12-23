import { test } from "node:test";
import assert from "node:assert/strict";
import { choisirCotes } from "../src/lib/placerAnnots.ts";
import { positionMasque } from "../src/lib/fieldLayer.ts";
import { mercX, mercY } from "../src/lib/flowLayer.ts";

const cadre = { x0: 0, y0: 0, x1: 1000, y1: 800 };

test("libellés : au-dessus à droite par défaut, de l'autre côté s'il y a un obstacle", () => {
  const l = { x: 500, y: 400, w: 150, h: 70 };
  assert.deepEqual(choisirCotes([l], cadre, []), ["d"]);
  assert.deepEqual(choisirCotes([l], cadre, [{ x0: 520, y0: 300, x1: 900, y1: 500 }]), ["g"]);
});

test("libellés : jamais hors du cadre, jamais l'un sur l'autre", () => {
  assert.deepEqual(choisirCotes([{ x: 980, y: 20, w: 150, h: 70 }], cadre, []), ["gb"]);
  const [a, b] = choisirCotes([{ x: 500, y: 400, w: 150, h: 70 }, { x: 560, y: 380, w: 150, h: 70 }], cadre, []);
  assert.ok(a && b);
  assert.notEqual(a, b);
});

test("libellés : plus aucune place, seul le point reste", () => {
  assert.deepEqual(choisirCotes([{ x: 500, y: 400, w: 150, h: 70 }], cadre, [{ x0: 0, y0: 0, x1: 1000, y1: 800 }]), [null]);
});

test("silhouette : chaque pixel de l'écran retombe sur son point de la silhouette", () => {
  // carte à plat centrée sur la France : découpe = (mercator − centre) × échelle, y inversé, w quelconque
  const [cx, cy, k, w] = [mercX(2.4), mercY(46.6), 30, 7];
  const m = [k * w, 0, 0, 0, 0, -k * w, 0, 0, 0, 0, 1, 0, -cx * k * w, cy * k * w, 0, w];
  const rect: [number, number, number, number] = [mercX(-5.6), mercY(51.5), mercX(10), mercY(41)];
  const [sx, sy, dx, dy] = positionMasque(m, rect);
  for (const [lon, lat] of [[-5.6, 51.5], [10, 41], [2.35, 48.85]]) {
    const u = ((mercX(lon) - cx) * k + 1) / 2;
    const v = (-(mercY(lat) - cy) * k + 1) / 2;
    assert.ok(Math.abs(u * sx + dx - (mercX(lon) - rect[0]) / (rect[2] - rect[0])) < 1e-9);
    assert.ok(Math.abs(v * sy + dy - (mercY(lat) - rect[1]) / (rect[3] - rect[1])) < 1e-9);
  }
});
