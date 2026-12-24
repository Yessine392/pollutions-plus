import assert from "node:assert/strict";
import { test } from "node:test";
import { parDistance, phraseBulle } from "../src/lib/clavierCarte.ts";
import { encre } from "../src/lib/theme.ts";

test("infobulle lue d'une traite, sans ponctuation doublée, le clic devient Entrée", () => {
  assert.equal(phraseBulle("LE PONT\n\nQualité :\n excellente \nCliquer : la fiche"), "LE PONT. Qualité : excellente. Entrée : la fiche");
  assert.equal(phraseBulle(" \n "), "");
});

test("points visités du plus proche au plus lointain, sans doublon superposé", () => {
  const p = parDistance([{ x: 90, y: 0 }, { x: 12, y: 0 }, { x: 12.4, y: 0.2 }, { x: 0, y: 30 }], { x: 0, y: 0 });
  assert.deepEqual(p.map((q) => Math.round(Math.hypot(q.x, q.y))), [12, 30, 90]);
});

test("encre d'une couleur de donnée : la clarté est bornée par le thème", () => {
  assert.match(encre("#fbbf24"), /^oklch\(from #fbbf24 clamp\(var\(--pp-l-min\), l, var\(--pp-l-max\)\)/);
});
