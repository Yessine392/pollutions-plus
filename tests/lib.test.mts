// Tests des fonctions de calcul du site : npm test (node --test, sans dépendance)
import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { AIR, AIR_COLORS, WATER, airColor, bassinStats, normalizeCommune, satAt, satColor, waterColor, type SatData } from "../src/lib/pollutants.ts";
import { LATS, LONS, sampleGrid, sampleGridSmooth, type AirGrid } from "../src/lib/grid.ts";
import { hexBin, hexRadius } from "../src/lib/hex.ts";

test("couleur de l'air : bornes croissantes et extrêmes", () => {
  for (const [k, a] of Object.entries(AIR)) {
    for (let i = 1; i < a.bands.length; i++) assert.ok(a.bands[i] > a.bands[i - 1], `${k} : bornes non croissantes`);
  }
  assert.deepEqual(airColor("pm2_5", 0), AIR_COLORS[0]);
  assert.deepEqual(airColor("pm2_5", Number.NaN), AIR_COLORS[0]);
  assert.deepEqual(airColor("pm2_5", 1e9), AIR_COLORS[AIR_COLORS.length - 1]);
});

test("couleur de l'eau selon le ratio à la limite", () => {
  assert.equal(waterColor(null), "#3b5068");
  assert.equal(waterColor(0), "#3b5068");
  assert.equal(waterColor(0.3), "#38bdf8");
  assert.equal(waterColor(0.9), "#fbbf24");
  assert.equal(waterColor(1), "#fbbf24");
  assert.equal(waterColor(1.01), "#f43f5e");
  assert.equal(WATER.pfas.limit, 0.1);
  assert.equal(WATER.no3.limit, 50);
  assert.equal(WATER.pest.limit, 0.5);
});

test("arrondissements ramenés à la commune", () => {
  assert.equal(normalizeCommune("75112"), "75056");
  assert.equal(normalizeCommune("69383"), "69123");
  assert.equal(normalizeCommune("13208"), "13055");
  assert.equal(normalizeCommune("01001"), "01001");
});

test("interpolation de la grille air", () => {
  const nx = LONS.length;
  const frame = LATS.flatMap((_, j) => LONS.map((_, i) => i + j * nx));
  const g: AirGrid = { source: "", generatedAt: "", times: ["t"], lats: LATS, lons: LONS, values: { x: [frame] } };
  assert.ok(Math.abs(sampleGrid(g, "x", 0, LATS[2], LONS[3])! - (3 + 2 * nx)) < 1e-6);
  const mid = sampleGrid(g, "x", 0, LATS[0], (LONS[0] + LONS[1]) / 2)!;
  assert.ok(Math.abs(mid - 0.5) < 1e-9);
  assert.equal(sampleGrid(g, "x", 0, 0, 0), null, "hors grille");
  assert.equal(sampleGrid(g, "absent", 0, LATS[0], LONS[0]), null);
  assert.ok(sampleGridSmooth(g, "x", 0, LATS[5], LONS[5])! >= 0);
});

test("maille satellite : lecture et maille vide", () => {
  const d: SatData = { debut: "", fin: "", jours: 30, updated: "", lats: [51, 50], lons: [2, 3], values: [10, -1, 20, 30] };
  assert.equal(satAt(d, 51, 2), 10);
  assert.equal(satAt(d, 51, 3), null, "-1 = trop peu de mesures");
  assert.equal(satAt(d, 50, 3), 30);
  assert.equal(satAt(d, 40, 2), null, "hors emprise");
  assert.equal(satColor(-5).length, 3);
});

test("hexagones : comptage sans valeur inventée", () => {
  const R = hexRadius(6);
  const cells = hexBin(
    [
      { lon: 2.35, lat: 48.85, v: 10, over: false },
      { lon: 2.351, lat: 48.851, v: 30, over: true },
      { lon: 2.352, lat: 48.852, v: null },
    ],
    R,
  );
  assert.equal(cells.length, 1);
  assert.equal(cells[0].n, 2);
  assert.equal(cells[0].empty, 1);
  assert.equal(cells[0].mean, 20);
  assert.equal(cells[0].over, 1);
  assert.equal(cells[0].ring.length, 7);
});

test("bilan par bassin sur les données publiées", () => {
  const riv = JSON.parse(readFileSync(new URL("../public/data/rivieres.json", import.meta.url), "utf8"));
  const stats = bassinStats(riv, "no3");
  assert.ok(stats.length >= 6);
  for (const s of stats) {
    assert.ok(s.n > 0 && s.over <= s.n && s.found <= s.n);
    assert.ok(Number.isFinite(s.moy) && s.moy >= 0);
  }
});

test("les colonnes lues par le site existent dans les fichiers", () => {
  const need: Record<string, string[]> = {
    eau: ["code", "nom", "lon", "lat", "pfas_max", "pfas_last", "pfas_date", "pfas_n", "no3_max", "pest_max"],
    industrie: ["id", "nom", "commune", "activite", "lon", "lat", "co2", "top"],
    sols: ["code", "nom", "commune", "statut", "lon", "lat", "polluants"],
    rivieres: ["code", "nom", "lon", "lat", "no3_max", "no3_moy", "no3_n", "no3_nq", "gly_max", "ampa_max"],
    nappes: ["code", "nom", "lon", "lat", "nno3_max", "ades_max", "npfas_max"],
    stations: ["code", "nom", "lon", "lat"],
    datacenters: ["nom", "lon", "lat"],
  };
  for (const [f, cols] of Object.entries(need)) {
    const d = JSON.parse(readFileSync(new URL(`../public/data/${f}.json`, import.meta.url), "utf8"));
    for (const c of cols) assert.ok(d.columns.includes(c), `${f}.json : colonne ${c} absente`);
    assert.ok(d.rows.length > 0, `${f}.json vide`);
  }
});
