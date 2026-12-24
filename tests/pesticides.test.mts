import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { kilosPropres } from "../src/lib/pesticides.ts";

test("un code postal repris par une grande ville n'est compté qu'une fois", () => {
  const p = kilosPropres([
    ["51130", 1, 100],
    ["51190", 1, 50],
    ["51130+51190", 1, 150], // rien de neuf
    ["75001+75002", 1, 30], // aucun des deux n'existe seul
    ["51130+51999", 1, 120], // 20 kg pour 51999
  ]);
  assert.equal(p.get("51130+51190"), 0);
  assert.equal(p.get("75001+75002"), 30);
  assert.equal(p.get("51130+51999"), 20);
  assert.equal([...p.values()].reduce((a, b) => a + b, 0), 200);
});

test("la somme sans doublon retombe sur le total national publié", () => {
  const d = JSON.parse(readFileSync(new URL("../public/data/pesticides.json", import.meta.url), "utf8"));
  const somme = [...kilosPropres(d.rows).values()].reduce((a, b) => a + b, 0);
  assert.ok(Math.abs(somme / d.total[0] - 1) < 0.02, `${somme} contre ${d.total[0]}`);
});
