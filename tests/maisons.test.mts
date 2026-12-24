// Niveau de vie et pollution : regroupement des maisons, chiffres affichés, mise en scène du récit. npm test
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { type Commune, faces, MAISON, numero, rassembler, tailleMaison } from "../src/lib/maison.ts";
import { lectureCommune } from "../src/lib/releves.ts";
import { communeValues, ligneNiveau, niveauBornes, niveauClasse, partsNiveau, type NiveauData } from "../src/lib/territoire.ts";
import { type VillageData, placer, trame } from "../src/lib/village.ts";

const lire = (f: string) => JSON.parse(readFileSync(new URL(`../public/data/${f}`, import.meta.url), "utf8"));
const d = lire("niveau_vie.json") as NiveauData;
const v = lire("rendus/niveau-vie.json") as VillageData;

const c = (i: number, x: number, pop: number, toit: number, air = false, usine = false): Commune => ({ i, x, y: 0, pop, toit, air, usine });
test("maisons : la plus peuplée garde sa place, l'aspect est celui du plus grand nombre d'habitants", () => {
  const g = rassembler([c(0, 0, 100, 4), c(1, 0.5, 80, 0, true, true), c(2, 0.6, 70, 0, true), c(3, 5, 10, 2)], 1);
  assert.equal(g.length, 2);
  const [a, b] = g[0].i === 0 ? g : [g[1], g[0]];
  assert.deepEqual([a.i, a.x, a.pop, a.communes, a.toit, a.air, a.usine, a.parUsine], [0, 0, 250, 3, 0, true, false, 80]);
  assert.deepEqual([b.i, b.communes, b.toit], [3, 1, 2]);
});

test("maisons : aucun habitant perdu, et chaque commune finit par avoir la sienne", () => {
  const l = d.rows.map((r, i) => ligneNiveau(d, r)).map((m, i) => ({ i, x: m.lon / 360, y: m.lat / 360, pop: m.pop, toit: niveauClasse(d, m.niveau), air: false, usine: false })).sort((a, b) => b.pop - a.pop);
  const total = l.reduce((s, x) => s + x.pop, 0);
  for (const distance of [1e-3, 1e-4]) {
    const g = rassembler(l, distance);
    assert.equal(g.reduce((s, x) => s + x.pop, 0), total);
    for (let k = 1; k < g.length; k++) assert.ok(g[k].y >= g[k - 1].y);
  }
  assert.ok(rassembler(l, 1e-8).length > 0.999 * l.length);
});

test("maisons : vingt images distinctes, des faces fermées, des tailles bornées", () => {
  const n = new Set<number>();
  for (let toit = 0; toit < 5; toit++) for (const air of [false, true]) for (const usine of [false, true]) n.add(numero({ toit, air, usine }));
  assert.deepEqual([...n].sort((a, b) => a - b), Array.from({ length: 20 }, (_, i) => i));
  for (const f of faces({ toit: 0, air: true, usine: true }, MAISON.clair)) assert.ok(f.p.length >= 3 && f.p.flat().every(Number.isFinite));
  assert.ok(tailleMaison(50) >= 5 && tailleMaison(3e6) <= 14 && tailleMaison(1e5) > tailleMaison(1e3));
});

test("niveau de vie : cinq groupes égaux, et l'écart annoncé près des sites Seveso", () => {
  const p = partsNiveau(d);
  const total = p.reduce((s, g) => s + g.pop, 0);
  for (const g of p) assert.ok(Math.abs(g.pop / total - 0.2) < 0.01);
  // les textes disent que l'écart se lit en ville et s'inverse à la campagne, et que l'air touche les deux bouts
  const [ville, campagne] = [partsNiveau(d, (l) => !!l.ville), partsNiveau(d, (l) => !l.ville)];
  assert.ok(p[0].usine > p[4].usine + 0.1);
  for (let k = 1; k < 5; k++) assert.ok(ville[k].usine < ville[k - 1].usine);
  assert.ok(campagne[0].usine < campagne[4].usine);
  assert.ok(p[2].air < p[0].air && p[2].air < p[4].air);
});

test("niveau de vie : la fiche dit les trois données, et ce qui n'est pas publié", () => {
  const lyon = lectureCommune("niveau", { niveau_vie: d }, "69123", { lon: 0, lat: 0 })!;
  assert.match(lyon.valeur, /^2\d.\d{3} €$/);
  assert.ok(lyon.lignes.some((l) => l.includes("Seveso")) && lyon.lignes.some((l) => l.includes("NO₂")));
  assert.equal(lectureCommune("niveau", { niveau_vie: d }, "99999", { lon: 0, lat: 0 })!.valeur, "–");
  assert.ok(communeValues("niveau", { niveau_vie: d })!.has("75056") && communeValues("niveau", { niveau_vie: d })!.has("75101"));
  assert.match(niveauBornes(d, 0), /^moins de/);
});

test("récit : compter les maisons redonne les parts nationales, à deux points près", () => {
  const p = partsNiveau(d);
  for (let q = 0; q < 5; q++) {
    const l = v.maisons.filter((m) => m[0] === q);
    assert.ok(Math.abs((l.length * v.maison) / p[q].pop - 1) < 0.02);
    assert.ok(Math.abs(l.filter((m) => m[2]).length / l.length - p[q].usine) < 0.02);
    assert.ok(Math.abs(l.filter((m) => m[1]).length / l.length - p[q].air) < 0.02);
  }
});

test("récit : à chaque étape, toutes les maisons ont une place dans le cadre, sans se recouvrir une fois rangées", () => {
  for (const cadre of [{ x: 500, y: 80, l: 850, h: 700 }, { x: 14, y: 96, l: 370, h: 250 }])
    for (const s of [{ genre: "carte", forme: "deformee" }, { genre: "rangs", tri: "air" }, { genre: "rangs", tri: "usine", separer: true }] as const) {
      const { places } = placer(v, s, cadre);
      assert.equal(places.filter(Boolean).length, v.maisons.length);
      assert.ok(places.every((p) => p.x >= cadre.x && p.x <= cadre.x + cadre.l && p.y >= cadre.y - 1 && p.y <= cadre.y + cadre.h + 1), JSON.stringify(s));
      if (s.genre === "rangs") assert.equal(new Set(places.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`)).size, places.length);
    }
  assert.ok(trame([264], 150, 600).pas > 14);
});
