import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { AIR_FIN, aGrilleFine, autourDuLieu, coinLieu, decouperLieu, fondreAirFin, type AirFinBrut } from "../src/lib/airFin.ts";
import { bornesForme, couleurBrume, couleurVerre, formeDe } from "../src/lib/airFormes.ts";
import { rayons } from "../src/lib/fleursLayer.ts";
import { sampleGridSmooth, serieVille, type AirGrid } from "../src/lib/grid.ts";
import { AIR, type AirKey } from "../src/lib/pollutants.ts";
import { bilanPollens, dateSemaine, htmlSaison, lirePollens, longueur, niveauDe, petale, pointLu, saisonDe, semainesLues, texturePetales, type PollensBrut } from "../src/lib/pollens.ts";
import { milieu, nuance } from "../src/lib/vitrail.ts";

const b64 = (o: number[] | Uint8Array) => Buffer.from(o).toString("base64");

test("chaque polluant a sa forme, le NO₂ garde ses feuilles", () => {
  assert.equal(formeDe("ozone"), "vitrail");
  assert.equal(formeDe("pm2_5"), "brume");
  assert.equal(formeDe("pm10"), "brume");
  assert.equal(formeDe("ragweed_pollen"), "fleurs");
  assert.equal(formeDe("nitrogen_dioxide"), null);
});

test("couleurs : bornées, et la même teinte au repère de l'OMS pour les PM2,5 et les PM10", () => {
  assert.deepEqual(couleurVerre(-5), couleurVerre(0));
  assert.deepEqual(couleurVerre(1000), couleurVerre(240));
  assert.deepEqual(couleurBrume("pm10", 45), couleurBrume("pm2_5", 15));
  for (const k of ["ozone", "pm2_5", "pm10"] as AirKey[]) {
    const b = bornesForme(k);
    assert.equal(b.indexOf(AIR[k].who), (b.length - 1) / 2, `${k} : repère au milieu de la légende`);
  }
});

const large = (): AirGrid => ({
  source: "t", generatedAt: "g", times: ["2026-12-24T00:00", "2026-12-24T01:00"], lats: [44, 45, 46], lons: [4, 5, 6],
  values: { ozone: [Array(9).fill(50), Array(9).fill(60)], pm10: [Array(9).fill(1), Array(9).fill(1)] },
});
const fin = (heures: string[]): AirFinBrut => ({
  maj: "m", max: 400, heures, lat0: 44.5, dlat: 0.5, ny: 2, lon0: 4.5, dlon: 0.5, nx: 2, cellules: [0, 3],
  v: b64(heures.flatMap(() => [127, 255])),
});

test("grille fine : décodée, calée sur les heures, trous et heures absentes repris de la grille large", () => {
  const g = fondreAirFin(large(), fin(["2026-12-24T01:00", "2026-12-24T02:00"]), "ozone")!;
  assert.deepEqual(g.times, large().times);
  assert.deepEqual(g.values.ozone[0].map(Math.round), [50, 50, 50, 50]);
  // 0 : lu ; 1 et 2 : hors collecte ; 3 : pas de donnée
  assert.deepEqual(g.values.ozone[1].map(Math.round), [100, 60, 60, 60]);
  assert.equal(g.values.pm10, undefined);
});

test("grille fine trop ancienne : on garde la grille large", () => {
  assert.equal(fondreAirFin(large(), fin(["2026-12-01T00:00"]), "ozone"), null);
  assert.equal(AIR_FIN.every((k) => aGrilleFine(k)), true);
  assert.equal(aGrilleFine("birch_pollen"), false);
});

test("même endroit, même heure : la carte, le classement des villes et la fiche donnent le même chiffre", () => {
  // une petite grille de 0,1° autour de Lyon, aux valeurs très différentes d'un point à l'autre
  const [ny, nx] = [8, 9];
  const times = ["2026-12-24T00:00", "2026-12-24T01:00"];
  const d: AirFinBrut = {
    maj: "m", max: 400, heures: times, lat0: 45.45, dlat: 0.1, ny, lon0: 4.45, dlon: 0.1, nx, cellules: Array.from({ length: nx * ny }, (_, i) => i),
    v: b64(Array.from({ length: 2 * nx * ny }, (_, i) => (i * 67) % 200)),
  };
  const g = { ...large(), times, villes: { ozone: [[1, 2]] } };
  const carte = fondreAirFin(g, d, "ozone")!;
  for (const [lat, lon] of [[45.764, 4.836], [45.75, 4.85], [45.7001, 4.7999], [45.849999, 4.75]]) {
    const { lats, lons } = autourDuLieu(...coinLieu(lat, lon));
    const fiche = { lats, lons, values: { ozone: decouperLieu(d, lats, lons)! } };
    for (const t of [0, 1]) {
      const v = sampleGridSmooth(carte, "ozone", t, lat, lon)!;
      assert.ok(Math.abs(sampleGridSmooth(fiche, "ozone", t, lat, lon)! - v) < 1e-6, `${lat}, ${lon}`);
      assert.equal(serieVille(carte, "ozone", 0, lat, lon)[t], v);
    }
  }
  // une grille d'une autre maille n'a pas ces points : la fiche ne doit pas la lire de travers
  assert.equal(decouperLieu({ ...d, dlat: 0.2, dlon: 0.25 }, [45.65, 45.75, 45.85, 45.95], [4.75, 4.85, 4.95, 5.05]), null);
  assert.equal(decouperLieu({ ...d, cellules: d.cellules.slice(1) }, [45.45, 45.55, 45.65, 45.75], [4.45, 4.55, 4.65, 4.75]), null);
});

const brut = (): PollensBrut => {
  // deux points, deux pollens, trois semaines ; le second point n'est pas encore lu
  const o = (r: number) => 1 + Math.round((Math.log(r / 0.05) / Math.log(100 / 0.05)) * 253);
  return {
    annee: 2026, debut: "2026-02-01", semaines: 3, especes: ["birch_pollen", "grass_pollen"], seuils: [100, 50], bas: 0.05, haut: 100,
    points: [[5, 45, 0], [6, 45, 1]],
    niveaux: b64([0, o(2), o(0.1), 0, o(1), o(4), 255, 255, 255, 255, 255, 255]),
    jours: b64([0, 3, 0, 0, 1, 5, 0, 0, 0, 0, 0, 0]),
  };
};

test("pollens : pétale dominant, pollen choisi, saison du lieu", () => {
  const d = lirePollens(brut())!;
  assert.equal(petale(d, 0, 0), null);
  assert.equal(petale(d, 0, 1)!.espece, 0);
  assert.equal(petale(d, 0, 2)!.espece, 1);
  assert.ok(Math.abs(petale(d, 0, 2)!.ratio - 4) < 0.1);
  assert.equal(petale(d, 0, 1, 1)!.jours, 1);
  assert.equal(pointLu(d, 1), false);
  assert.equal(semainesLues(d), 3);
  assert.deepEqual(saisonDe(d, 0).map((x) => [x.espece, x.jours, x.semaine]), [["grass_pollen", 6, 2], ["birch_pollen", 3, 1]]);
  assert.match(htmlSaison(d, 0), /Graminées[^]*6 j[^]*Bouleau[^]*3 j/);
  assert.deepEqual(bilanPollens(d, null), { mediane: 8, max: { p: 0, jours: 8 }, touches: 1 });
  assert.equal(bilanPollens(d, "birch_pollen")!.mediane, 3);
  assert.equal(dateSemaine(d, 1), "8 février");
  assert.equal(dateSemaine(d, 1, -1), "7 février");
  assert.equal(lirePollens({ ...brut(), jours: "" }), null);
});

test("pétales : longueur croissante, fantôme seulement quand un pollen est choisi", () => {
  assert.equal(longueur(0.01), 0);
  assert.ok(longueur(0.05) < longueur(1) && longueur(1) < longueur(5));
  assert.equal(longueur(50), 1);
  const d = lirePollens(brut())!;
  const tous = texturePetales(d, null);
  assert.equal(tous.length, 2 * 3 * 4);
  assert.equal(tous[4 + 3], 0);
  const un = texturePetales(d, 1);
  assert.equal(un[4 + 1], 1);
  assert.ok(un[4 + 3] > un[4]);
  assert.equal(niveauDe(d, 255), 0);
});

test("fleurs : une maille à la fois, sans recouvrement", () => {
  assert.deepEqual(rayons(4).map(Math.round), [47, 0, 0]);
  assert.deepEqual(rayons(5.6).map(Math.round), [24, 24, 0]);
  assert.deepEqual(rayons(8).map(Math.round), [12, 12, 12]);
  // deux voisines de rangs 0 et 1 sont à 46 km, de rangs 1 et 2 à 23 km
  for (let z = 4; z < 8; z += 0.05) {
    const [a, b, c] = rayons(z);
    assert.ok(a + b <= 47.3 && b + c <= 47.3, `zoom ${z}`);
  }
});

test("vitrail : milieu d'un contour, nuance discrète et stable", () => {
  assert.deepEqual(milieu({ type: "MultiPolygon", coordinates: [[[[1, 1], [3, 1], [3, 5], [1, 1]]]] }), [2, 3]);
  assert.equal(nuance([100, 150, 200], 12), nuance([100, 150, 200], 12));
  for (let i = 0; i < 50; i++) for (const x of nuance([200, 200, 200], i).match(/\d+/g)!) assert.ok(Math.abs(+x - 200) <= 14);
});

test("fichiers du site : carreaux du vitrail et saison des pollens", () => {
  for (const [n, min] of [[0, 550], [1, 3500]] as const) {
    const d = JSON.parse(readFileSync(new URL(`../public/data/geo/vitrail-${n}.json`, import.meta.url), "utf8")) as GeoJSON.FeatureCollection;
    assert.ok(d.features.length > min);
    assert.equal(new Set(d.features.map((f) => f.id)).size, d.features.length);
  }
  const d = lirePollens(JSON.parse(readFileSync(new URL("../public/data/pollens.json", import.meta.url), "utf8")))!;
  assert.ok(d.points.length > 1000 && d.semaines === 36);
  assert.ok(bilanPollens(d, null)!.mediane > 10);
});
