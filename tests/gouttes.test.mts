// Tests de la carte de l'eau du robinet en gouttes : npm test
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { robinet } from "../scripts/build_carte.mjs";
import { ECART_KM, TROIS, bilan, disposer, ecarter, goutteHTML, pire, rayonKm, teinte, type RobinetData } from "../src/lib/gouttes.ts";

type Ligne = RobinetData["rows"][number];
const C = (code: string, lon: number, lat: number, no3: number | null, pest: number | null = null, pfas: number | null = null): Ligne => [code, `Commune ${code}`, lon, lat, no3, pest, pfas, null];

test("robinet.json : une ligne par commune, null quand rien n'est analysé, TFA rattaché", () => {
  const col = ["code", "nom", "lon", "lat"];
  const eau = {
    updated: "2026-12-01",
    columns: [...col, "pfas_n", "pfas_over", "pfas_max", "no3_n", "no3_over", "no3_max", "pest_n", "pest_over", "pest_max"],
    rows: [
      ["01001", "A", 5.123456, 46.1, 0, 0, null, 3, 0, 12.5, 1, 0, null],
      ["01002", "B", 5.2, 46.2, 0, 0, null, 0, 0, null, 0, 0, null],
    ],
  };
  const sise = { columns: [...col, "tfa_n", "tfa_max"], rows: [["01001", "A", 5.1, 46.1, 1, 3.1], ["01003", "C", 5.3, 46.3, 2, 0.4], ["01004", "D", 5.3, 46.3, 0, null]] };
  const d = robinet(eau, sise);
  assert.deepEqual(d.rows, [
    ["01001", "A", 5.1235, 46.1, 12.5, 0, null, 3.1],
    ["01003", "C", 5.3, 46.3, null, null, null, 0.4],
  ]);
  assert.equal(robinet(eau, null).rows.length, 1);
});

test("pire : le polluant le plus proche de sa limite, jamais un polluant non mesuré", () => {
  assert.deepEqual(pire(C("1", 0, 0, 25, 0.4, null), TROIS), { k: "pest", ratio: 0.8 });
  assert.equal(pire(C("1", 0, 0, null), TROIS), null);
  assert.equal(pire(C("1", 0, 0, 25), ["pfas"]), null);
});

test("disposition : une goutte par commune au-dessus, une médiane par maille, chacune sa place de près", () => {
  const rows = [C("02001", 3.5, 49.5, 60), C("63001", 3.0, 45.7, 5), C("63002", 3.01, 45.7, 20), C("63003", 3.02, 45.7, 30), C("97401", 55.5, -21.1, 2)];
  const g = disposer(rows, TROIS);
  const de = (s: string) => g.filter((x) => x.sorte === s);
  assert.deepEqual(de("depasse").map((x) => rows[x.ligne][0]), ["02001"]);
  assert.equal(de("commune").length, 4);
  const maille = de("maille").filter((x) => x.n === 3);
  if (maille.length) assert.equal(rows[maille[0].ligne][0], "63002");
  assert.equal(de("maille").reduce((s, x) => s + x.n, 0), 4);
  // ordre du dessin : mailles, communes, puis dépassements
  assert.equal(g.at(-1)!.sorte, "depasse");
  assert.equal(disposer(rows, ["pfas"]).length, 0);
});

test("écartement : deux gouttes superposées se séparent, au plus de ECART_KM, sans quitter la terre", () => {
  const [a, b] = ecarter([[0, 0], [0, 0]], [4, 4], () => true);
  assert.ok(Math.hypot(a[0] - b[0], a[1] - b[1]) > 7);
  for (const p of ecarter(Array.from({ length: 40 }, () => [0, 0] as [number, number]), Array(40).fill(6), () => true)) assert.ok(Math.hypot(...p) <= ECART_KM + 1e-9);
  assert.deepEqual(ecarter([[0, 0], [1, 0]], [4, 4], () => false), [[0, 0], [1, 0]]);
});

test("taille et teinte : croissantes avec le niveau, plus foncées en clair au-delà de la limite", () => {
  const r = [0, 0.3, 0.6, 1, 2, 5, 10, 40].map(rayonKm);
  // juste au-dessus de la limite, une goutte de commune n'est pas plus petite qu'à la moitié
  assert.ok(rayonKm(1.01) > rayonKm(0.5));
  assert.ok(r[4] > r[2] && r[7] > r[6] && r[6] > r[5]);
  assert.equal(rayonKm(1000), rayonKm(50));
  const lum = (c: number[]) => c[0] * 0.3 + c[1] * 0.59 + c[2] * 0.11;
  for (const e of ["clair", "sombre", "cvd"] as const)
    for (const k of ["no3", "pest", "pfas", "tfa"] as const) {
      const l = [0.5, 1, 2.5, 10].map((x) => lum(teinte(k, x, e)));
      assert.ok(l.every((v, i) => i === 0 || v < l[i - 1]), `${e} ${k} ${l}`);
    }
});

test("infobulle : dépassement chiffré, « non mesuré » dit, nom échappé", () => {
  const r = C("1", 0, 0, 25, 1, null);
  r[1] = "<b>X</b>";
  const [g] = disposer([r], TROIS);
  const h = goutteHTML(g, r, TROIS, "clair");
  assert.match(h, /2 × la limite/);
  assert.match(h, /PFAS : non mesuré/);
  assert.ok(!h.includes("<b>X"));
});

test("données publiées : toutes les communes au-dessus d'une limite ont leur grosse goutte", { skip: !existsSync("public/data/eau.json") }, () => {
  const eau = JSON.parse(readFileSync("public/data/eau.json", "utf8"));
  const { rows } = robinet(eau, null);
  const b = bilan(rows);
  assert.ok(b.over > 100);
  const g = disposer(rows, TROIS);
  assert.equal(g.filter((x) => x.sorte === "depasse").length, b.over);
  assert.equal(g.filter((x) => x.sorte === "commune").length + b.over, b.n);
  const c = eau.columns as string[];
  const no3 = eau.rows.filter((r: number[]) => r[c.indexOf("no3_n")] && r[c.indexOf("no3_max")] > 50).length;
  assert.equal(b.par.find((p) => p.k === "no3")!.over, no3);
});
