// Ondes des antennes en cordes vibrantes : secteurs, disposition et fiche.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { DERNIER, LIMITE, PAS, ZONES, classe, cleEn, de, disposer, lireNiveau, niveauxEn, palier, secteurDe, type OndesData } from "../src/lib/cordes.ts";
import { releveDepuisParam, trouver } from "../src/lib/releves.ts";
import { legend, paliersAPlat } from "../src/lib/territoire.ts";

const lire = (f: string) => JSON.parse(readFileSync(new URL(`../public/data/${f}.json`, import.meta.url), "utf8"));
const d: OndesData = lire("ondes");
const contour = lire("geo/france").geometry.coordinates.map((p: number[][][]) => p[0]);

test("aucune mesure n'est perdue : chaque écart de cordes les reprend toutes", () => {
  const somme = d.rows.reduce((s, r) => s + r[2], 0);
  for (const k of PAS.keys()) {
    const cles = new Set(ZONES.flatMap((z) => disposer(d, z, k, contour).filter((v) => v.teinte >= 0).map((v) => v.cle)));
    assert.equal([...cles].reduce((s, c) => s + secteurDe(d, c)!.n, 0), somme, `écart ${PAS[k]} km`);
  }
});

test("à la limite légale la plus basse, une corde touche sa voisine", () => {
  const z = ZONES[0];
  const un = { ...d, rows: [[2.35, 48.85, 6, 6, LIMITE, 0]] as OndesData["rows"] };
  const v = disposer(un, z, 1, contour).filter((x) => x.teinte >= 0);
  assert.equal(v.length, 1);
  assert.equal(v[0].ecart, 1);
  assert.equal(v[0].cle, cleEn(2.35, 48.85, 1));
});

test("une corde sans mesure reste nue, sans écart", () => {
  const nues = disposer({ ...d, rows: [] }, ZONES[0], 0, contour);
  assert.ok(nues.length > 150);
  assert.ok(nues.every((v) => v.teinte === -1 && v.ecart === 0));
});

test("l'écart suit le zoom, sans jamais disparaître", () => {
  let avant = 0;
  for (let z = 3.5; z <= 13; z += 0.05) {
    const { bas, haut, t } = niveauxEn((512 * 2 ** z) / 27600);
    assert.ok(haut >= avant && bas <= haut && haut - bas <= 1 && t >= 0 && t <= 1);
    avant = haut;
  }
  assert.equal(avant, DERNIER);
});

test("la fiche d'un secteur s'ouvre par son lien, et les clés fausses sont refusées", () => {
  const cle = cleEn(4.85, 45.75, 1)!;
  const t = trouver({ quoi: "ondes", cle }, { terr: { ondes: d }, eaux: null })!;
  assert.equal(t.nom, "Lyon et ses environs");
  assert.ok(Math.hypot(t.lon - 4.85, t.lat - 45.75) < 0.5 && t.zoom! > 5 && t.zoom! < 9);
  assert.deepEqual(releveDepuisParam(`ondes:${cle}`), { quoi: "ondes", cle });
  for (const faux of ["", "fr_9_1_1", "xx_0_1_1", "fr_0_1", "fr_0_-90_-90"]) assert.equal(trouver({ quoi: "ondes", cle: faux }, { terr: { ondes: d }, eaux: null }), null);
  assert.equal(cleEn(10, 60, 0), null);
});

test("niveaux et classes se lisent sans précision inventée", () => {
  assert.equal(lireNiveau(0, 9), "moins de 1 V/m");
  assert.equal(lireNiveau(4, 9), "entre 4 et 5 V/m");
  assert.equal(lireNiveau(39.92, 9), "39,9 V/m");
  assert.equal(classe({ n: 4, n1: 4, max: 3, nc: 0 }), 0);
  assert.equal(classe({ n: 10, n1: 6, max: 3, nc: 0 }), 4);
  assert.deepEqual([0, 1, 3, 6, 28].map(palier), [0, 1, 2, 3, 4]);
  assert.deepEqual(["Le Mans", "Les Ulis", "Orléans", "Lyon"].map(de), ["du Mans", "des Ulis", "d'Orléans", "de Lyon"]);
  assert.equal(legend("ondes", null).length, paliersAPlat("ondes", {})!.length);
});
