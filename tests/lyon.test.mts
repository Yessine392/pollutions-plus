import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { gunzipSync } from "node:zlib";
import { coucheDepuisParam, direNo2, jugerBruit, jugerNo2, lireImmeuble, lireVille, type LyonInfos, monterImmeubles, repereLyon, secteurEn, tableTeintes, valeurEn, Viseur } from "../src/lib/lyon.ts";
import { maillageSol } from "../src/lib/lyonLayer.ts";

const fichier = (f: string) => readFileSync(new URL(`../public/data/${f}`, import.meta.url));
const infos = JSON.parse(fichier("lyon.json").toString()) as LyonInfos;
const brut = gunzipSync(fichier("lyon/ville.bin"));
const ville = lireVille(brut.buffer.slice(brut.byteOffset, brut.byteOffset + brut.length) as ArrayBuffer, infos);
const viseur = new Viseur(ville, infos);

test("un immeuble à cour intérieure : quatre murs dehors, quatre dedans, un toit percé", () => {
  const zz = (v: number) => (v << 1) ^ (v >> 31);
  const o: number[] = [];
  const e = (...l: number[]) => { for (let v of l.map(zz)) { while (v > 127) { o.push((v & 127) | 128); v >>>= 7; } o.push(v); } };
  e(2, 1700, 200, 4, 0, 0, 40, 0, 0, 40, -40, 0, 4, 10, -30, 0, 20, 20, 0, 0, -20);
  const m = monterImmeubles(Uint8Array.from(o), 1);
  assert.equal(m.sommets.length / 4, 16);
  assert.deepEqual([...m.sommets.slice(0, 8)], [0, 0, 1700, 1700, 0, 0, 1900, 1700]);
  assert.deepEqual([m.anneaux.de[0], m.anneaux.a[0]], [0, 8]);
  let toit = 0;
  for (let t = 8 * 6; t < m.debuts[1]; t += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => m.triangles[t + k] * 4);
    const s = m.sommets;
    assert.ok([a, b, c].every((k) => s[k + 2] === 1900));
    toit += Math.abs((s[b] - s[a]) * (s[c + 1] - s[a + 1]) - (s[c] - s[a]) * (s[b + 1] - s[a + 1])) / 2;
  }
  assert.equal(toit, 40 * 40 - 20 * 20);
  assert.throws(() => monterImmeubles(Uint8Array.from([...o, 0]), 1), /illisibles/);
});

test("la ville entière se lit : hauteurs plausibles, un toit pour chaque immeuble", () => {
  assert.equal(ville.debuts.length, infos.immeubles + 1);
  const p = ville.sommets;
  for (let i = 0; i < infos.immeubles; i++) {
    const h = p[ville.anneaux.de[i] * 4 + 6] - p[ville.anneaux.de[i] * 4 + 3];
    assert.ok(h > 0 && h < 2300, `immeuble ${i} : ${h} dm`);
    assert.ok(ville.debuts[i + 1] - ville.debuts[i] >= 3 * 7);
  }
  // Fourvière domine la presqu'île d'une centaine de mètres
  const { versLocal } = repereLyon(infos.centre);
  const alt = (lon: number, lat: number) => valeurEn(ville.alt, infos.emprise, ...versLocal(lon, lat)) / 10;
  assert.ok(alt(4.8226, 45.7623) - alt(4.8322, 45.7578) > 80);
  const sol = maillageSol(ville, infos);
  assert.ok(sol.tri.at(-1)! > 0 && Math.max(...sol.tri.slice(-60)) === sol.pts.length / 6 - 1);
});

test("le repère de la ville revient sur ses pas", () => {
  const { versLocal, versLonLat } = repereLyon(infos.centre);
  const [x, y] = versLocal(...versLonLat(-1234, 2345));
  assert.ok(Math.hypot(x + 1234, y - 2345) < 0.001);
});

test("aux stations, la carte embarquée redonne la valeur annoncée comme calculée", () => {
  for (const s of infos.stations) {
    const [g, u] = s.quoi === "air" ? ([ville.no2, 5] as const) : ([ville.bruit, 3] as const);
    // lue entre quatre cases ici, dans la case la plus proche là-bas : le bruit varie vite au bord d'une rue
    assert.ok(Math.abs(valeurEn(g, infos.emprise, s.x, s.y) / u - s.modele) < (s.quoi === "air" ? 1 : 4), s.nom);
  }
});

test("un regard oblique s'arrête sur la première façade, un regard à plat sur le contour", () => {
  // la tour la plus haute, visée depuis le sud à 45°
  const p = ville.sommets;
  let i = 0;
  const haut = (k: number) => p[ville.anneaux.de[k] * 4 + 6];
  const hauteur = (k: number) => haut(k) - p[ville.anneaux.de[k] * 4 + 3];
  for (let k = 1; k < infos.immeubles; k++) if (hauteur(k) > hauteur(i)) i = k;
  const d = lireImmeuble(ville, infos, i);
  assert.ok(d.hauteur > 100, `${d.hauteur} m`);
  assert.equal(viseur.en(d.x, d.y), i);
  const z = haut(i) / 10 - 5;
  const bas = z - viseur.bas;
  assert.equal(viseur.viser([d.x, d.y - 400, z + 400], [d.x, d.y + bas, viseur.bas])?.i, i);
  assert.equal(viseur.viser([d.x, d.y, 500], [d.x, d.y, 0], true)?.i, i);
  assert.equal(viseur.viser([0, 0, 200], [0, 100, 300]), null); // vers le ciel
  assert.equal(viseur.viser([99999, 0, 500], [99999, 1, 100]), null); // hors de la ville
});

test("un point sur un terrain signalé retrouve sa fiche", () => {
  const z = { nom: "Essai", x: 0, y: 0, z: [[[0, 0], [10, 0], [10, 10], [0, 10]]] } as unknown as LyonInfos["secteurs"][number];
  assert.equal(secteurEn({ secteurs: [z] }, 5, 5), z);
  assert.equal(secteurEn({ secteurs: [z] }, 15, 5), null);
  // les parcelles du fichier recoupent bien des immeubles
  const touches = new Set<string>();
  for (let i = 0; i < infos.immeubles; i += 7) {
    const k = ville.anneaux.de[i] * 4;
    const s = secteurEn(infos, ville.sommets[k] / 4, ville.sommets[k + 1] / 4);
    if (s) touches.add(s.nom);
  }
  assert.ok(touches.size >= 8, `${touches.size} secteurs`);
});

test("les mots suivent la valeur écrite", () => {
  assert.equal(jugerNo2(9.6), "dans le repère de l'OMS (10)");
  assert.equal(jugerNo2(20.4), "au-dessus du repère de l'OMS (10), juste à la limite européenne de 2030 (20)");
  assert.equal(jugerNo2(20.6), "au-dessus de la limite européenne de 2030 (20)");
  assert.equal(jugerBruit(58), "au-dessus du repère de l'OMS (45), sous la valeur limite française de nuit (62)");
  assert.deepEqual([direNo2(16.4), direNo2(300)], ["16", "plus de 45"]);
  assert.deepEqual([coucheDepuisParam("bruit"), coucheDepuisParam("x"), coucheDepuisParam(null)], ["bruit", null, null]);
});

test("la teinte devient plus vive la nuit et plus sombre le jour quand la pollution monte", () => {
  const lum = (t: Uint8Array, l: number, o: number) => t[(l * 256 + o) * 4] * 0.3 + t[(l * 256 + o) * 4 + 1] * 0.6 + t[(l * 256 + o) * 4 + 2] * 0.1;
  const [nuit, jour] = [tableTeintes(false), tableTeintes(true)];
  for (const l of [0, 1]) {
    assert.ok(lum(nuit, l, 230) > lum(nuit, l, 80) + 60);
    assert.ok(lum(jour, l, 230) < lum(jour, l, 80) - 60);
  }
});
