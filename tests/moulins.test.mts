import assert from "node:assert/strict";
import { test } from "node:test";
import { ecarter, enSemaines, type LieuAir, lireMoulin, moyenneAir, ng, paleSous, periodeAir, pic, type Trio, unite } from "../src/lib/moulins.ts";
import { releveDepuisParam, releveVersParam, trouver } from "../src/lib/releves.ts";
import { mercX, mercY } from "../src/lib/flowLayer.ts";

const mois = Array.from({ length: 12 }, (_, i): Trio | null => (i === 0 ? null : i === 9 ? [16, 0, 0] : [0, 1, 0]));
const lieu = (cle: string, lon: number, lat: number): LieuAir => ({ cle, nom: cle, insee: null, lon, lat, n: 30, annees: [2022], mois, sem: Array(52).fill([4, 0, 0]), subst: [] });

test("moulins : le pic et la moyenne ne comptent pas un mois sans mesure comme un zéro", () => {
  assert.deepEqual(pic({ mois }), { mois: 9, v: [16, 0, 0], total: 16 });
  assert.ok(Math.abs(moyenneAir({ mois })[1] - 10 / 11) < 1e-9);
  assert.equal(pic({ mois: [null, [0, 0, 0]] }), null);
});

test("moulins : la pale sous le pointeur, dans le sens horaire depuis janvier en haut", () => {
  // octobre pointe vers l'ouest ; sa longueur est la racine de 16
  assert.equal(paleSous(mois, -30, 0, 10), 9);
  assert.equal(paleSous(mois, -60, 0, 10), null);
  assert.equal(paleSous(mois, 5, 0, 10), 3); // avril, à l'est
  assert.equal(paleSous(mois, 0, 5, 10), null); // janvier, jamais mesuré
});

test("moulins : deux têtes qui se couvriraient s'écartent, un moulin seul ne bouge pas", () => {
  const l = [lieu("a", 2, 47), lieu("b", 2.05, 47), lieu("c", 8, 43)];
  const pos = l.map((x) => [mercX(x.lon), mercY(x.lat)] as [number, number]);
  const e = ecarter(l, pos, 6);
  const monde = 512 * 2 ** 6;
  const d = Math.hypot(pos[0][0] * monde + e[0][0] - pos[1][0] * monde - e[1][0], e[0][1] - e[1][1]);
  assert.ok(d > unite(6) * 2, `écart ${d}`);
  assert.ok(Math.hypot(...e[2]) < 0.05);
});

test("moulins : textes", () => {
  assert.equal(periodeAir([2022]), "2022");
  assert.equal(periodeAir([2019, 2020, 2021]), "2019 à 2021");
  assert.equal(periodeAir([2019, 2021, 2024]), "2019, 2021 et 2024");
  assert.equal(ng(0.04), "moins de 0,1 ng/m³");
  assert.equal(ng(133.1), "133 ng/m³");
  assert.equal(lireMoulin(lieu("Reims", 4, 49), 9, false), "Reims · octobre : 16 ng/m³, surtout des herbicides");
  assert.equal(lireMoulin(lieu("Reims", 4, 49), 0, false), "Reims · janvier : pas de mesure");
  assert.equal(lireMoulin(lieu("Reims", 4, 49), 1, true), "Reims · semaine du 8 janvier : 4 ng/m³, surtout des herbicides");
  assert.equal(enSemaines(6), 0);
  assert.equal(enSemaines(9), 1);
});

test("moulins : le lien partagé retrouve son lieu", () => {
  const r = { quoi: "pesticides-air" as const, cle: "reims" };
  assert.deepEqual(releveDepuisParam(releveVersParam(r)), r);
  const air = { lieux: [lieu("voue", 4.1, 48.4), lieu("reims", 4, 49)] } as Parameters<typeof trouver>[1]["air"];
  assert.equal(trouver(r, { terr: {}, eaux: null, air })?.ligne, 1);
  assert.equal(trouver(r, { terr: {}, eaux: null, air: null }), null);
});
