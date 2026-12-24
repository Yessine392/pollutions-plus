// Cartes en volume du radon, de la baignade, du littoral et des zones nitrates : npm test
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { deplier, indexer } from "../src/lib/colonnes.ts";
import { RADIO_RAMPE, ligneRadio, radioSol, type RadioData, STEU_ETATS, encresTerritoire, legend, ligneSteu, rocchClass, rocchRatio, steuEtat, type SteuData, type RocchData, type RocchMesure } from "../src/lib/territoire.ts";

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

test("survol : chaque perle, chaque éprouvette et chaque bassin se trouve au centre de sa silhouette visible", () => {
  for (const f of ["baignade", "littoral", "steu", "medicaments", "radio"]) {
    const contours = (lire(`rendus/${f}.json`).rows as unknown[][]).map((r) => deplier(r.at(-1) as number[]));
    const col = indexer(contours);
    let trouves = 0;
    contours.forEach((c, i) => {
      const n = c.length / 2;
      const [x, y] = [0, 1].map((k) => c.filter((_, j) => j % 2 === k).reduce((a, b) => a + b, 0) / n);
      if (col.trouver(x, y) === i) trouves++;
    });
    // les tubes d'une même baie se cachent en partie ; les perles, écartées, jamais
    assert.ok(trouves / contours.length > (f === "littoral" ? 0.4 : f === "radio" ? 0.9 : 0.98), `${f} : ${trouves}/${contours.length}`);
  }
});

test("stations d'épuration : une absence d'avis n'est jamais comptée comme conforme", () => {
  assert.equal(steuEtat({ perf: null, perf_avant: 1 }), 3);
  assert.equal(steuEtat({ perf: 1, perf_avant: 0 }), 0);
  assert.equal(steuEtat({ perf: 0, perf_avant: 1 }), 1);
  assert.equal(steuEtat({ perf: 0, perf_avant: null }), 1);
  assert.equal(steuEtat({ perf: 0, perf_avant: 0 }), 2);
});

test("stations d'épuration : chaque bassin dessiné porte l'avis et la charge publiés", () => {
  const d = lire("steu.json") as SteuData;
  const parCode = new Map(d.rows.map((_, i) => ligneSteu(d, i)).map((s) => [s.code, s]));
  const { annee, rows } = lire("rendus/steu.json") as { annee: number; rows: [string, string, string, number, number | null, number][] };
  assert.equal(annee, d.annee);
  assert.equal(rows.length, d.rows.filter((_, i) => !ligneSteu(d, i).insee.startsWith("97")).length);
  for (const [code, , , etat, charge, capacite] of rows) {
    const s = parCode.get(code);
    assert.ok(s, code);
    assert.deepEqual([etat, charge, capacite], [steuEtat(s), s.charge, s.capacite], code);
  }
});

test("stations d'épuration : une valeur dix fois plus grande que la station est écartée", () => {
  const d = lire("steu.json") as SteuData;
  for (let i = 0; i < d.rows.length; i++) {
    const s = ligneSteu(d, i);
    assert.ok(s.capacite >= 2000 && (s.charge == null || s.charge <= 10 * s.capacite), s.code);
  }
});

test("stations d'épuration : légende et dessin gardent les mêmes couleurs", () => {
  const eau = readFileSync(new URL("../scripts/rendus/steu.py", import.meta.url), "utf8").match(/^EAU = .*$/m)![0];
  const paires = [...eau.matchAll(/teinte\("(#\w+)", "(#\w+)"\)/g)];
  for (const [papier, k] of [[true, 1], [false, 2]] as const) {
    encresTerritoire(papier);
    assert.deepEqual(STEU_ETATS.map((e) => e.color), paires.map((p) => p[k]));
    assert.deepEqual(legend("steu", null).map((l) => l.color), paires.map((p) => p[k]));
  }
});

test("radioactivité : une balise non comparable n'a ni part du sol, ni couleur de la rampe", () => {
  assert.equal(radioSol({ med: 60, ciel: null }), null);
  assert.equal(radioSol({ med: null, ciel: null }), null);
  assert.equal(radioSol({ med: 90, ciel: 35 }), 55);
  const d = lire("radio.json") as RadioData;
  for (let i = 0; i < d.rows.length; i++) {
    const b = ligneRadio(d, i);
    if (Number(b.code) >= 6000 || b.med == null || b.med < 30) assert.equal(b.ciel, null, b.nom);
    if (b.med != null) assert.ok(b.min! <= b.med && b.med <= b.max!, b.nom);
    assert.equal(b.serie.length, 168 / d.pas_h);
  }
});

test("radioactivité : légende et dessin gardent les mêmes couleurs", () => {
  const py = readFileSync(new URL("../scripts/rendus/radio.py", import.meta.url), "utf8");
  const liste = (nom: string) => JSON.parse(py.match(new RegExp(`^${nom} = (\\[.*\\])$`, "m"))![1]);
  const [ciel, gris] = [...py.match(/^CIEL, GRIS = .*$/m)![0].matchAll(/teinte\("(#\w+)", "(#\w+)"\)/g)];
  for (const [papier, nom, k] of [[true, "CLAIR", 1], [false, "SOMBRE", 2]] as const) {
    encresTerritoire(papier);
    assert.deepEqual(RADIO_RAMPE, { seuils: liste("SEUILS"), couleurs: liste(nom), ciel: ciel[k], nc: gris[k] });
  }
});
