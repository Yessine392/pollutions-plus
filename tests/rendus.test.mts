// Tests des rendus continus (champ, rivières qui s'écoulent, lignes de courant) : npm test
import assert from "node:assert/strict";
import { test } from "node:test";
import { byZoom, buildFlowColors, buildFlowGeometry, mercX, mercY, type FlowPath } from "../src/lib/flowLayer.ts";
import { colorTable, scalePosition, tableTop } from "../src/lib/gev/fieldColor.ts";
import { bakeWindStreamlines, sampleWind } from "../src/lib/gev/streamlines.ts";
import { zoomFade } from "../src/lib/gev/heightFade.ts";
import { decodeTrace, rampColor, reseauPaths, rubansPaths, widthFromDischarge, type ReseauCarte } from "../src/lib/rivers.ts";
import { reseauCarte } from "../scripts/build_carte.mjs";

test("mercator : Null Island au centre, le nord en haut", () => {
  assert.equal(mercX(0), 0.5);
  assert.ok(Math.abs(mercY(0) - 0.5) < 1e-12);
  assert.ok(mercY(48) < mercY(43));
});

test("géométrie des tracés : deux sommets par point, deux triangles par segment, couleurs alignées", () => {
  const p: FlowPath = { coords: [[2, 48], [2.1, 48], [2.1, 48.1]], along: [0, 1, 2], colors: [1, 0, 0], width: 3, phase: 0.5 };
  const { vertices, indices } = buildFlowGeometry([p, { ...p, coords: [[0, 0]] }]);
  assert.equal(vertices.length, 3 * 2 * 9);
  assert.equal(indices.length, 2 * 6);
  assert.ok(Math.max(...indices) < 6);
  // normale du premier point : perpendiculaire au segment est-ouest (vers le nord ou le sud en Mercator)
  assert.ok(Math.abs(vertices[2]) < 1e-9 && Math.abs(Math.abs(vertices[3]) - 1) < 1e-9);
  // coude à 90° : onglet allongé de √2
  const nx = vertices[18 + 2];
  const ny = vertices[18 + 3];
  assert.ok(Math.abs(Math.hypot(nx, ny) - Math.SQRT2) < 1e-6); // sous la borne de 1,6
  const colors = buildFlowColors([p]);
  assert.equal(colors.length, 3 * 2 * 4);
  assert.deepEqual([...colors.slice(0, 4)].map((x) => +x.toFixed(2)), [1, 0, 0, 0.25]);
});

test("tables par zoom et fondu", () => {
  const t: [number, number][] = [[4, 2], [8, 0]];
  assert.equal(byZoom(t, 2), 2);
  assert.equal(byZoom(t, 6), 1);
  assert.equal(byZoom(t, 12), 0);
  assert.equal(zoomFade(5, 7.5, 10), 1);
  assert.equal(zoomFade(10, 7.5, 10), 0);
});

test("table de couleurs par bandes (GEV) : couleur de bande au milieu de la bande", () => {
  const limits = [0.25, 0.5, 1, 2];
  assert.equal(scalePosition(limits, 0), 0);
  assert.equal(scalePosition(limits, 0.5), 2);
  assert.equal(scalePosition(limits, 0.75), 2.5);
  assert.equal(tableTop(limits), 3);
  const bands: [number, number, number][] = [[0, 0, 0], [0, 0, 255], [255, 255, 0], [255, 0, 0], [255, 0, 255]];
  const rgba = colorTable(bands, limits, { base: 0.5, perBand: 0.1, max: 0.9 }, 300);
  // valeur 0.75 (milieu de la 3e bande) : exactement la couleur jaune
  const i = Math.round((0.75 / 3) * 300) * 4;
  assert.deepEqual([...rgba.slice(i, i + 3)], [255, 255, 0]);
  assert.ok(rgba[3] < rgba[rgba.length - 1]);
});

test("lignes de courant (GEV) : elles suivent le vent et restent dans la grille", () => {
  const nx = 10;
  const ny = 8;
  const f = { nx, ny, lon0: -2, lat0: 42, dx: 1, dy: 1, u: new Array(nx * ny).fill(5), v: new Array(nx * ny).fill(0) };
  assert.deepEqual(sampleWind(f, 0, 45), { u: 5, v: 0 });
  assert.ok(Number.isNaN(sampleWind(f, 20, 45).u));
  const lines = bakeWindStreamlines(f, { count: 50 });
  assert.ok(lines.length > 20);
  for (const l of lines) {
    for (let k = 1; k < l.coordinates.length; k++) assert.ok(l.coordinates[k][0] > l.coordinates[k - 1][0], "vers l'est");
    assert.ok(l.coordinates.every(([x, y]) => x >= -2 && x <= 7 && y >= 42 && y <= 49));
  }
});

// petit réseau : 1 → 2 → 3, une station sur 1
const reseau = {
  source: "test",
  url: "",
  troncons: [
    [1, 2, 37.2, 5, [20000, 480000, 1000, 0, 1000, 0]],
    [2, 3, 22.3, 8, [22000, 480000, 1000, 0, 1000, 0]],
    [3, 0, 0, 12, [24000, 480000, 2000, 0, 1000, 0]],
  ],
};
const riv = { columns: ["code", "nom", "lon", "lat", "no3_moy", "no3_n", "gly_moy", "gly_n", "ampa_moy", "ampa_n"], rows: [["x", "La Test à Ici", 2.05, 48.001, 25, 4, 0.2, 3, 0, 0]] };

test("réseau : la station colore son tronçon et l'aval proche, pas au-delà de la portée", () => {
  const d = reseauCarte(reseau, riv) as ReseauCarte;
  assert.deepEqual(d.colonnes.slice(0, 7), ["trace", "dist_km", "debit_m3s", "long_km", "cours", "no3", "no3_km"]);
  const no3 = d.troncons.map((t) => t[d.colonnes.indexOf("no3")]);
  assert.equal(no3[0], 0.5);
  assert.equal(no3[1], 0.5);
  // le 3e tronçon est à plus de 25 km (milieux distants de ~15 + ~22 km)
  assert.equal(no3[2], -1);
  assert.equal(d.troncons[0][d.colonnes.indexOf("ampa")], -1); // ampa : aucune station
  assert.deepEqual(decodeTrace(d.troncons[0][0] as number[]), [[2, 48], [2.1, 48], [2.2, 48]]);
});

test("réseau sur la carte : l'eau va vers l'embouchure, largeur selon le débit", () => {
  const d = reseauCarte(reseau, riv) as ReseauCarte;
  const ramp: [number, [number, number, number]][] = [[0, [0, 0, 0]], [1, [255, 255, 255]]];
  const p = reseauPaths(d, "no3", ramp);
  assert.equal(p.length, 3);
  for (const x of p) for (let k = 1; k < x.along.length; k++) assert.ok(x.along[k] > x.along[k - 1]);
  // continuité d'un tronçon à l'autre : la fin du 1er est le début du 2e
  assert.ok(Math.abs(p[0].along.at(-1)! - p[1].along[0]) < 0.05);
  assert.deepEqual(p[0].colors, rampColor(ramp, 0.5));
  // même réseau, autre polluant : la géométrie est réutilisée telle quelle
  assert.equal(reseauPaths(d, "gly", ramp)[0].coords, p[0].coords);
  assert.ok(widthFromDischarge(1000) > widthFromDischarge(10));
});

test("rubans : un seul tracé par fleuve, vers l'aval, sans point répété", () => {
  const p = rubansPaths(
    { fleuves: [{ nom: "Test", sens: true, km: 100 }], troncons: [[0, [[2, 48], [2.1, 48]], 0.2, null, null], [0, [[2.1, 48], [2.2, 48]], 0.6, null, null]] },
    "no3",
    [[0, [0, 0, 0]], [1, [255, 255, 255]]],
  );
  assert.equal(p.length, 1);
  assert.deepEqual(p[0].coords, [[2, 48], [2.1, 48], [2.2, 48]]);
  for (let k = 1; k < p[0].along.length; k++) assert.ok(p[0].along[k] > p[0].along[k - 1]);
});
