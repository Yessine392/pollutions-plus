// Métaux des sols : grille de 16 km, taille des coulées, clic, et cohérence avec le fichier publié.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { METAUX, bilanMetal, couleeSous, coulees, depasse, grille, mesureMetal, pxParKm, rayonKm } from "../src/lib/metaux.ts";
import { releveDepuisParam, trouver } from "../src/lib/releves.ts";
import { METAUX_KEYS, TERR, type MetauxData } from "../src/lib/territoire.ts";

const d = JSON.parse(readFileSync("public/data/metaux.json", "utf-8")) as MetauxData;

test("la grille calculée dans le navigateur retombe sur celle du fichier", () => {
  const ecarts = d.rows.map((r) => {
    const [c, l] = grille(r[2] as number, r[3] as number);
    return Math.max(Math.abs(c - (r[4] as number)), Math.abs(l - (r[5] as number)));
  });
  // les centres en mer ou de l'autre côté de la frontière ont été ramenés sur la commune la plus proche
  const deplaces = ecarts.filter((e) => e > 0.01);
  assert.ok(deplaces.length < 100, `${deplaces.length} déplacés`);
  assert.ok(Math.max(...ecarts) < 1.2, String(Math.max(...ecarts)));
});

test("surface proportionnelle à la teneur, taille continue au changement de régime du zoom", () => {
  const m = METAUX.metaux;
  assert.ok(Math.abs(rayonKm(400, m) / rayonKm(100, m) - 2) < 1e-9);
  assert.ok(Math.abs(pxParKm(8.0001) / pxParKm(7.9999) - 1) < 1e-3);
  assert.ok(pxParKm(12) > pxParKm(9));
});

test("chaque métal : un libellé, des mesures, et les seuils comparés seulement s'ils existent", () => {
  for (const k of METAUX_KEYS) {
    const b = bilanMetal(d, METAUX[k].id);
    assert.equal(TERR[k].short, METAUX[k].nom);
    assert.ok(b.n > 2000 && b.compares <= b.n && b.forts < b.compares / 10, k);
    assert.ok(b.mediane < b.tete[0].surf);
    const l = coulees(d, k);
    assert.equal(l.length, b.n);
    assert.equal(l.filter((c) => c.fort).length, b.forts);
  }
  assert.equal(depasse({ surf: 500, seuil: null, prof: null }), false);
  assert.equal(mesureMetal(d, d.rows[0], "as").prof, null);
});

test("un clic au cœur d'une coulée la désigne, et sa fiche se retrouve par son lien", () => {
  const l = coulees(d, "metaux");
  const haut = l[l.length - 1];
  assert.equal(couleeSous(l, haut.x, haut.y, 6), haut);
  assert.equal(couleeSous(l, 0.3, 0.3, 6), null);
  const r = d.rows[haut.ligne];
  const releve = releveDepuisParam(`metaux:${r[0]}`)!;
  assert.deepEqual(trouver(releve, { terr: { metaux: d }, eaux: null }), { nom: r[1], lon: r[2], lat: r[3], ligne: haut.ligne });
});
