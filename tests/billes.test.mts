// Billes des accidents et panaches de la vue Industrie : npm test
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import test from "node:test";
import { billesGeoJSON } from "../src/lib/papier.ts";
import { longueurPanache, ventEn } from "../src/lib/plumeLayer.ts";
import { accidentsGeoJSON } from "../src/lib/seveso.ts";

const lire = (f: string) => JSON.parse(readFileSync(new URL(`../public/data/${f}`, import.meta.url), "utf8"));

test("chaque bille retrouve la fiche de son accident", () => {
  const b = lire("rendus/billes.json");
  const g = billesGeoJSON(b, accidentsGeoJSON(lire("accidents.json")));
  // la collecte mensuelle peut retirer quelques accidents entre deux rendus trimestriels
  assert.ok(g.features.length > b.rows.length * 0.97, `${g.features.length} sur ${b.rows.length}`);
  assert.ok(g.features.every((f) => f.properties?.titre && f.properties.rayon > 0));
  assert.equal(new Set(b.rows.map((r: number[]) => r[0])).size, b.rows.length);
});

test("les billes existent en clair et en foncé", () => {
  for (const d of ["billes", "billes-sombre"]) assert.ok(existsSync(new URL(`../public/data/rendus/${d}/5/16/11.webp`, import.meta.url)), d);
});

test("le panache suit le vent, interpolé entre les mailles", () => {
  const w = { lats: [40, 50], lons: [0, 10], u: [[0, 10, 0, 10]], v: [[2, 2, 4, 4]] } as Parameters<typeof ventEn>[0];
  assert.deepEqual(ventEn(w, 0, 5, 45), [5, 3]);
  assert.equal(ventEn(w, 3, 5, 45), null);
});

test("un gros émetteur, un vent fort ou une carte rapprochée allongent le panache", () => {
  const ref = longueurPanache(0.5, 5, 6);
  assert.ok(longueurPanache(1, 5, 6) > ref && longueurPanache(0.5, 9, 6) > ref && longueurPanache(0.5, 5, 8) > ref);
});
