// Cours d'eau du réseau détaillé : noms tirés des stations, découpage en cours d'eau, sélection.
import assert from "node:assert/strict";
import { test } from "node:test";
import { nomStation, reseauCarte } from "../scripts/build_carte.mjs";
import { coursDuReseau, coursParNom, coursRecherche, coursSelection, nomCours } from "../src/lib/cours.ts";
import { reseauPaths, type ReseauCarte } from "../src/lib/rivers.ts";

test("nomStation lit le cours d'eau dans le libellé Hub'Eau", () => {
  assert.equal(nomStation("La Loire A Orleans 2"), "Loire");
  assert.equal(nomStation("Le Ruisseau De Tauzie Au Niveau De Retjons"), "Ruisseau de Tauzie");
  assert.equal(nomStation("L'Avre À Moreuil (80)  Aval Caserne"), "Avre");
  assert.equal(nomStation("Rau De Rosiere À Gannay-Sur-Loire"), "Ruisseau de Rosiere");
  assert.equal(nomStation("La Somme Canalisée A Amiens"), "Somme");
  assert.equal(nomStation("Prise Dans Le Canal Edf"), null);
  assert.equal(nomStation(null), null);
});

// Un fleuve (A) de 3 tronçons ; à sa confluence, un affluent (B) plus fort en débit mais qui porte un
// autre nom : le fleuve suit quand même la branche « A », guidé par le nom des stations.
const enc = (pts: [number, number][]) => {
  const out: number[] = [];
  let x = 0;
  let y = 0;
  for (const [lx, ly] of pts) {
    const qx = Math.round(lx * 1e4);
    const qy = Math.round(ly * 1e4);
    out.push(qx - x, qy - y);
    x = qx;
    y = qy;
  }
  return out;
};
const reseau = {
  source: "test",
  troncons: [
    [1, 0, 0, 50, enc([[2.0, 47.0], [2.0, 46.9]])], // embouchure
    [2, 1, 10, 20, enc([[2.0, 47.1], [2.0, 47.0]])], // A en amont
    [3, 1, 10, 30, enc([[2.1, 47.0], [2.0, 47.0]])], // B (plus fort)
    [4, 2, 20, 10, enc([[2.0, 47.2], [2.0, 47.1]])], // A source
  ],
};
const riv = {
  columns: ["code", "nom", "lon", "lat", "no3_moy", "no3_n"],
  rows: [
    ["s1", "La Aaa A Ville", 2.0, 46.95, 60, 4],
    ["s2", "Aaa A Bourg", 2.0, 47.15, 20, 4],
    ["s3", "Le Bbb A Hameau", 2.05, 47.0, 10, 4],
  ],
};

test("reseauCarte découpe le réseau en cours d'eau nommés", () => {
  const out = reseauCarte(reseau, riv) as ReseauCarte;
  const { cours, troncons, affluents } = coursDuReseau(out);
  assert.equal(cours.length, 2);
  const a = cours.find((c) => c.nom === "Aaa")!;
  const b = cours.find((c) => c.nom === "Bbb")!;
  assert.ok(a && b);
  assert.equal(a.aval, -1);
  assert.equal(b.aval, a.id);
  assert.deepEqual(troncons[a.id].sort(), [0, 1, 3]);
  assert.deepEqual(affluents[a.id], [b.id]);
  assert.deepEqual(a.mesures.no3, [2, 40, 1]);
  assert.equal(nomCours(cours, b.id), "Bbb");
  assert.equal(coursParNom(out, "AAA et autre"), a.id);
  assert.deepEqual(coursRecherche(cours).map((c) => c.label), ["Aaa", "Bbb"]);
  assert.deepEqual([...coursSelection(out, a.id, true)].sort(), [a.id, b.id].sort());
  assert.deepEqual([...coursSelection(out, a.id, false)], [a.id]);
  // choisi : opacité codée au-dessus de 1,5 ; les autres estompés (négatif)
  const ramp: [number, [number, number, number]][] = [[0, [0, 0, 255]], [1, [255, 0, 0]]];
  const p = reseauPaths(out, "no3", ramp, new Set([b.id]));
  assert.ok((p[2].ghost ?? 0) >= 1.5);
  assert.ok((p[0].ghost ?? 0) < 0);
});
