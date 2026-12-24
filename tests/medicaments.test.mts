// Médicaments dans les rivières : la plaquette, ses bulles et ses couleurs disent ce que disent les données.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { BULLE, MEDIC_CLASSES, MEDIC_NC, type MedicData, bulle, encresMedic, ligneMedic, medicClass, medicVoisins, plaquette } from "../src/lib/medicaments.ts";

const lire = (f: string) => JSON.parse(readFileSync(new URL(`../public/data/${f}`, import.meta.url), "utf8"));
const d = lire("medicaments.json") as MedicData;
const tous = d.rows.map((_, i) => ligneMedic(d, i));

test("une analyse trop peu sensible ou absente ne se lit jamais comme un zéro", () => {
  assert.equal(bulle(null, null), BULLE.lisse);
  assert.equal(bulle(-1, null), BULLE.opaque);
  assert.equal(bulle(0, 0), BULLE.vide);
  assert.ok(bulle(5, 0.0001) > 0);
  assert.equal(bulle(100, 40), 61);
  assert.equal(medicClass(null), MEDIC_NC);
  assert.deepEqual([0, 0.49, 0.5, 1, 3.99, 8].map(medicClass), [0, 0, 1, 2, 4, 5]);
});

test("plaquette : huit bulles tiennent en quatre nombres et se relisent", () => {
  const m = { parts: [100, 0, -1, null, 50, 20, 0, -1], conc: [0.3, 0, null, null, 0.1, 0.01, 0, null] };
  const lu = plaquette(m).flatMap((v) => [Math.floor(v / 64), v % 64]);
  assert.deepEqual(lu, m.parts.map((p, i) => bulle(p, m.conc[i])));
});

test("chaque point garde huit molécules, et ne se compare que si les huit sont lisibles", () => {
  for (const m of tous) {
    assert.equal(m.parts.length, 8);
    assert.equal(m.n8 != null, m.parts.every((p) => p != null && p >= 0), m.code);
    m.parts.forEach((p, i) => assert.equal(m.conc[i] == null, p == null || p < 0, m.code));
  }
  assert.ok(d.norme.depassent < d.norme.points);
});

test("le rendu a les paliers, les teintes et les valeurs des données", () => {
  const py = readFileSync(new URL("../scripts/rendus/medicaments.py", import.meta.url), "utf8");
  const [clair, sombre] = [...py.matchAll(/\["(#[^\]]+)"\]/g)].map((x) => x[1].split('", "'));
  for (const [papier, l] of [[true, clair], [false, sombre]] as const) {
    encresMedic(papier);
    assert.deepEqual(MEDIC_CLASSES.slice(0, 6).map((c) => c.color), l);
  }
  const parCode = new Map(tous.map((m) => [m.code, m]));
  const { rows } = lire("rendus/medicaments.json") as { rows: [number | null, number | null, string[], number[]][] };
  const mediane = (l: number[]) => {
    const t = [...l].sort((a, b) => a - b);
    return (t[(t.length - 1) >> 1] + t[t.length >> 1]) / 2;
  };
  let ecarts = 0;
  for (const [n8, , points] of rows) {
    const v = points.map((c) => parCode.get(c)?.n8);
    // une collecte plus récente que le rendu peut déplacer quelques valeurs
    if (n8 == null ? v.some((x) => x != null) : v.some((x) => x == null) || Math.abs(mediane(v as number[]) - n8) > 0.02) ecarts++;
  }
  assert.ok(ecarts < rows.length * 0.1, `${ecarts} alvéoles sur ${rows.length}`);
});

test("points voisins : à moins de 20 km, du plus proche au plus loin, sans le point lui-même", () => {
  const m = tous.find((x) => medicVoisins(d, x).length === 4)!;
  const v = medicVoisins(d, m);
  assert.ok(v.every((x) => x.km < 20 && x.m.code !== m.code));
  assert.deepEqual(v.map((x) => x.km), v.map((x) => x.km).sort((a, b) => a - b));
});
