// Volumes vus de près : grilles, tailles et contours. npm test
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { test } from "node:test";
import { champNappes, reunir } from "../scripts/build_carte.mjs";
import { communeDans, lireTuile } from "../src/lib/communesTuiles.ts";
import { enMercator, kmParUnite, repereEn } from "../src/lib/repere.ts";
import { affiner } from "../src/lib/strateLayer.ts";
import { TRAMES, blocs, caseEn, casesDans, centreCase, empiler, grouper, niveau, pxParKm } from "../src/lib/volumes.ts";

const lire = (f: string) => JSON.parse(readFileSync(new URL(`../public/data/${f}`, import.meta.url), "utf8"));

test("repère : le Lambert 93 des rendus, aller et retour", () => {
  const r = repereEn(2.35, 48.85);
  const m = enMercator(2.3522, 48.8566);
  const [x, y] = r.vers(...m);
  assert.ok(Math.abs(x - 652.469) < 0.002 && Math.abs(y - 6862.035) < 0.002, `${x} ${y}`);
  r.depuis(x, y).forEach((v, i) => assert.ok(Math.abs(v - m[i]) < 1e-9));
  assert.notEqual(repereEn(-61.5, 16.2).id, r.id);
});

test("colonnes : de près, elles tombent à la place exacte de celles de l'image", () => {
  const r = repereEn(2, 47);
  const { rows } = lire("rendus/pesticides.json") as { rows: [number | null, [number, number], number[]][] };
  for (const [v, , contour] of rows.filter((_, i) => i % 50 === 0)) {
    // pied de la colonne : le point le plus au sud de sa silhouette, à un rayon du centre
    let bas = 0;
    for (let k = 2; k < contour.length; k += 2) if (contour[k + 1] < contour[bas + 1]) bas = k;
    const [x, y] = r.vers(...enMercator(contour[bas], contour[bas + 1]));
    const c = [x, y + 7.2 / Math.sqrt(3)];
    const [i, j] = caseEn(TRAMES.pesticides, 0, c[0], c[1]);
    const [cx, cy] = centreCase(TRAMES.pesticides, 0, i, j);
    assert.ok(Math.hypot(cx - c[0], cy - c[1]) < 0.4, `écart ${Math.hypot(cx - c[0], cy - c[1])} pour ${v}`);
  }
});

test("grilles : une case garde sa taille à l'écran, à tous les zooms", () => {
  const km = kmParUnite(46.5);
  for (const t of Object.values(TRAMES))
    for (let z = 8.4; z <= 12; z += 0.2) {
      const px = (t.largeur / 2 ** niveau(t, pxParKm(z, km))) * pxParKm(z, km);
      assert.ok(px >= t.mini * 0.7 && px < 2 * t.mini + 1, `zoom ${z.toFixed(1)} : ${px}`);
    }
});

test("grilles : chaque case se retrouve par son centre, et l'écran est rempli du nord au sud", () => {
  for (const t of Object.values(TRAMES))
    for (const n of [0, 2, 4]) {
      const l = casesDans(t, n, [600, 6700, 640, 6730]);
      const aire = ((t.largeur / 2 ** n) ** 2 * (t.forme === "hexa" ? Math.sqrt(3) / 2 : 1) * l.length) / 1200;
      assert.ok(aire > 0.6 && aire < 1.4, `couverture ${aire}`);
      assert.ok(l.every((c, k) => !k || c.y <= l[k - 1].y + 1e-6));
      for (const c of l.slice(0, 40)) assert.deepEqual(caseEn(t, n, c.x, c.y), [c.i, c.j]);
    }
});

test("blocs : l'arrondi garde le compte en moyenne", () => {
  let s = 0;
  for (let i = 0; i < 100; i++) for (let j = 0; j < 100; j++) s += blocs(0.5, i, j);
  assert.ok(Math.abs(s / 1e4 - 1.25) < 0.03, `${s / 1e4}`);
});

test("billes : une par accident, aucune ne s'enfonce dans une autre", () => {
  const g = Array.from({ length: 60 }, (_, i) => (i * 7) % 5);
  const t = empiler(g);
  assert.deepEqual(t.map((b) => b.k).sort((a, b) => a - b), g.map((_, i) => i));
  for (const a of t) for (const b of t) if (a !== b) assert.ok(Math.hypot(a.dx - b.dx, a.dy - b.dy, a.z - b.z) > a.r + b.r - 1e-6);
});

test("billes : les tas se séparent en approchant, sans perdre d'accident", () => {
  const l = [0, 0.4, 5, 5.3, 20].map((x) => ({ x, y: 0 }));
  assert.equal(grouper(l, 1).length, 3);
  assert.equal(grouper(l, 0.1).length, 5);
  assert.equal(grouper(l, 30).flatMap((g) => g.membres).length, 5);
});

test("communes : la tuile répond pour la commune sous le point", () => {
  for (const [lon, lat, id] of [[1.44, 43.6, 31555], [-1.55, 47.22, 44109], [8.74, 41.93, 200004], [-61.73, 16, 97105], [-4, 45, 0]]) {
    const [x, y] = enMercator(lon, lat).map((v) => v * 256);
    let b: Uint8Array;
    try {
      b = gunzipSync(readFileSync(new URL(`../public/data/geo/communes/8/${Math.floor(x)}/${Math.floor(y)}.pbf`, import.meta.url)));
    } catch {
      assert.equal(id, 0);
      continue;
    }
    assert.equal(communeDans(lireTuile(b), x % 1, y % 1), id);
  }
});

test("communes : une tuile coupée en route est refusée, sans boucle sans fin", () => {
  const b = gunzipSync(readFileSync(new URL("../public/data/geo/communes/8/129/88.pbf", import.meta.url)));
  assert.throws(() => lireTuile(b.subarray(0, b.length >> 1)), /incomplète/);
});

test("plateaux : les limites communes disparaissent, les trous restent", () => {
  const carre = (x: number, y: number) => [[[x, y], [x + 1, y], [x + 1, y + 1], [x, y + 1], [x, y]]];
  assert.equal(reunir([carre(0, 0), carre(1, 0)]).length, 1);
  const couronne = [0, 1, 2].flatMap((x) => [0, 1, 2].filter((y) => x !== 1 || y !== 1).map((y) => carre(x, y)));
  const [p] = reunir(couronne);
  assert.equal(p.length, 2);
});

test("nappes : le champ vu de près suit les points de mesure", () => {
  const d = { columns: ["lon", "lat", "k_moy"], rows: Array.from({ length: 40 }, (_, i) => [2 + (i % 8) * 0.05, 47 + Math.floor(i / 8) * 0.05, 12]) };
  const c = champNappes(d, "k", 4, 60);
  const v = new Uint16Array(Uint8Array.from(Buffer.from(c.v, "base64")).buffer);
  assert.ok(Math.abs(c.max - 3) < 1e-3);
  assert.ok(v.some((x) => x === 65535) && v.some((x) => x === 0));
});

test("affiner : passe par les valeurs d'origine", () => {
  const v = Float32Array.from({ length: 20 }, (_, i) => (i * 7) % 5);
  const f = affiner(v, 5, 4, 3);
  assert.deepEqual([f.nx, f.ny], [13, 10]);
  for (let j = 0; j < 4; j++) for (let i = 0; i < 5; i++) assert.ok(Math.abs(f.v[j * 3 * f.nx + i * 3] - v[j * 5 + i]) < 1e-5);
});
