// Indice Pollutions+ v2 : paliers absolus et score qui suit la lettre (npm test)
import assert from "node:assert/strict";
import { test } from "node:test";
import { airPalier, couverture, eauPalier, niveauNonConforme, niveauScore, scoreGrade } from "../src/lib/indice-shared.ts";

test("eau : paliers sur la limite de qualité et la dernière analyse", () => {
  assert.equal(eauPalier(0, 0, 50).grade, "A");
  assert.equal(eauPalier(12.5, 3, 50).grade, "A"); // pile un quart
  assert.equal(eauPalier(20, 3, 50).grade, "B");
  assert.equal(eauPalier(44, 22, 50).grade, "C"); // Paris, nitrates : conforme
  assert.equal(eauPalier(50, 50, 50).grade, "C"); // la limite elle-même est conforme
  assert.equal(eauPalier(0.15, 0.05, 0.1).grade, "D"); // dépassement passé, revenu conforme
  assert.equal(eauPalier(0.15, 0.12, 0.1).grade, "E"); // non conforme à la dernière analyse
});

test("eau : au-delà de 5 % de non-conformités selon l'ARS, pas mieux que D", () => {
  assert.equal(niveauNonConforme(5, 100), null); // pile 5 % : pas au-delà
  assert.equal(niveauNonConforme(1, 880), null); // Paris
  assert.equal(niveauNonConforme(1, 8), null); // écart isolé dans un village peu contrôlé
  assert.equal(niveauNonConforme(0, 0), null);
  for (const [nc, n] of [[6, 100], [3, 25], [10, 10], [12, 10]]) assert.equal(scoreGrade(niveauScore(niveauNonConforme(nc, n)!)), "D");
});

test("air : paliers OMS 2021 et valeurs limites européennes", () => {
  assert.equal(airPalier("pm25", 5).grade, "A");
  assert.equal(airPalier("pm25", 5.1).grade, "B");
  assert.equal(airPalier("pm25", 10).grade, "B");
  assert.equal(airPalier("pm25", 15).grade, "C");
  assert.equal(airPalier("pm25", 25).grade, "D");
  assert.equal(airPalier("pm25", 25.1).grade, "E");
  assert.equal(airPalier("no2", 18.2).grade, "B");
  assert.equal(airPalier("no2", 40).grade, "D");
  assert.equal(airPalier("no2", 48.7).grade, "E");
  assert.equal(airPalier("pm10", 41).grade, "E");
});

test("le score sur 100 reste dans la bande de sa lettre", () => {
  for (let n = 0; n < 5; n += 0.01) {
    const grade = "ABCDE"[Math.floor(n)];
    const s = niveauScore(n);
    assert.equal(scoreGrade(s), grade, `niveau ${n.toFixed(2)} → ${s}`);
    assert.ok(s >= 0 && s <= 100);
  }
  assert.equal(niveauScore(0), 100);
  assert.equal(niveauScore(4.999), 0);
  // monotone : plus le niveau monte, plus le score baisse
  for (let n = 0; n < 4.99; n += 0.01) assert.ok(niveauScore(n + 0.01) <= niveauScore(n));
});

test("couverture : la note est dite provisoire s'il manque un domaine", () => {
  assert.equal(couverture({ complet: true, manquants: [], nonAnalyses: [] }), "Eau du robinet et air mesurés");
  assert.match(couverture({ complet: false, manquants: ["air"], nonAnalyses: [] }), /provisoire : air extérieur non mesuré/);
  assert.match(couverture({ complet: false, manquants: [], nonAnalyses: ["pfas", "pest"] }), /pas de mesure de PFAS ni de pesticides dans la commune/);
});
