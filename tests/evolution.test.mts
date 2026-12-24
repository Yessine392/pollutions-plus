// Vingt ans de nitrates : règle de suivi, treillis, viseur et lien de fiche.
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { mercX, mercY } from "../src/lib/flowLayer.ts";
import { bilanEvolution, cssEcart, ecart, type EvolutionData, fmtEcart, inclinaison, ligneEvolution, type LigneEvolution, MIN_POINTS, treillis, viser, ZOOM_POINTS } from "../src/lib/evolution.ts";
import { releveDepuisParam, trouver } from "../src/lib/releves.ts";
import { build, suivi } from "../scripts/build_evolution.mjs";

const lire = (f: string) => JSON.parse(readFileSync(new URL(`../public/data/tendances/${f}`, import.meta.url), "utf-8"));
const deps = readdirSync(new URL("../public/data/tendances/dep", import.meta.url)).map((f) => lire(`dep/${f}`));
const d = build(deps, lire("france.json").annee_partielle) as EvolutionData;

test("un point ne compte que s'il est suivi du début à la fin", () => {
  const plein = Array.from({ length: 20 }, (_, i) => [i < 10 ? 30 : 20, 40, 12]);
  assert.deepEqual([suivi(plein, 6)?.av, suivi(plein, 6)?.ap], [30, 20]);
  const sans = (...trous: number[]) => plein.map((x, i) => (trous.includes(i) ? null : x));
  assert.ok(suivi(sans(1), 6));
  assert.equal(suivi(sans(1, 2), 6), null, "deux années manquantes au début");
  assert.equal(suivi(sans(18, 19), 6), null, "deux années manquantes à la fin");
  assert.equal(suivi(sans(7, 8, 9, 10, 11), 6), null, "moins de 80 % des années");
  assert.equal(suivi(plein.map(([m, x]) => [m, x, 3]), 6), null, "trop peu d'analyses par an");
});

test("les données du site : métropole seule, périodes de cinq ans, bilan complet", () => {
  assert.equal(d.avant[1] - d.avant[0], 4);
  assert.equal(d.apres[1], d.annees.at(-1));
  for (const l of [d.rivieres, d.nappes]) {
    assert.ok(l.length > 1000);
    assert.equal(new Set(l.map((r) => r[0])).size, l.length);
    for (const r of l) assert.ok(r[7].length === d.annees.length && !r[2].startsWith("97"), r[0]);
    const b = bilanEvolution(l);
    assert.ok(b.n === l.length && b.baisse > 0 && b.hausse > 0 && b.baisse + b.hausse <= b.n);
  }
});

const p = (id: string, lon: number, lat: number, av: number, ap: number): LigneEvolution => [id, id, "45", lon, lat, av, ap, []];
test("un sequin fait la moyenne des points voisins, et reste nu quand il y en a trop peu", () => {
  const points = [p("a", 2, 47, 20, 10), p("b", 2.05, 47, 20, 14), p("seul", 5, 45, 10, 40)];
  const s = treillis(points, () => true);
  const pres = (lon: number, lat: number) => s.reduce((m, q) => (Math.hypot(q.x - mercX(lon), q.y - mercY(lat)) < Math.hypot(m.x - mercX(lon), m.y - mercY(lat)) ? q : m));
  const c = pres(2.02, 47);
  assert.equal(c.n, 2);
  assert.ok(c.v > -10 && c.v < -6);
  assert.ok(pres(5, 45).n < MIN_POINTS && pres(5, 45).v === 0);
  // de loin, le sequin et son point le plus proche ; de près, le point lui-même
  const loin = viser(points, s, c.x, c.y, 6)!;
  assert.ok(loin.sequin && loin.ligne <= 1);
  assert.deepEqual(viser(points, s, mercX(5), mercY(45), ZOOM_POINTS + 1), { sequin: null, ligne: 2 });
  assert.deepEqual(viser(points, null, mercX(5), mercY(45), 6), { sequin: null, ligne: 2 });
  assert.equal(viser(points, s, mercX(5), mercY(45), 6), null, "tissu nu");
});

test("le sens et la teinte suivent l'écart", () => {
  assert.equal(inclinaison(0), 0);
  assert.ok(inclinaison(-12) < inclinaison(-2) && inclinaison(-2) < 0 && inclinaison(5) > 0);
  assert.equal(inclinaison(10), inclinaison(40));
  assert.notEqual(cssEcart(-10, false), cssEcart(10, false));
  assert.deepEqual([fmtEcart(-12.44), fmtEcart(3), fmtEcart(-0.04)], ["−12,4", "+3", "0"]);
});

test("la fiche d'un point se retrouve par son adresse, en rivière comme en nappe", () => {
  for (const r of [d.rivieres[5], d.nappes[5]]) {
    const t = trouver(releveDepuisParam(`evolution:${r[0]}`)!, { terr: { "carte/evolution": d }, eaux: null })!;
    assert.deepEqual([t.nom, t.lon, t.lat], [r[1], r[3], r[4]]);
    assert.equal(ecart(ligneEvolution(d, t.ligne).r), ecart(r));
  }
});
