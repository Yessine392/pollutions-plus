// Algues vertes : le dessin garde les surfaces publiées, de loin (rendu) comme de près (grille).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { deplier } from "../src/lib/colonnes.ts";
import { mercX, mercY } from "../src/lib/flowLayer.ts";
import { releveDepuisParam, trouver } from "../src/lib/releves.ts";
import { repereEn } from "../src/lib/repere.ts";
import { ALGUES_FACTEUR, ALGUES_MILIEUX, encresTerritoire, legend, ligneAlgues, type AlguesData, type AlguesGrille } from "../src/lib/territoire.ts";
import { contourUlve, normeUlve, PHASES_ULVE } from "../src/lib/ulve.ts";
import { regrouperAlgues } from "../src/lib/algues.ts";

const texte = (f: string) => readFileSync(new URL(`../${f}`, import.meta.url), "utf8");
const lire = (f: string) => JSON.parse(texte(`public/data/${f}`));
const d = lire("algues.json") as AlguesData;
const g = lire("algues_grille.json") as AlguesGrille;
const py = texte("scripts/rendus/algues.py");

test("la feuille a l'aire voulue, et le rendu utilise les mêmes nombres", () => {
  for (const graine of [1, 9, 19]) {
    const n = 5000;
    let aire = 0;
    for (let k = 0; k < n; k++) aire += (contourUlve(graine, (2 * Math.PI * k) / n) ** 2 * Math.PI) / n;
    assert.ok(Math.abs(aire / Math.PI - 1) < 1e-3);
    assert.ok(normeUlve(graine) > 0.9 && normeUlve(graine) < 1.1);
  }
  const G = py.match(/^G = \((.*)\)$/m)![1].split(",").map(Number);
  assert.deepEqual(G, PHASES_ULVE);
  assert.equal(Number(py.match(/^FACTEUR = (\d+)/m)![1]), ALGUES_FACTEUR);
});

test("chaque feuille du rendu couvre cent fois la surface publiée", () => {
  const { rows } = lire("rendus/algues.json") as { rows: [string, string, string, number, number, number[]][] };
  assert.equal(rows.length, d.rows.length);
  rows.forEach(([code, nom, milieu, ha, depuis, contour], i) => {
    const s = ligneAlgues(d, i);
    assert.deepEqual([code, nom, milieu, ha, depuis], [s.code, s.nom, s.milieu, s.ha, s.depuis]);
    const sommets = Array.from({ length: contour.length / 2 }, (_, k) => k * 2);
    const c = deplier(contour);
    const p = sommets.map((k) => repereEn(c[k], c[k + 1]).vers(mercX(c[k]), mercY(c[k + 1])));
    const km2 = Math.abs(p.reduce((a, [x, y], k) => a + x * p[(k + 1) % p.length][1] - p[(k + 1) % p.length][0] * y, 0) / 2);
    // contour simplifié à 48 points et au millième de degré : quelques pour cent d'écart
    assert.ok(Math.abs(km2 / (s.ha / 100) / ALGUES_FACTEUR - 1) < 0.08, `${nom} : ${km2}`);
  });
});

test("la grille garde ses cases et sa couverture à toutes les échelles", () => {
  assert.equal(g.di.length, g.parts.length);
  const total = g.parts.reduce((a, b) => a + b, 0) / 100;
  for (const k of [0, 2, 5]) {
    const l = regrouperAlgues(g, k);
    assert.equal(l.reduce((a, b) => a + b.n, 0), g.parts.length);
    assert.ok(Math.abs(l.reduce((a, b) => a + b.n * b.part, 0) / total - 1) < 1e-6);
    assert.ok(l.every((b) => b.n <= 4 ** k && b.part <= g.inventaires));
  }
  for (const b of regrouperAlgues(g, 5)) assert.ok(b.x > 80 && b.x < 400 && b.y > 6690 && b.y < 6915, `${b.x} ${b.y}`);
});

test("la fiche s'ouvre avec le code du secteur, et la légende a les couleurs du dessin", () => {
  const v = trouver({ quoi: "algues", cle: "la-rance" }, { terr: { algues: d }, eaux: null });
  assert.equal(v?.nom, "La Rance");
  assert.deepEqual(releveDepuisParam("algues:la-rance"), { quoi: "algues", cle: "la-rance" });
  const cretes = (n: string) => py.match(new RegExp(`"${n}": teinte\\(\\("#\\w+", "(#\\w+)"\\), \\("#\\w+", "(#\\w+)"\\)`))!;
  for (const [papier, k] of [[true, 1], [false, 2]] as const) {
    encresTerritoire(papier);
    for (const m of ["plage", "vasiere"] as const) assert.equal(ALGUES_MILIEUX[m].crete, cretes(m)[k]);
    assert.deepEqual(legend("algues", null).map((l) => l.color), Object.values(ALGUES_MILIEUX).map((m) => m.color));
  }
});
