import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { type Ammoniac, bosse, carreauDe, carreauEn, carreaux, centreCarreau, densDep, emprise, lireCarreau, parKm2, sommets, teinteAmmoniac, tonnes } from "../src/lib/ammoniac.ts";
import { releveDepuisParam, releveVersParam, trouver } from "../src/lib/releves.ts";

const lire = (f: string) => JSON.parse(readFileSync(new URL(`../public/data/${f}`, import.meta.url), "utf8"));
const d = lire("ammoniac.json") as Ammoniac;
const b = carreaux(d);

test("les grands carreaux gardent tout l'ammoniac et toute la terre", () => {
  for (const cartes of [b.grands, b.petits]) {
    const s = [...cartes.values()].reduce((a, c) => [a[0] + c.bat, a[1] + c.champs, a[2] + c.km2], [0, 0, 0]);
    assert.ok(Math.abs(s[0] / 1000 - d.bat) < 0.001 * d.bat);
    assert.ok(Math.abs(s[1] / 1000 - d.champs) < 0.001 * d.champs);
    assert.ok(Math.abs(s[2] - d.km2) < 0.005 * d.km2);
  }
});

test("un bout de côte ne donne pas de densité absurde", () => {
  const max = Math.max(...[...b.petits.values()].map((c) => c.dens));
  assert.ok(max < 12, `${max} t/km²`);
});

test("un point retombe dans son carreau, à l'ouest de Greenwich aussi", () => {
  for (const [lon, lat] of [[-2.76, 48.51], [2.35, 48.85], [9.1, 42.2]])
    for (const l of [1, 3] as const) {
      const c = carreauEn(b, l, lon, lat)!;
      const [o, s, e, n] = emprise(c);
      assert.ok(o <= lon && lon < e && s <= lat && lat < n, `${c.cle} pour ${lon}, ${lat}`);
      assert.equal(carreauEn(b, l, ...centreCarreau(c)), c);
      assert.equal(carreauDe(b, c.cle), c);
    }
  assert.equal(carreauEn(b, 1, -30, 40), null);
});

test("chaque carreau connaît son département", () => {
  assert.equal(d.departements[carreauEn(b, 3, -2.76, 48.4)!.dep].code, "22");
  assert.equal(d.departements[carreauEn(b, 1, 2.35, 44.35)!.dep].code, "12");
  const s = sommets(d, b, 5);
  assert.equal(s.length, 5);
  for (const { dep, c } of s) assert.equal(d.departements[c.dep], dep);
});

test("les départements sont rangés du plus au moins chargé, la Bretagne en tête", () => {
  const v = d.departements.map(densDep);
  assert.deepEqual(v, [...v].sort((x, y) => y - x));
  assert.ok(d.departements.slice(0, 3).some((x) => x.code === "22"));
});

test("la bâche est cousue sur ses bords et gonfle au milieu", () => {
  assert.equal(bosse(0, 0), 1);
  assert.equal(bosse(1, 0), 0);
  assert.equal(bosse(0.3, -1), 0);
  assert.ok(bosse(0.5, 0.5) > 0.5 && bosse(0.9, 0) < bosse(0.5, 0));
});

test("les couleurs séparent champs et bâtiments, dans les quatre palettes", () => {
  const ecart = (x: number[], y: number[]) => Math.hypot(...x.map((v, k) => v - y[k]));
  for (const clair of [true, false])
    for (const cvd of [true, false]) {
      const [champs, mixte, bat] = [0.08, 0.29, 0.5].map((p) => teinteAmmoniac(3.5, p, clair, cvd));
      for (const c of [champs, mixte, bat]) assert.ok(c.every((v) => v >= 0 && v <= 1));
      assert.ok(ecart(champs, bat) > 0.4 && ecart(champs, mixte) > 0.15 && ecart(mixte, bat) > 0.15);
      // sans gaz, tout a la couleur de la toile
      assert.ok(ecart(teinteAmmoniac(0, 0.1, clair, cvd), teinteAmmoniac(0, 0.9, clair, cvd)) < 1e-9);
    }
});

test("les nombres se lisent en français", () => {
  assert.equal(parKm2(3.46), "3,5");
  assert.equal(parKm2(0.04), "0,04");
  assert.equal(parKm2(0.001), "moins de 0,01");
  assert.equal(tonnes(412), "412 kg");
  assert.equal(tonnes(2600), "3 t");
  assert.match(lireCarreau({ ...carreauEn(b, 3, -2.76, 48.4)!, dens: 3.5, part: 0.55 }), /^3,5 t par km², dont 55 % des bâtiments/);
  assert.match(lireCarreau({ ...carreauEn(b, 3, -2.76, 48.4)!, dens: 0 }), /Presque pas/);
});

test("la fiche d'un carreau se retrouve par son adresse", () => {
  const c = carreauEn(b, 3, -2.76, 48.4)!;
  const r = { quoi: "ammoniac", cle: c.cle } as const;
  assert.deepEqual(releveDepuisParam(releveVersParam(r)), r);
  const t = trouver(r, { terr: {}, eaux: null, nh3: { d, bache: b } })!;
  assert.equal(t.nom, "Côtes-d'Armor");
  assert.deepEqual([t.lon, t.lat], centreCarreau(c));
  assert.equal(trouver({ quoi: "ammoniac", cle: "3,0,0" }, { terr: {}, eaux: null, nh3: { d, bache: b } }), null);
  assert.equal(trouver(r, { terr: {}, eaux: null }), null);
});
