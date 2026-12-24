// Rejets dans l'eau : la rivière et la station d'épuration ne se confondent pas.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { iconeRejet, nomMilieu, precisionEau, versStation } from "../src/lib/rejets.ts";

const d = JSON.parse(readFileSync("public/data/industrie.json", "utf8")) as { columns: string[]; rows: unknown[][] };
const i = (c: string) => d.columns.indexOf(c);

test("chaque milieu a son mot et son icône", () => {
  assert.equal(precisionEau("station"), " (station d'épuration)");
  assert.equal(precisionEau("eau"), " (direct dans l'eau)");
  assert.equal(precisionEau("air"), "");
  assert.notEqual(iconeRejet("station"), iconeRejet("eau"));
  assert.match(nomMilieu("station"), /station d'épuration/);
});

test("la part envoyée en station se lit dans sa colonne, 0 pour les totaux qui n'en ont pas", () => {
  assert.equal(versStation(["metaux", "metaux_station"], [10, 4], "metaux"), 4);
  assert.equal(versStation(["co2"], [10], "co2"), 0);
});

test("industrie.json : la part en station ne dépasse jamais le total, et les milieux sont connus", () => {
  for (const r of d.rows) {
    for (const k of ["metaux", "pfas"]) assert.ok(versStation(d.columns, r, k) <= Number(r[i(k)]), String(r[i("nom")]));
    for (const [m] of r[i("top")] as [string][]) {
      assert.ok(["air", "eau", "station", "sol"].includes(m), m);
      if (m === "station") assert.ok(Number(r[i("nstation")]) > 0, String(r[i("nom")]));
      if (m === "eau") assert.ok(Number(r[i("neau")]) > 0, String(r[i("nom")]));
    }
  }
  assert.ok(d.rows.some((r) => Number(r[i("nstation")]) > 0));
});
