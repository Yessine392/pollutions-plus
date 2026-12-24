// Décharges et incinérateurs de la vue Industrie : npm test
import assert from "node:assert/strict";
import { sourcesCarte } from "../src/lib/creditsCarte.ts";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { sitesIndustriels } from "../scripts/autour.mjs";
import { deplier, indexer } from "../src/lib/colonnes.ts";
import { DECHETS, dechetsGeoJSON, dechetsHtml, ligneDechets, methaneDe, parPeriode, quantite, terrasses, type DechetsData } from "../src/lib/dechets.ts";
import { releveDepuisParam, trouver } from "../src/lib/releves.ts";

const lire = (f: string) => JSON.parse(readFileSync(new URL(`../public/data/${f}`, import.meta.url), "utf8"));
const d = lire("dechets.json") as DechetsData;
const sites = d.rows.map((_, i) => ligneDechets(d, i));

test("une butte : le volume de chaque couche suit sa quantité, et les couches s'empilent sans trou", () => {
  const c = [300, 0, 100, 600];
  const t = terrasses(c);
  assert.deepEqual(t.map((x) => x.periode), [0, 2, 3]);
  const v = t.map((x) => x.r ** 2 * x.h);
  assert.ok(Math.abs(v[0] / v[1] - 3) < 1e-9 && Math.abs(v[2] / v[0] - 2) < 1e-9);
  for (let i = 1; i < t.length; i++) assert.ok(Math.abs(t[i].bas - t[i - 1].bas - t[i - 1].h) < 1e-9 && t[i].r < t[i - 1].r);
});

test("chaque site a une quantité à montrer, une série par année et un identifiant unique", () => {
  assert.equal(new Set(sites.map((s) => s.id)).size, sites.length);
  for (const s of sites) {
    assert.ok(quantite(d, s) > 0, s.nom);
    assert.equal((s.sorte === "d" ? s.ch4 : s.co2)!.length, d.annees.length);
  }
  assert.equal(d.periodes[3][1], d.annee);
});

test("sous le seuil n'est ni zéro ni l'absence de déclaration", () => {
  assert.equal(methaneDe(d, 0), "moins de 100 tonnes de méthane");
  assert.equal(methaneDe(d, null), "pas de méthane déclaré");
  assert.match(methaneDe(d, 1350), /^1\s350 tonnes de méthane$/);
});

test("l'image dessine tous les sites de métropole, et chaque silhouette visible se retrouve au survol", () => {
  const { annee, rows } = lire("rendus/dechets.json") as { annee: number; rows: [string, number[]][] };
  assert.equal(annee, d.annee);
  assert.deepEqual(new Set(rows.map((r) => r[0])), new Set(sites.filter((s) => s.lat > 41).map((s) => s.id)));
  const contours = rows.map((r) => deplier(r[1]));
  const col = indexer(contours);
  // une cheminée peut cacher en partie la butte placée derrière elle
  const trouves = contours.filter((c, i) => c.some((_, k) => k % 2 === 0 && col.trouver((c[k] + (c.reduce((a, b, j) => (j % 2 ? a : a + b), 0) / c.length) * 2) / 2, (c[k + 1] + (c.reduce((a, b, j) => (j % 2 ? a + b : a), 0) / c.length) * 2) / 2) === i));
  assert.ok(trouves.length / contours.length > 0.97, `${trouves.length}/${contours.length}`);
});

test("l'image et le dessin en direct gardent les mêmes couleurs", () => {
  const py = readFileSync(new URL("../scripts/rendus/dechets.py", import.meta.url), "utf8");
  const paires = [...py.match(/^COUCHES = .*$/m)![0].matchAll(/teinte\("(#\w+)", "(#\w+)"\)/g)];
  assert.deepEqual(DECHETS.couches, { papier: paires.map((p) => p[1]), sombre: paires.map((p) => p[2]) });
  assert.match(py, new RegExp(`^CORPS.* = teinte\\("${DECHETS.corps.papier}", "${DECHETS.corps.sombre}"\\)`, "m"));
});

test("à plat : la surface d'un disque suit la quantité, chaque sorte sur sa propre échelle", () => {
  const { features } = dechetsGeoJSON(d);
  for (const sorte of ["d", "i"]) assert.equal(Math.max(...features.filter((f) => f.properties!.sorte === sorte).map((f) => f.properties!.t)), 1);
});

test("fiche : un site se retrouve par son lien, sa bulle dit ce qu'il est", () => {
  const i = sites.findIndex((s) => s.sorte === "i");
  const s = sites[i];
  const r = releveDepuisParam(`dechets:${s.id}`)!;
  assert.deepEqual(trouver(r, { terr: { dechets: d }, eaux: null }), { nom: s.nom, lon: s.lon, lat: s.lat, ligne: i });
  assert.match(dechetsHtml(d, i), /Incinérateur · /);
  assert.ok(parPeriode(d, sites[0]).every((v) => v >= 0));
});

test("autour de chez moi : une décharge déjà listée pour ses rejets n'apparaît qu'une fois", () => {
  const T = (columns: string[], ...rows: unknown[][]) => ({ columns, rows });
  const l = sitesIndustriels({
    industrie: T(["id", "nom", "lon", "lat", "commune", "activite", "top"], ["1", "Site A", 5, 45, "Ici", "déchets", []]),
    dechets: T(["id", "sorte", "nom", "lon", "lat", "commune", "centre_commune"], ["1", "d", "Site A", 5, 45, "Ici", 0], ["2", "i", "Site B", 5, 45.1, "Ici", 0]),
  });
  assert.deepEqual(l.map((x) => [x[0], x.at(-1)]), [["Site A", ["d", "1"]], ["Site B", ["i", "2"]]]);
});

test("crédits : la carte des déchets ne cite que ses propres données", () => {
  const vue = { modes: ["industrie" as const], sat: false, atmo: false, waterKey: "no3", nappes: false, trace: null, terrKey: "radon" as const, sols: true, datacenters: false, seveso: true, accidents: true, plastique: true, parcs: false, relief: false };
  assert.deepEqual(sourcesCarte({ ...vue, dechets: true }), ["dechets", "contours"]);
  assert.ok(sourcesCarte(vue).includes("accidents"));
});
