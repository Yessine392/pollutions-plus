import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { calerHeures, grilleZone, noteOutremer, periodeStation, stationsIci, territoireEn, zoneAirDe, ZONES_AIR } from "../src/lib/outremer.ts";

const lire = (f: string) => JSON.parse(readFileSync(new URL(`../public/data/${f}`, import.meta.url), "utf8"));
const DROM = ["971", "972", "973", "974", "976"];

test("chaque territoire tient dans l'emprise de sa zone d'air, avec une maille de marge", () => {
  for (const t of lire("geo/outremer.json").filter((x: { code: string }) => x.code !== "fx")) {
    const [o, s, e, n] = ZONES_AIR[zoneAirDe(t.code)!];
    assert.ok(t.bbox[0] - o >= 0.3 && t.bbox[1] - s >= 0.3 && e - t.bbox[2] >= 0.3 && n - t.bbox[3] >= 0.3, t.nom);
  }
  assert.equal(zoneAirDe("fx"), null);
  assert.equal(zoneAirDe("691"), null);
  const g = grilleZone("reunion");
  assert.deepEqual([g.lats[0], g.lats.at(-1), g.lons[0], g.lons.at(-1)], [-22.4, -20, 54.4, 56.8]);
});

test("les emprises du satellite sont celles de la carte", () => {
  const py = readFileSync(new URL("../scripts/build_no2.py", import.meta.url), "utf8");
  for (const [z, b] of Object.entries(ZONES_AIR)) {
    const m = py.match(new RegExp(`"${z}": \\(\\(([^)]+)\\)`));
    assert.deepEqual(m?.[1].split(",").map(Number), b, z);
  }
});

test("la carte sait sur quelle île elle est", () => {
  const l = lire("geo/outremer.json");
  const ou = (lon: number, lat: number) => territoireEn(lon, lat, l)?.code ?? null;
  assert.equal(ou(-61.02, 14.65), "972"); // la marge de la Guadeloupe recouvre le centre de la Martinique
  assert.equal(ou(-61.5, 16.2), "971");
  assert.equal(ou(-60.4, 14.4), "972");
  assert.equal(ou(2.3, 48.8), "fx");
  assert.equal(ou(-30, 30), null);
});

test("une grille locale se cale sur les heures de la frise", () => {
  const g = { source: "", generatedAt: "", times: ["b", "c", "d"], lats: [0, 1], lons: [0, 1], values: { ozone: [[1], [2], [3]] } };
  assert.deepEqual(calerHeures(g, ["a", "b", "c"])?.values.ozone, [[1], [1], [2]]);
  assert.deepEqual(calerHeures(g, ["c", "d", "e"])?.values.ozone, [[2], [3], [3]]);
  assert.equal(calerHeures(g, ["x", "y"]), null);
});

test("une couche vide outre-mer le dit", () => {
  const v = { mode: "territoire", terrKey: "nitrates", airKey: "ozone", pollen: false, sat: false, satMax: null, airLocal: false, atmo: false, nh3: false, azote: false, feux: false, rubans: false, stations: true, retard: null };
  assert.match(noteOutremer("974", v)!, /métropole/);
  assert.equal(noteOutremer("fx", v), null);
  assert.equal(noteOutremer("974", { ...v, terrKey: "radon" }), null);
  assert.equal(noteOutremer("971", { ...v, terrKey: "chlordecone" }), null);
  assert.ok(noteOutremer("974", { ...v, terrKey: "chlordecone" }));
  assert.match(noteOutremer("974", { ...v, mode: "air", azote: true })!, /métropole/);
  assert.match(noteOutremer("971", { ...v, terrKey: "medicaments" })!, /Aucun point/);
  assert.equal(noteOutremer("972", { ...v, terrKey: "medicaments" }), null);
});

test("une mesure jamais faite sur le territoire est signalée", () => {
  const d = { columns: ["code", "nom", "lon", "lat", "no3_n"], rows: [["a", "A", 55.5, -21, 3], ["b", "B", -61, 14.6, 0]] };
  assert.equal(stationsIci(d, "974", "no3"), true);
  assert.equal(stationsIci(d, "972", "no3"), false);
  assert.equal(stationsIci(d, "fx", "no3"), true);
});

test("une publication en retard donne sa vraie période", () => {
  const d = { periodes: { "972": ["2022-12-19", "2024-12-18"] as [string, string], "02": ["2022-12-10", "2024-12-09"] as [string, string] } };
  assert.equal(periodeStation(d, "08205101", -61, 14.6), "derniers mois publiés (décembre 2022 à décembre 2024)");
  assert.equal(periodeStation(d, "03205101", 2, 48), null);
  assert.equal(periodeStation({}, "08205101", -61, 14.6), null);
  assert.ok(periodeStation(d, "02070900", 6, 48.7));
  assert.equal(periodeStation(d, "02070900", 55.5, -21), null);
});

test("les bilans des cinq départements comptent leur eau du robinet, et la grille de tuiles garde la forme du pays", () => {
  const { dep } = lire("territoires.json");
  for (const d of DROM) assert.ok(dep[d].eau.no3[0] > 0, `${d} : aucune commune comptée`);
  const cases = Object.values(dep).map((d) => (d as { grid: number[] }).grid.join());
  assert.equal(new Set(cases).size, cases.length);
  const g = (c: string) => dep[c].grid as [number, number];
  assert.ok(g("29")[0] < g("75")[0] && g("75")[0] < g("67")[0] && g("59")[1] < g("75")[1] && g("75")[1] < g("13")[1] && g("13")[1] - g("59")[1] >= 9);
  for (const d of DROM) assert.ok(g(d)[0] <= 1);
});

test("les tendances nomment les cinq départements et leurs régions", () => {
  const f = lire("tendances/france.json");
  for (const z of ["d971", "d972", "d973", "d974", "d976", "r01", "r02", "r03", "r04", "r06"]) {
    assert.ok(f.noms[z], z);
    assert.ok(f.indicateurs.robinet_no3.zones[z], z);
  }
});
