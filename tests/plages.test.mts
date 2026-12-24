import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { test } from "node:test";
import { indexer } from "../src/lib/colonnes.ts";
import { OBJETS, PLAGES_CLASSES, bilanPlages, contourObjet, encresPlages, eventail, plageClass, plages, type PlagesData, type RenduPlages } from "../src/lib/plages.ts";
import { legend, paliersAPlat } from "../src/lib/territoire.ts";

const lire = (f: string) => JSON.parse(readFileSync(new URL(`../public/data/${f}`, import.meta.url), "utf8"));
const d = lire("plages.json") as PlagesData;
const rendu = lire("rendus/plages.json") as RenduPlages;

test("plages : la médiane, les extrêmes et les parts suivent les relevés publiés", () => {
  for (const p of plages(d)) {
    const v = p.releves.map((r) => r[1]).sort((a, b) => a - b);
    const m = v.length >> 1;
    assert.ok(Math.abs((v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2) - p.mediane) < 0.06, p.nom);
    assert.deepEqual([v[0], v.at(-1)], [p.min, p.max], p.nom);
    assert.ok(Math.abs(p.parts.reduce((a, b) => a + b, 0) - 1) < 0.002, p.nom);
    assert.ok(p.insee && p.commune, p.nom);
    assert.ok(p.releves.every(([j]) => +j.slice(0, 4) >= Math.max(2023, d.annees[0]) && +j.slice(0, 4) <= d.annees[1]), p.nom);
  }
  assert.equal(bilanPlages(d).plages, d.rows.length);
});

test("plages : un objet flottant vaut toujours une valeur seuil", () => {
  assert.equal(rendu.part, d.seuil);
  assert.deepEqual(rendu.annees, d.annees);
  const l = new Map(plages(d).map((p) => [p.code, p]));
  assert.equal(rendu.plages.length, l.size);
  rendu.plages.forEach(([code, nom, , mediane], k) => {
    const p = l.get(code)!;
    assert.deepEqual([nom, mediane], [p.nom, p.mediane]);
    const siens = rendu.rows.filter((r) => r[0] === k);
    assert.ok(Math.abs(siens.length - Math.max(1, mediane / d.seuil)) <= 0.5, nom);
    // la composition est respectée à un objet près
    rendu.familles.forEach((f, i) => assert.ok(Math.abs(siens.filter((r) => r[1] === i).length - p.parts[d.categories.indexOf(f)] * siens.length) < 1, `${nom} ${f}`));
  });
});

test("plages : au centre de chaque objet, le survol trouve sa plage", () => {
  const col = indexer(rendu.rows.map((r) => contourObjet(r[3], r[4], rendu.objet_km)));
  for (const r of rendu.rows) assert.equal(rendu.rows[col.trouver(r[3], r[4])]?.[0], r[0]);
});

test("plages : de près, les objets tiennent en éventail vers le large sans se recouvrir, une famille par quartier", () => {
  for (const [n, large] of [[1, 0], [7, 90], [145, 200]] as const) {
    const familles = Array.from({ length: n }, (_, i) => i % 3);
    const l = eventail(familles, familles.map((_, i) => i), large);
    const a = (large * Math.PI) / 180;
    for (const [x, y] of l) assert.ok(x * Math.cos(a) + y * Math.sin(a) > 0.9);
    for (let i = 0; i < n; i++) for (let j = 0; j < i; j++) assert.ok(Math.hypot(l[i][0] - l[j][0], l[i][1] - l[j][1]) > 1);
    const angle = ([x, y]: [number, number]) => Math.atan2(-x * Math.sin(a) + y * Math.cos(a), x * Math.cos(a) + y * Math.sin(a));
    const suite = l.map((p, i) => ({ f: familles[i], a: angle(p) })).sort((p, q) => p.a - q.a);
    assert.equal(suite.filter((p, i) => i && p.f !== suite[i - 1].f).length, Math.min(3, n) - 1);
  }
});

test("plages : les objets, leurs familles et leurs planches se correspondent", () => {
  const py = readFileSync(new URL("../scripts/rendus/laisse.py", import.meta.url), "utf8");
  assert.deepEqual(JSON.parse(py.match(/^FAMILLES = (\[.*\])$/m)![1]), rendu.familles);
  assert.deepEqual([...rendu.familles].sort(), Object.keys(OBJETS).sort());
  assert.equal(Math.max(...rendu.rows.map((r) => r[2])), Number(py.match(/^POSES = (\d+)$/m)![1]) - 1);
  for (const f of ["objets-plages.webp", "objets-plages-sombre.webp"]) assert.ok(existsSync(new URL(`../public/data/rendus/${f}`, import.meta.url)), f);
  for (const j of ["plages", "plages-sombre"]) assert.deepEqual(readdirSync(new URL(`../public/data/rendus/${j}`, import.meta.url)).sort(), readdirSync(new URL("../public/data/rendus/littoral", import.meta.url)).sort());
});

test("plages : la première classe est la valeur seuil, la légende garde ses couleurs", () => {
  assert.equal(PLAGES_CLASSES[0].max, d.seuil);
  assert.deepEqual([20, 20.5, 5000].map(plageClass), [0, 1, 5]);
  encresPlages(true);
  assert.deepEqual(legend("plages", null).map((l) => l.color), PLAGES_CLASSES.map((c) => c.color).reverse());
  assert.equal(paliersAPlat("plages", {})?.length, 5);
});
