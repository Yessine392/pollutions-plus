import assert from "node:assert/strict";
import { test } from "node:test";
import { aujourdhuiParis, centreMaille, dominante, indexMailles, joursAMontrer, lireMaille, maillesDuJour, pile, polluantsDuJour, type AtmoCarte } from "../src/lib/atmoCarte.ts";

const pas = 4.35e-4;
const jour = { date: "2026-12-23", communes: 10, classes: [1, 8, 1, 0, 0, 0], polluants: { no2: 0, o3: 9, pm10: 0, pm25: 3, so2: 0 }, lieux: [], mailles: "11111" + "00000" + "13121" };
const d: AtmoCarte = { source: "", updated: "2026-12-23", total: 12, pas, cases: [2040, 1500, 2041, 1500, 2040, 1501], jours: [jour, { ...jour, date: "2026-12-24" }] };

test("indice ATMO : une maille sans donnée n'est pas dessinée, l'indice est le pire des polluants", () => {
  assert.deepEqual(maillesDuJour(d, jour).map((m) => m.indice), [1, 3]);
});

test("indice ATMO : un jeton par polluant qui n'est plus bon, haut comme sa classe, chapeau dès « dégradé »", () => {
  const [bon, degrade] = maillesDuJour(d, jour);
  assert.deepEqual(pile(bon), []);
  assert.deepEqual(pile(degrade).map((j) => [j.pol, j.z0, Math.round(j.z1 * 10) / 10]), [["o3", 0, 2], ["pm25", 2, 3], ["chapeau", 3, 3.3]]);
  assert.equal(lireMaille(degrade), "Dégradé : ozone");
  assert.equal(lireMaille(bon), "Bon pour tous les polluants");
});

test("indice ATMO : la maille sous le pointeur", () => {
  const ms = maillesDuJour(d, jour);
  const trouver = indexMailles(ms, pas);
  const [x, y] = centreMaille(2040, 1501, pas);
  assert.equal(trouver(x + 0.3 * pas, y - 0.2 * pas), ms[1]);
  assert.equal(trouver(x + 5 * pas, y), null);
});

test("indice ATMO : jours passés écartés, date de Paris, comptes du jour", () => {
  const dates = (auj: string) => joursAMontrer(d, auj).map((j) => j.date);
  assert.deepEqual(dates("2026-12-24"), ["2026-12-24"]);
  assert.deepEqual(dates("2026-12-25"), ["2026-12-24"]); // jour incomplet : la veille, datée
  assert.deepEqual(dates("2026-12-28"), []);
  assert.equal(aujourdhuiParis(new Date("2026-12-23T23:30:00Z")), "2026-12-24");
  assert.deepEqual(dominante(jour), { classe: 2, part: 80 });
  assert.deepEqual(polluantsDuJour(jour), [["o3", 9], ["pm25", 3]]);
});
