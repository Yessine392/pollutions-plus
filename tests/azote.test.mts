import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { type Azote, NIVEAU_MAX, aDessiner, acidite, classe, disques, dose, evolution, kg, largeur, lichens, lireLichen, niveauPour, placeDisque, rayon, sommetsAzote, teinteClasse, teinteDisque } from "../src/lib/azote.ts";
import { releveDepuisParam, releveVersParam, trouver } from "../src/lib/releves.ts";
import { MARGE, planche, rosette } from "../src/lib/thalle.ts";

const d = JSON.parse(readFileSync(new URL("../public/data/azote.json", import.meta.url), "utf8")) as Azote;
const b = lichens(d);
const PAYS = [-6, 41, 10, 52] as const;

test("regrouper les mailles garde la dose moyenne du pays", () => {
  for (const liste of [...b.groupes, [...b.mailles.values()]]) {
    const km2 = liste.reduce((s, l) => s + l.km2, 0);
    const moy = liste.reduce((s, l) => s + dose(l) * l.km2, 0) / km2;
    assert.ok(Math.abs(moy - d.milieux[0]) < 0.3, `${moy} pour ${d.milieux[0]}`);
    assert.ok(km2 > 0.97 * d.bois);
  }
});

test("la surface d'un lichen suit la dose, un disque vaut un kilo", () => {
  assert.ok(Math.abs(rayon(20) ** 2 / rayon(10) ** 2 - 2) < 1e-9);
  assert.deepEqual(disques({ nh: 9, no: 3 }), { n: 12, no: 3 });
  assert.equal(disques({ nh: 0.1, no: 0.1 }).n, 1);
  // aucun disque hors du lichen, et les plus gros lichens tiennent dans leur case
  for (const n of [1, 5, 12, 30]) for (let k = 0; k < n; k++) assert.ok(Math.hypot(...placeDisque(k, n, 1)) < 0.8);
  assert.ok(rayon(Math.max(...[...b.mailles.values()].map(dose))) < 0.55);
});

test("en approchant, les lichens se resserrent sans jamais disparaître", () => {
  let avant = 0;
  for (let z = 4; z <= 17; z += 0.25) {
    const n = niveauPour(z);
    assert.ok(n >= avant && n <= NIVEAU_MAX);
    avant = n;
    const px = (largeur(n) / 3600) * 512 * 2 ** z;
    if (z >= 5 && z <= 16) assert.ok(px >= 20 && px < 200, `${px} px au zoom ${z}`);
  }
  // au zoom 14, une vue de Compiègne en montre encore
  const pres = aDessiner(b, niveauPour(14), [2.85, 49.36, 2.93, 49.4]);
  assert.ok(pres.length > 3);
  assert.equal(new Set(pres.map((p) => p.l.cle)).size <= 4, true);
  assert.ok(aDessiner(b, 0, PAYS).length > 150);
});

test("chaque lichen connaît son département, les premiers ont le leur", () => {
  const l = b.parCle.get("m,28,493")!; // forêt de Compiègne
  assert.equal(d.departements[l.dep].code, "60");
  const s = sommetsAzote(d, b, 8);
  assert.ok(s.length >= 6);
  for (const { dep, l } of s) assert.equal(d.departements[l.dep], dep);
  const v = d.departements.map(dose);
  assert.ok(v.every((x, k) => !k || x <= v[k - 1] + 0.11));
});

test("les seuils et l'évolution se lisent juste", () => {
  assert.deepEqual([9.9, 10, 14.9, 15].map((v) => classe(v)), [0, 1, 1, 2]);
  assert.ok(Math.abs(evolution([10, 10, 10, 7, 5, 5, 5]) + 0.5) < 1e-9);
  assert.ok(Math.abs(acidite({ nh: [14], no: [0], so: [16] })[0] - 2000) < 1e-9);
  assert.ok(evolution(d.serie.no) < evolution(d.serie.nh));
  assert.equal(kg(4.26), "4,3");
  assert.equal(kg(12.6), "13");
  assert.match(lireLichen({ ...b.groupes[0][0], nh: 9, no: 3 }), /^12 kg d'azote par hectare, dont 75 % venus de l'ammoniac/);
});

test("les couleurs se distinguent dans les quatre palettes", () => {
  const ecart = (x: number[], y: number[]) => Math.hypot(...x.map((v, k) => v - y[k]));
  for (const clair of [true, false])
    for (const cvd of [true, false]) {
      const c = [0, 1, 2].map((k) => teinteClasse(k, clair, cvd));
      assert.ok(ecart(c[0], c[1]) > 0.3 && ecart(c[1], c[2]) > 0.2 && ecart(c[0], c[2]) > 0.3);
      const [nh, no] = [teinteDisque("nh", clair, cvd), teinteDisque("no", clair, cvd)];
      assert.ok(ecart(nh, no) > 0.35);
      for (const x of c) assert.ok(ecart(x, nh) > 0.25 && ecart(x, no) > 0.25);
    }
});

test("la rosette tient dans sa vignette et se reproduit à l'identique", () => {
  const n = 64;
  const { z } = rosette(3.5, 1, n);
  const plein = z.filter((v) => v > -1).length;
  assert.ok(plein > 0.4 * n * n && plein < 0.85 * n * n);
  for (let k = 0; k < n; k++) assert.ok(z[k] <= -1 && z[k * n] <= -1);
  assert.deepEqual(rosette(3.5, 1, n).z, z);
  assert.ok(MARGE > 1);
  const p = planche(16);
  assert.equal(p.data.length, p.w * p.h * 4);
});

test("la fiche d'un lichen se retrouve par son adresse", () => {
  const r = { quoi: "azote", cle: "m,28,493" } as const;
  assert.deepEqual(releveDepuisParam(releveVersParam(r)), r);
  assert.equal(trouver(r, { terr: {}, eaux: null, azote: { d, lichens: b } })!.nom, "Oise");
  assert.equal(trouver({ quoi: "azote", cle: "g0,99,99" }, { terr: {}, eaux: null, azote: { d, lichens: b } }), null);
  assert.equal(trouver(r, { terr: {}, eaux: null }), null);
});
