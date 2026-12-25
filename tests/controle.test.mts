import assert from "node:assert/strict";
import { test } from "node:test";
import { depassementsArs } from "../src/lib/controle.ts";

test("les dépassements relevés par l'ARS sont rattachés au polluant de la fiche", () => {
  // Jort (14345)
  const jort: [string, number][] = [["CHLORIDAZONE DESPHÉNYL", 5], ["CHLORIDAZONE MÉTHYL DESPHÉNYL", 5], ["TOTAL DES PESTICIDES ANALYSÉS", 1]];
  assert.equal(depassementsArs("pest", jort), 5);
  assert.equal(depassementsArs("no3", jort), 0);
  assert.equal(depassementsArs("pfas", [["SOMME DE 20 PFAS", 2]]), 2);
  assert.equal(depassementsArs("no3", [["NITRATES (EN NO3)", 3], ["NITRITES (EN NO2)", 9]]), 3);
  assert.equal(depassementsArs("pest", [["PLOMB", 4], ["TURBIDITÉ NÉPHÉLOMÉTRIQUE NFU", 1]]), 0);
  assert.equal(depassementsArs("pest", []), 0);
});
