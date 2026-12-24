// Gaz à effet de serre en ballons : données, place des ballons, fiches. npm test
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { bouquet, epciParCommune, fmtTonnes, mailleGes, partsGes, rangGes, rayonBallon, somme, territoireGes, totauxGes, type GesData } from "../src/lib/ges.ts";
import { lectureCommune, releveDepuisParam, trouver } from "../src/lib/releves.ts";
import { classify, communeValues, type TerrLayers } from "../src/lib/territoire.ts";
import { vueGes } from "../src/lib/volumesPres.ts";

const d = JSON.parse(readFileSync(new URL("../public/data/ges.json", import.meta.url), "utf8")) as GesData;
const terr = { ges: d } as unknown as TerrLayers;

test("les ballons redonnent les tonnes : moins d'un ballon d'écart par territoire et par activité", () => {
  for (const maille of ["dep", "epci"] as const)
    for (const r of d[maille]) {
      const lot = d.ballon[maille];
      assert.ok(Math.abs(somme(r[6]) - somme(r[7]) / lot) < 1, r[1]);
      r[6].forEach((n, s) => assert.ok(Math.abs(n - r[7][s] / lot) < 1.001, `${r[1]}, ${d.secteurs[s]}`));
    }
});

test("les deux découpages et le total métropole plus outre-mer s'accordent", () => {
  const dep = somme(totauxGes(d));
  assert.ok(Math.abs(dep - somme(d.metropole) - d.outremer) < 100);
  assert.ok(Math.abs(dep - somme(d.epci.map((r) => somme(r[7])))) / dep < 0.001);
});

test("bouquet : autant de ballons que demandé, qui ne se recouvrent pas de plus d'un quart", () => {
  for (const n of [1, 2, 3, 4, 5, 9, 40, 461]) {
    const b = bouquet([n - Math.floor(n / 2), Math.floor(n / 2), 0, 0, 0, 0]);
    assert.equal(b.length, n);
    assert.equal(b.filter((x) => x.secteur === 1).length, Math.floor(n / 2));
    for (let i = 0; i < n; i++) for (let j = 0; j < i; j++) assert.ok(Math.hypot(b[i].x - b[j].x, b[i].y - b[j].y) > 0.75, `${n}`);
  }
});

test("zoom : départements de loin, intercommunalités de près, ballons jamais plus petits en approchant", () => {
  assert.equal(mailleGes(5), "dep");
  assert.equal(mailleGes(7.2), "epci");
  for (const [m, a, b] of [["dep", 4, 7.1], ["epci", 7.2, 13]] as const)
    for (let z = a; z < b; z += 0.2) assert.ok(rayonBallon(d.diametre[m], z + 0.2) > rayonBallon(d.diametre[m], z));
  const vue = vueGes(d, () => "");
  const [fils, ballons] = vue.lots(0);
  assert.equal(ballons.cles!.length, somme(d.dep.map((r) => somme(r[6]))));
  assert.equal(fils.donnees.length, ballons.donnees.length);
  assert.deepEqual(vue.releve!(d.dep[0]), { quoi: "ges", cle: d.dep[0][0] });
});

test("fiche : un bouquet se retrouve par son code, département ou intercommunalité", () => {
  const lyon = d.epci.find((r) => r[1].includes("Lyon"))!;
  for (const cle of ["13", "75", lyon[0]]) {
    const t = trouver(releveDepuisParam(`ges:${cle}`)!, { terr, eaux: null });
    assert.equal(t?.nom, territoireGes(d, cle)![1]);
  }
  assert.equal(trouver({ quoi: "ges", cle: "999" }, { terr, eaux: null }), null);
  assert.equal(rangGes(d, territoireGes(d, "13")!).rang, 1);
  assert.equal(partsGes(territoireGes(d, "13")!)[0].secteur, 1);
});

test("à plat : chaque commune prend la valeur de son intercommunalité, anciennes communes comprises", () => {
  const v = communeValues("ges", terr)!;
  const contours = JSON.parse(readFileSync(new URL("../public/data/geo/communes.geojson", import.meta.url), "utf8")) as { features: { properties: { code_insee: string } }[] };
  const codes = contours.features.map((f) => f.properties.code_insee).filter((c) => !c.startsWith("976"));
  const vides = codes.filter((c) => !v.has(c));
  // restent les communes absorbées sans statut de commune déléguée : le contour existe, le code n'est plus publié
  assert.ok(vides.length < 100, `${vides.length} communes sans valeur`);
  assert.equal(classify("ges", v, terr)!.colors.length, 6);
  const r = epciParCommune(d).get("69123")!;
  const l = lectureCommune("ges", terr, "69123", { lon: 4.8, lat: 45.7 })!;
  assert.ok(l.lignes[0].startsWith(r[1]));
});

test("les tonnes se lisent sans faute d'accord", () => {
  assert.equal(fmtTonnes(22_406_400), "22,4 millions de tonnes");
  assert.equal(fmtTonnes(1_960_000), "2 millions de tonnes");
  assert.equal(fmtTonnes(1_200_000), "1,2 million de tonnes");
  assert.match(fmtTonnes(211_400), /^211\s000 tonnes$/);
});
