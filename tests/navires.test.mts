// Pollution des navires : lecture du fichier, filet et fiche : npm test
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { filetLoin, filetPres, rayonCorde } from "../src/lib/filet.ts";
import { type NaviresData, centreMaille, cleMaille, couleursNavires, densite, km2, mailleEn, nomMaille, rang, teinteNavires, total, tropBas } from "../src/lib/navires.ts";
import { releveDepuisParam, trouver } from "../src/lib/releves.ts";
import { encresTerritoire, legend, paliersAPlat } from "../src/lib/territoire.ts";

const d: NaviresData = JSON.parse(readFileSync(new URL("../public/data/navires.json", import.meta.url), "utf8"));

test("les totaux par mer sont la somme des mailles, à la bordure près", () => {
  for (const [k, c] of [["nox", 4], ["sox", 5]] as const) {
    const s = d.rows.reduce((t, r) => t + r[c] * r[2], 0);
    // les mailles surtout hors de nos eaux comptent dans le total sans être dessinées
    assert.ok(s < total(d, k) && s > total(d, k) * 0.94, `${k} : ${s} contre ${total(d, k)}`);
    assert.equal(d.serie[k].length, 3);
    for (const m of d.serie[k]) assert.equal(m.length, d.annees.length);
  }
  assert.equal(d.annees.at(-1), d.annee);
});

test("le filet garde les tonnes quand il se desserre", () => {
  const moyenne = d.rows.reduce((s, r) => s + r[4], 0) / d.rows.reduce((s, r) => s + km2(r[1]), 0);
  for (const pas of [1, 2]) {
    const { noeuds, cordes } = filetLoin(d, pas);
    const m = noeuds.reduce((s, n) => s + n.v, 0) / noeuds.length;
    assert.ok(Math.abs(m / moyenne - 1) < 0.12, `pas ${pas} : ${m} contre ${moyenne}`);
    for (const [a, b] of cordes) assert.ok(a !== b && noeuds[a] && noeuds[b]);
  }
});

test("de près, chaque maille de l'inventaire a son nœud, à sa valeur", () => {
  const { noeuds, cordes } = filetPres(d);
  d.rows.forEach((r, i) => assert.equal(noeuds[i].v, densite(r)));
  assert.ok(cordes.length > 3 * d.rows.length);
  for (const [a, b] of cordes) assert.ok(noeuds[a] && noeuds[b]);
});

test("la section d'une corde suit la quantité, entre son plancher et son plafond", () => {
  assert.ok(Math.abs((rayonCorde(8) / rayonCorde(2)) ** 2 - 4) < 1e-9);
  assert.equal(rayonCorde(0), rayonCorde(0.1));
  assert.equal(rayonCorde(20), rayonCorde(36));
});

test("un clic en mer retrouve sa maille, et la fiche son lien", () => {
  const i = mailleEn(d, 0.15, 49.45);
  assert.equal(nomMaille(d.rows[i]), "Devant Le Havre");
  assert.equal(mailleEn(d, 2.35, 48.85), -1);
  const cle = cleMaille(d.rows[i]);
  assert.deepEqual(releveDepuisParam(`navires:${cle}`), { quoi: "navires", cle });
  const [lon, lat] = centreMaille(d.rows[i]);
  assert.deepEqual(trouver({ quoi: "navires", cle }, { terr: { navires: d }, eaux: null }), { nom: "Devant Le Havre", lon, lat, ligne: i });
  assert.equal(trouver({ quoi: "navires", cle: "0_0" }, { terr: { navires: d }, eaux: null }), null);
  assert.ok(rang(d, i) > 0.99);
  const noms = new Set(d.rows.map(nomMaille));
  assert.ok(noms.has("À 41 km d'Ouessant") && ![...noms].some((n) => /de Le |de Les |de [AO]/.test(n)));
});

test("la mise en garde ne vise que les abords de Marseille", () => {
  assert.ok(tropBas(d.rows[mailleEn(d, 5.32, 43.27)]));
  assert.ok(!tropBas(d.rows[mailleEn(d, 4.95, 43.35)]));
});

test("légende, version à plat et cordes partagent la même échelle", () => {
  for (const papier of [true, false]) {
    encresTerritoire(papier);
    const c = couleursNavires(papier);
    assert.deepEqual(paliersAPlat("navires", {})!.map((p) => p.couleur), c);
    assert.deepEqual(legend("navires", null).map((l) => l.color).reverse(), c);
    const clarte = [0.05, 0.3, 1, 4, 15].map((v) => teinteNavires(v, papier).reduce((s, x) => s + x, 0));
    for (let i = 1; i < 5; i++) assert.ok(papier ? clarte[i] < clarte[i - 1] : clarte[i] > clarte[i - 1] * 0.95);
  }
});
