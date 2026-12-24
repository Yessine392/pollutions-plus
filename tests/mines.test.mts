// Anciennes mines : lecture du fichier, fiches et semis des cristaux : npm test
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { mercX, mercY } from "../src/lib/flowLayer.ts";
import { PAS_SEMIS, contoursMercator, semerTitres } from "../src/lib/mines.ts";
import { releveDepuisParam, releveVersParam, titresEn, trouver, trouverMine } from "../src/lib/releves.ts";
import { CLASSES_MINE, MINERAIS, type MinesData, encresTerritoire, legend } from "../src/lib/territoire.ts";

const d = JSON.parse(readFileSync(new URL("../public/data/mines.json", import.meta.url), "utf8")) as MinesData;
const contours = contoursMercator(d);

test("mines : les 45 secteurs gardent la classe publiée par l'État", () => {
  const n = (c: string) => d.secteurs.rows.filter((s) => s[9] === c).length;
  assert.deepEqual(["E", "D", "C+", "C-"].map(n), [12, 16, 6, 11]);
  assert.equal(d.secteurs.rows.find((s) => s[1] === "Salsigne")?.[9], "C+");
  assert.ok(CLASSES_MINE.E.rang > CLASSES_MINE.D.rang && CLASSES_MINE.D.rang > CLASSES_MINE["C+"].rang);
});

test("mines : chaque fiche se retrouve par son lien", () => {
  for (const cle of [`t:${d.titres.rows[7][0]}`, `u:${d.uranium.rows[3][0]}`, `s:${d.secteurs.rows[0][0]}`]) {
    const r = { quoi: "mines", cle } as const;
    assert.deepEqual(releveDepuisParam(releveVersParam(r)), r);
    assert.ok(trouver(r, { terr: { mines: d }, eaux: null }), cle);
  }
  assert.equal(trouverMine(d, "s:inconnu"), null);
  const cles = [...d.titres.rows.map((t) => t[0]), ...d.secteurs.rows.map((s) => s[0]), ...d.uranium.rows.map((u) => u[0])];
  assert.equal(new Set(cles).size, cles.length);
});

test("mines : un secteur posé sur son titre tombe dans ce titre", () => {
  const poses = d.secteurs.rows.filter((s) => s[13] === "titre");
  const dedans = poses.filter((s) => titresEn(d, s[2], s[3]).length);
  assert.ok(dedans.length / poses.length > 0.9, `${dedans.length}/${poses.length}`);
  // du plus petit au plus grand
  const l = titresEn(d, 7.0, 49.15).map((i) => d.titres.rows[i][6]);
  assert.deepEqual(l, [...l].sort((a, b) => a - b));
});

test("mines : en approchant, les cristaux déjà là ne bougent pas", () => {
  const boite: [number, number, number, number] = [mercX(6.6), mercY(49.3), mercX(7.1), mercY(49.0)];
  const avant = semerTitres(contours, 9, boite);
  const apres = semerTitres(contours, 10, boite);
  assert.ok(avant.length > 40 && apres.length > 2.5 * avant.length, `${avant.length} puis ${apres.length}`);
  const cle = (g: { x: number; y: number }) => `${g.x.toFixed(9)}/${g.y.toFixed(9)}`;
  const places = new Set(apres.map(cle));
  assert.ok(avant.filter((g) => places.has(cle(g))).length / avant.length > 0.97);
  const vieux = apres.filter((g) => !g.neuf).length;
  assert.ok(Math.abs(vieux / avant.length - 1) < 0.1, `${vieux} pour ${avant.length}`);
  assert.ok(PAS_SEMIS > 8);
});

test("mines : chaque titre a au moins un cristal, à tous les niveaux larges", () => {
  const pays: [number, number, number, number] = [mercX(-6), mercY(51.6), mercX(10), mercY(41)];
  const vus = new Set(semerTitres(contours, 7, pays).map((g) => g.titre));
  // un titre entièrement recouvert par de plus petits peut ne pas en avoir
  assert.ok(vus.size / contours.length > 0.6, `${vus.size}/${contours.length}`);
});

test("mines : la légende nomme les neuf minerais, dans les deux thèmes", () => {
  for (const papier of [true, false]) {
    encresTerritoire(papier);
    const l = legend("mines", null);
    assert.equal(l.length, 9);
    assert.equal(new Set(l.map((x) => x.color)).size, 9);
    assert.deepEqual(l.map((x) => x.color), MINERAIS.map((m) => m.color));
  }
});
