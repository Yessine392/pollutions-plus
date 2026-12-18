// Tests des séries jour par jour de l'archive : npm test
import assert from "node:assert/strict";
import { test } from "node:test";
import { dayAdd, joursAuDessus, rolling, tail } from "../src/lib/historique-shared.ts";

test("tail garde les derniers jours et retire les trous de fin", () => {
  const s = tail({ debut: "2026-01-30", v: [1, 2, 3, 4, null, null] }, 2);
  assert.deepEqual(s, { debut: "2026-02-01", v: [3, 4] });
  assert.equal(tail({ debut: "2026-01-01", v: [null] }, 5), null);
});

test("dayAdd traverse les mois et les années", () => {
  assert.equal(dayAdd("2025-12-31", 1), "2026-01-01");
  assert.equal(dayAdd("2026-03-01", -1), "2026-02-28");
});

test("moyenne glissante : exige la moitié des jours mesurés", () => {
  const r = rolling([10, 20, null, null, null, null], 4);
  assert.equal(r[0], 15);
  assert.equal(r[5], null);
});

test("jours au-dessus du repère", () => {
  assert.deepEqual(joursAuDessus([10, 16, null, 15], 15), { n: 1, mesures: 3 });
});
