// Cartes en volume du radon, de la baignade, du littoral et des zones nitrates : npm test
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { deplier, indexer } from "../src/lib/colonnes.ts";
import { rocchClass, rocchRatio, type RocchData, type RocchMesure } from "../src/lib/territoire.ts";

const lire = (f: string) => JSON.parse(readFileSync(new URL(`../public/data/${f}`, import.meta.url), "utf8"));
const seuils = { CD: { libelle: "Cadmium", max: 1, unite: "" }, HG: { libelle: "Mercure", max: 0.5, unite: "" } };
const d = { seuils } as unknown as RocchData;
const m = (v: number, u: string): RocchMesure => [v, u, 0, "2025-02-17", ""];

test("littoral : une mesure au poids sec est ramenée au poids frais avec la matière sèche du même point", () => {
  assert.equal(rocchRatio(d, { CD: m(2, "mg/(kg MS)"), "MS%": m(20, "%") }), 0.4);
  assert.equal(rocchRatio(d, { CD: m(0.4, "mg.kg-1, p.h.") }), 0.4);
  assert.equal(rocchRatio(d, { CD: m(2, "mg/(kg MS)") }), null);
});

test("littoral : le mercure, à l'unité ambiguë, n'entre pas dans la comparaison", () => {
  assert.equal(rocchRatio(d, { HG: m(0.9, "mg.kg-1"), "MS%": m(20, "%") }), null);
  assert.equal(rocchClass(null), -1);
});

test("littoral : les éprouvettes dessinées portent les valeurs calculées par le site", () => {
  const rocch = lire("rocch.json") as RocchData;
  const site = rocch.rows.map((r) => ({ lon: r[2], lat: r[3], part: rocchRatio(rocch, r[6]) })).filter((x) => x.part != null);
  const { rows } = lire("rendus/littoral.json") as { rows: [string, number, string, number, number][] };
  assert.equal(rows.length, site.length);
  for (const [nom, part, , lon, lat] of rows) {
    // deux séries (moules, huîtres…) peuvent partager un même lieu
    const pres = site.filter((x) => Math.abs(x.lon - lon) < 1e-4 && Math.abs(x.lat - lat) < 1e-4);
    assert.ok(pres.some((x) => Math.abs(x.part! - part) < 1e-3), nom);
  }
});

test("survol : chaque perle et chaque éprouvette se trouve au centre de sa silhouette visible", () => {
  for (const f of ["baignade", "littoral"]) {
    const contours = (lire(`rendus/${f}.json`).rows as unknown[][]).map((r) => deplier(r[5] as number[]));
    const col = indexer(contours);
    let trouves = 0;
    contours.forEach((c, i) => {
      const n = c.length / 2;
      const [x, y] = [0, 1].map((k) => c.filter((_, j) => j % 2 === k).reduce((a, b) => a + b, 0) / n);
      if (col.trouver(x, y) === i) trouves++;
    });
    // les tubes d'une même baie se cachent en partie ; les perles, écartées, jamais
    assert.ok(trouves / contours.length > (f === "baignade" ? 0.98 : 0.4), `${f} : ${trouves}/${contours.length}`);
  }
});
