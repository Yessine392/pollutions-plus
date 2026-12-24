import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { mercX, mercY } from "../src/lib/flowLayer.ts";
import { BRIQUES, ENCRES, bulleGoutte, bullePile, lueur } from "../src/lib/cinqTeintes.ts";
import { type CartonRendu, cache, lireSols, parCases, trouLoin, vueBriques, vueBuvard, vueCarton } from "../src/lib/cinqVues.ts";
import { MOTIFS, motif, rouille } from "../src/lib/matieres.ts";
import type { PlastiqueData } from "../src/lib/plastique.ts";
import type { LumData } from "../src/lib/territoire.ts";
import { FLOTTANTS } from "../src/lib/volumeLayer.ts";
import { TRAME, finesse, grosseur, tisser } from "../src/lib/tissuLayer.ts";

const lire = (f: string) => JSON.parse(readFileSync(new URL(`../public/data/${f}`, import.meta.url), "utf8"));
const sols = lire("sols.json");
const plastique = lire("plastique.json") as PlastiqueData;
const lumiere = lire("lumiere.json") as LumData;
const carton = lire("rendus/carton.json") as CartonRendu;

test("rouille : la couverture suit la densité, et chaque motif existe dans la planche", () => {
  assert.equal(rouille(0), 0);
  assert.equal(rouille(1), 0.34);
  assert.equal(rouille(100), 1);
  let avant = 0;
  for (const d of [0.05, 0.2, 0.7, 2, 5, 15, 29]) {
    assert.ok(rouille(d) > avant);
    avant = rouille(d);
  }
  assert.equal(motif(0), 0);
  assert.equal(motif(0.001), 1); // un seul ancien site se voit
  assert.equal(motif(100), MOTIFS.length - 1);
});

test("carton : la surface du cache est la part de lumière disparue", () => {
  assert.equal(cache(10, 10), 0);
  assert.equal(cache(10, 12), 0);
  assert.ok(Math.abs(cache(10, 2.5) ** 2 - 0.75) < 1e-9);
  assert.deepEqual([0, 1, 2, 4].map(lueur), ["eteinte", "allumee", "rallumee", "allumee"]);
});

test("carton : un trou par commune mesurée, et le trou écarté rend sa vraie commune", () => {
  const [lot] = vueCarton(lumiere, carton).lots(0);
  assert.ok(lot.donnees.length / FLOTTANTS > 34_000);
  assert.ok(lot.donnees.every(Number.isFinite));
  // Gentilly, serrée par Paris, est la plus écartée
  const [lon, lat, , dlon = 0, dlat = 0] = carton.v["94037"];
  assert.ok(Math.hypot(dlon, dlat) > 1000);
  const t = trouLoin(carton, lumiere, lon / 1e3 + dlon / 1e4, lat / 1e3 + dlat / 1e4);
  assert.equal(t?.code, "94037");
  assert.ok(Math.abs(t!.lon - lon / 1e3) < 1e-9);
  assert.equal(trouLoin(carton, lumiere, -20, 47), null);
});

test("buvard : de loin comme de près, chaque site nommé est dans une goutte et une seule", () => {
  const nommes = lireSols(sols).filter((s) => s.pols.some(Boolean)).length;
  const vue = vueBuvard(sols, () => "");
  let gouttes = 0;
  for (const n of [0, 2, 5]) {
    const lot = vue.lots(n)[1];
    const cles = lot.cles as { sites: number[]; parts: number[] }[];
    assert.equal(new Set(cles.flatMap((c) => c.sites)).size, nommes);
    assert.equal(cles.reduce((s, c) => s + c.sites.length, 0), nommes);
    assert.ok(cles.length > gouttes); // elles se séparent en approchant
    gouttes = cles.length;
    // les limites des anneaux montent jusqu'à 1
    for (let i = 0; i < lot.donnees.length; i += FLOTTANTS) {
      const l = [...lot.donnees.slice(i + 8, i + 14), 1];
      assert.ok(l.every((v, k) => v >= 0 && v <= 1 + 1e-9 && (!k || v >= l[k - 1] - 1e-9)));
    }
  }
});

test("buvard : un site seul s'ouvre, un groupe s'approche, un groupe au même endroit s'ouvre", () => {
  const vue = vueBuvard(sols, () => "");
  const cle = (sites: number[], exact: boolean) => ({ sites, exact, parts: [], lieu: [2, 48] });
  assert.ok("site" in vue.viser!(cle([0], false))!);
  assert.ok("groupe" in vue.viser!(cle([0, 1], false))!);
  assert.ok("site" in vue.viser!(cle([0, 1], true))!);
});

test("briques : une par site et une par accident, à tous les niveaux", () => {
  const i = plastique.columns.indexOf("accidents");
  const attendu = plastique.rows.length + plastique.rows.reduce((s, r) => s + Number(r[i]), 0);
  const vue = vueBriques(plastique, () => "");
  for (const n of [0, 3, 5]) assert.equal(vue.lots(n)[0].donnees.length / FLOTTANTS, attendu);
});

test("les cases du près prolongent celles du rendu", () => {
  const p = (lon: number, lat: number, i: number) => ({ i, lon, lat, x: mercX(lon), y: mercY(lat) });
  const l = parCases([p(2.35, 48.85, 0), p(2.3501, 48.8501, 1), p(5.4, 43.3, 2)], { forme: "carre", largeur: 8 });
  assert.deepEqual(l.map((c) => c.membres.map((m) => m.i)), [[0, 1], [2]]);
  const r = lire("rendus/briques.json").rows as [number[], number][];
  const metro = plastique.rows.filter((x) => Number(x[plastique.columns.indexOf("lat")]) > 41).length;
  assert.ok(Math.abs(r.reduce((s, [c]) => s + c.reduce((a, b) => a + b, 0), 0) - metro) <= metro * 0.05);
});

test("étoffe : un fil large prend la moyenne de ce qu'il couvre, l'absence d'analyse reste une absence", () => {
  // quatre communes de deux cases sur deux, puis du vide
  const ids = new Uint32Array(32);
  for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) ids[y * 8 + x] = 1001 + (x >> 1) + 2 * (y >> 1);
  const e = tisser(ids, 8, 4, new Map([["01001", 900], ["01002", 225]]), new Map([["01001", 1]]), 2);
  assert.deepEqual(e.niveaux.map((n) => [n.large, n.haut]), [[8, 4], [4, 2], [2, 1]]);
  const [fin, moyen, gros] = e.niveaux.map((n) => n.octets);
  assert.deepEqual([...fin.slice(0, 2)], [255, 255]);
  assert.deepEqual([...fin.slice(4, 6)], [128, 0]); // moitié moins gros, pas d'analyse
  assert.deepEqual([...fin.slice(8, 10)], [0, 0]); // hors du pays
  assert.deepEqual([...moyen.slice(0, 2)], [255, 255]);
  assert.equal(gros[0], 1 + Math.round(254 * grosseur((900 + 225) / 4, 900)));
  assert.equal(gros[1], 255); // la moyenne des seules analyses
});

test("étoffe : les fils se resserrent en approchant, le quadrillage se réduit cinq fois", () => {
  const px = (z: number) => (512 * 2 ** z) / 27_580;
  let avant = -1;
  for (let z = 5; z <= 14; z += 0.5) {
    const f = finesse(z, px(z));
    assert.ok(f >= avant);
    avant = f;
    const large = (18 * px(z)) / 2 ** Math.floor(f);
    if (f > 0) assert.ok(large >= 10 && large < 50, `${z} : ${large}`);
  }
  assert.equal(TRAME.large % 32, 0);
  assert.equal(TRAME.haut % 32, 0);
});

test("bulles : accords, comptes et textes échappés", () => {
  const parts = ENCRES.map((_, k) => (k === 0 ? 2 : 0));
  assert.match(bulleGoutte({ sites: 3, parts, titre: "<b>", theme: "papier", separable: true }), /&#60;b&#62;[^]*Métaux : <b>2<\/b> sites[^]*approcher/);
  assert.match(bulleGoutte({ sites: 1, parts: ENCRES.map(() => 0), titre: "x", theme: "sombre", separable: false }), /Aucun polluant nommé[^]*satellite/);
  assert.match(bullePile({ parts: [1, 0, 0, 0], accidents: 0, commune: "Lyon", theme: "papier" }), /1 site du plastique[^]*à Lyon/);
  assert.equal(Object.keys(BRIQUES).length, 5);
});

test("chaque rendu a ses tuiles claires et foncées", () => {
  for (const r of ["rouille", "carton", "buvard", "briques"]) for (const s of ["", "-sombre"]) assert.ok(existsSync(new URL(`../public/data/rendus/${r}${s}/5/16/11.webp`, import.meta.url)), r + s);
  for (const f of ["tissu.webp", "tole.webp", "tole-sombre.webp"]) assert.ok(existsSync(new URL(`../public/data/rendus/${f}`, import.meta.url)), f);
});
