// Puits et nappes nommées : bilans, palettes, fiches et places (src/lib/nappesNommees.ts, volumes.ts, releves.ts)
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { bilanNappes } from "../scripts/build_carte.mjs";
import { nomCourt, palier, type Masses } from "../src/lib/nappesNommees.ts";
import { NAPPES_CREUX, NAPPES_EAU, NAPPES_SOL, genreNappe, renduNappe } from "../src/lib/papier.ts";
import { cleMasse, lireCleMasse, nappesDessous, pointsMasse, releveDepuisParam, releveVersParam, trouver } from "../src/lib/releves.ts";
import { anneaux } from "../src/lib/volumes.ts";

const fichier = (f: string) => readFileSync(new URL(`../${f}`, import.meta.url), "utf8");
const colonnes = ["code", "nom", "nno3_moy", "ades_moy", "npfas_moy", "masses"];
const tableau = { columns: colonnes, rows: [["a", "Vic · Craie", 60, 0, null, "X1"], ["b", "Bar", 10, null, null, "X1 X2"], ["c", "Pau", 20, null, null, "X1"], ["d", "Gap", 30, null, null, "X1"], ["e", "Sète", 5, null, null, ""]] };

test("bilan : médiane des points de la nappe, rien sous trois points", () => {
  const { v } = bilanNappes(tableau, { source: "s", v: { X1: ["Craie", 2, 48, 10], X2: ["Sables", 3, 47, 5], X3: ["Vide", 3, 46, 5] } }) as unknown as Masses;
  assert.deepEqual(v.X1[4].nno3, [25, 4, 1]);
  assert.deepEqual(v.X2[4].nno3, [null, 1, 0]);
  assert.deepEqual(v.X3[4], {});
  assert.throws(() => bilanNappes({ columns: ["code"], rows: [] }, { v: {} }));
});

test("palettes : les mêmes couleurs dans les images et dans la carte", () => {
  const [puits, masses] = [fichier("scripts/rendus/puits.py"), fichier("scripts/rendus/masses.py")];
  for (const t of ["papier", "sombre"] as const) {
    assert.ok(puits.includes(`"${t}": [${NAPPES_EAU[t].map((c) => `"${c}"`).join(", ")}]`), t);
    assert.ok(masses.includes(`"${t}": "${NAPPES_SOL[t]}"`), t);
    assert.equal(NAPPES_EAU[t].length, NAPPES_CREUX.seuils.nno3.length + 1);
  }
  assert.equal(palier("nno3", 0), 0);
  assert.equal(palier("nno3", 50), 9);
});

test("rendus : un dossier par carte et par polluant, en clair et en foncé", () => {
  assert.equal(renduNappe("npfas", "puits"), "puits-pfas");
  assert.equal(genreNappe("masses-no3"), "masses");
  assert.equal(genreNappe("rivieres-no3"), null);
  for (const g of ["nappes", "puits", "masses"] as const)
    for (const k of ["nno3", "ades", "npfas"] as const)
      for (const s of ["", "-sombre"]) assert.ok(existsSync(new URL(`../public/data/rendus/${renduNappe(k, g)}${s}/6/32/22.webp`, import.meta.url)), `${g} ${k}${s}`);
});

test("fiche d'une nappe : lien, place, points et nappes du dessous", () => {
  const cle = cleMasse("HG207", 49.1234, 3.6);
  assert.deepEqual(lireCleMasse(cle), { code: "HG207", lat: 49.123, lon: 3.6 });
  assert.deepEqual(lireCleMasse("HG207"), { code: "HG207", lat: null, lon: null });
  assert.deepEqual(releveDepuisParam(releveVersParam({ quoi: "masse", cle })), { quoi: "masse", cle });
  const masses: Masses = { source: "", updated: null, v: { HG207: ["Craie", 4, 49, 30, {}] } };
  const ici = (c: string) => trouver({ quoi: "masse", cle: c }, { terr: {}, eaux: null, masses });
  assert.deepEqual([ici(cle)?.lon, ici("HG207")?.lon, ici("Z")], [3.6, 4, null]);
  assert.deepEqual(pointsMasse(tableau, "X1", "nno3").map((p) => [p.cle, p.nom, p.moy]), [["a", "Vic", 60], ["d", "Gap", 30], ["c", "Pau", 20], ["b", "Bar", 10]]);
  const carre = (code: string, horizon: number, x: number) => ({ type: "Feature" as const, properties: { code, nom: code, horizon }, geometry: { type: "Polygon" as const, coordinates: [[[x, 0], [x + 2, 0], [x + 2, 2], [x, 2], [x, 0]]] } });
  assert.deepEqual(nappesDessous({ type: "FeatureCollection", features: [carre("bas", 3, 0), carre("haut", 2, 1), carre("loin", 2, 5)] }, 1.5, 1).map((n) => n.code), ["haut", "bas"]);
});

test("noms : coupés à un mot entier", () => {
  assert.equal(nomCourt("Craie de Champagne nord"), "Craie de Champagne nord");
  const n = nomCourt("Alluvions de la Garonne aval, entre Langon et la confluence avec la Dordogne");
  assert.ok(n.length <= 45 && n.endsWith("…") && !/ (la|et|de)…$/.test(n), n);
});

test("puits à la même place : chacun la sienne, sans se toucher", () => {
  for (const n of [1, 2, 7, 29]) {
    const p = anneaux(n, 2.6);
    assert.equal(p.length, n);
    for (const [i, a] of p.entries()) for (const b of p.slice(i + 1)) assert.ok(Math.hypot(a[0] - b[0], a[1] - b[1]) > 2.44, `${n}`);
  }
});
