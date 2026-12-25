import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { sourcesCarte } from "../src/lib/creditsCarte.ts";
import { releveDepuisParam, trouver } from "../src/lib/releves.ts";
import { type Registre, type RejetsEau, ajoutLisible, creuser, creuxEn, estUsine, ligneEau, rayonPoids, serrer, sitesPoids, teinteAjout, tuyauxGeoJSON, usinesDepuisParam } from "../src/lib/usines.ts";

const lire = (f: string) => JSON.parse(readFileSync(new URL(`../public/data/${f}`, import.meta.url), "utf8"));
const indus = lire("industrie.json") as Registre;
const eau = lire("rejets_eau.json") as RejetsEau;

test("poids : ni élevage, ni décharge, ni station d'épuration ; le volume suit les tonnes", () => {
  assert.ok(!estUsine("Élevage intensif de volailles") && !estUsine("Décharges") && !estUsine("Installations de traitement des eaux urbaines résiduaires"));
  assert.ok(estUsine("Raffineries de pétrole"));
  const s = sitesPoids(indus);
  assert.ok(s.length > 300 && s.every((u) => u.total > 0 && u.lat > 41));
  assert.ok(Math.abs(rayonPoids(4000) / rayonPoids(500) - 2) < 1e-9);
});

test("poids : une fois écartés, ils ne se chevauchent presque plus et restent près de leur place", () => {
  const l = Array.from({ length: 12 }, (_, i) => ({ x: 100, y: 100, r: 4 + (i % 3) }));
  const p = serrer(l);
  for (let i = 0; i < p.length; i++) {
    assert.ok(Math.hypot(p[i].x - 100, p[i].y - 100) < 45);
    for (let j = 0; j < i; j++) assert.ok(Math.hypot(p[i].x - p[j].x, p[i].y - p[j].y) > (p[i].r + p[j].r) * 0.85);
  }
  assert.deepEqual(serrer(l), p);
});

test("tapis : il s'enfonce sous une grosse usine et reste plat loin d'elle", () => {
  const c = creuser([{ id: "1", nom: "", commune: "", lon: 2.4, lat: 46.6, t: [9000, 0, 0, 0, 0], total: 9000 }], [0.48, 0.33, 0.53, 0.38], 64);
  const x = (2.4 + 180) / 360;
  const y = 0.5 - Math.log(Math.tan(Math.PI / 4 + (46.6 * Math.PI) / 360)) / (2 * Math.PI);
  assert.ok(creuxEn(c, x, y) > 0.8);
  assert.equal(creuxEn(c, 0.485, 0.335), 0);
});

test("vannes : chaque usine figure au registre, le cumul comprend son propre rejet", () => {
  const ids = new Set(indus.rows.map((r) => r[0]));
  const s = eau.rows.map((_, i) => ligneEau(eau, i));
  assert.ok(s.every((u) => ids.has(u.id) && u.t >= eau.seuil_t && u.cumul >= u.t));
  assert.equal(s.reduce((a, u) => a + u.t, 0), eau.total_t);
  assert.ok(s.every((u) => !/assainissement/i.test(u.nom)));
  assert.ok(tuyauxGeoJSON(eau).features.length > 0);
  assert.notEqual(teinteAjout(null), teinteAjout(0.01));
  assert.equal(ajoutLisible(66), "plus de 6 mg/L");
});

test("lien vers une fiche, crédits et images", () => {
  const id = String(eau.rows[0][0]);
  assert.equal(trouver(releveDepuisParam(`usine:${id}`)!, { terr: {}, eaux: null, indus })?.nom, eau.rows[0][1]);
  assert.equal(usinesDepuisParam("autre"), null);
  const vue = { modes: ["industrie"], sat: false, atmo: false, waterKey: "pfas", nappes: false, trace: null, terrKey: "pesticides", sols: true, datacenters: true, seveso: true, accidents: true, plastique: true, parcs: false, relief: false } as Parameters<typeof sourcesCarte>[0];
  assert.deepEqual(sourcesCarte({ ...vue, usines: "vannes" }), ["industrie", "reseau", "contours"]);
  assert.deepEqual(sourcesCarte({ ...vue, usines: "poids" }), ["industrie", "contours"]);
  for (const t of ["", "-sombre"]) assert.ok(existsSync(new URL(`../public/data/rendus/objets-usines${t}.webp`, import.meta.url)));
});
