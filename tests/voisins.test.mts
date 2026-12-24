// La France et ses voisins : la grille du site est celle du script, et les phrases de la page disent ce que disent les données.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { type Voisins, UE_2030, comptes, cssDepot, deplier, deprojeter, filtreSous, finesse, part, projeter, villeProche } from "../src/lib/voisins.ts";

const lire = (f: string) => JSON.parse(readFileSync(new URL(`../public/data/${f}.json`, import.meta.url), "utf8"));
const d = lire("voisins") as Voisins;
const tamis = [...d.niveaux, ...(lire("voisins-fin") as Voisins).niveaux].map(deplier);

test("projection : aller et retour au même endroit", () => {
  for (const [lon, lat] of [[2.35, 48.86], [-9, 43], [18, 40], [4, 46.5], [-5, 58]]) {
    const [a, b] = deprojeter(...projeter(lon, lat));
    assert.ok(Math.abs(a - lon) < 1e-9 && Math.abs(b - lat) < 1e-9);
  }
});

test("chaque filtre se retrouve sous son propre centre, à toutes les finesses", () => {
  assert.deepEqual(tamis.map((t) => t.r), [30, 15, 7.5, 3.75]);
  for (const t of tamis) for (const f of t.filtres) assert.equal(filtreSous(t, f.lon, f.lat), f);
});

test("les villes tombent dans le bon pays", () => {
  const cas: [number, number, string][] = [[2.35, 48.86, "FR"], [9.19, 45.46, "IT"], [-3.7, 40.42, "ES"], [13.4, 52.5, "DE"], [-0.12, 51.5, "UK"], [7.44, 46.95, "CH"], [4.35, 50.85, "BE"], [6.13, 49.61, "LU"]];
  for (const [lon, lat, id] of cas) assert.equal(d.pays[filtreSous(tamis[1], lon, lat)!.pays].id, id);
  assert.equal(filtreSous(tamis[0], 5, 41), null);
  assert.equal(villeProche(d.villes, { lon: 9.2, lat: 45.5 })?.nom, "Milan");
});

test("les titres de la page restent vrais", () => {
  const [france, ...autres] = d.pays;
  const italie = d.pays.find((p) => p.id === "IT")!;
  const peloton = autres.filter((p) => p !== italie);
  assert.ok(peloton.every((p) => Math.abs(p.moy - france.moy) <= d.ecart[1]), "hors Italie, l'écart tient dans celui de deux versions du calcul");
  assert.ok(italie.moy > 1.3 * Math.max(...peloton.map((p) => p.moy)), "l'Italie est loin derrière");
  assert.ok(italie.med! > Math.max(...peloton.map((p) => p.med ?? 0)), "et les stations le confirment");
  const mieux = (k: "mer" | "lac") => autres.filter((p) => p[k] && part(p[k])! > part(france[k])!).length;
  assert.ok(mieux("mer") >= 3 && mieux("lac") >= 3, "la France est en retard pour la baignade");
  const c = comptes(tamis[0], d.pays.indexOf(italie), UE_2030);
  assert.ok(c.audessus > c.total / 2);
});

test("finesse : suit le zoom, sans dépasser ce qui est chargé", () => {
  assert.deepEqual([4, 5.7, 7, 9].map((z) => finesse(z, 4)), [0, 1, 2, 3]);
  assert.equal(finesse(9, 2), 1);
});

test("teinte : du papier clair au noir", () => {
  assert.equal(cssDepot(3), "rgb(244,236,219)");
  assert.equal(cssDepot(10), "rgb(173,116,64)");
  assert.equal(cssDepot(40), "rgb(21,16,15)");
});
