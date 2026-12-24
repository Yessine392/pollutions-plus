import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { type FeuxData, allume, allumettes, anneaux, couleurPm10, decoder, dedans, eclate, fumeeEn, indexJour, jourCourt, jourLePlusEnfume, lireFumee, longueur, semer } from "../src/lib/feux.ts";

const carre = [[0, 4500000, 10000, 0, 0, 10000, -10000, 0, 0, -10000]];
const feu = { id: 12, date: "2026-07-02", commune: "Le Porge", dep: "Gironde", ha: 8000, bois: 90, landes: 10, agri: 0, lon: 0.05, lat: 45.05, contour: carre };
const d: FeuxData = {
  source: "", updated: "2026-07-10", seuil_ha: 100, limite: 50,
  grille: { lat0: 46, lon0: 0, pas: 0.1, nl: 2, nc: 3 },
  stations: [],
  jours: Array.from({ length: 10 }, (_, i) => [`2026-07-${String(i + 1).padStart(2, "0")}`, i === 4 ? 3 : i ? 1 : null, 200, 0]),
  feux: [feu],
};

test("feux : le contour se déplie en degrés et ses allumettes y sont toutes plantées, une pour 100 ha environ", () => {
  const [a] = anneaux(feu);
  assert.deepEqual(a[0], [0, 45]);
  assert.deepEqual(a[2].map((x) => +x.toFixed(5)), [0.1, 45.1]);
  const s = semer(feu);
  assert.ok(s.every(([x, y]) => dedans(x, y, a)));
  const km2 = 0.1 * 111.32 * Math.cos((45.05 * Math.PI) / 180) * 0.1 * 110.57;
  assert.ok(Math.abs(s.length - km2) < km2 * 0.2, `${s.length} allumettes pour ${km2.toFixed(0)} km²`);
  assert.deepEqual(semer(feu), s); // toujours les mêmes, d'une visite à l'autre
});

test("feux : un tout petit feu garde une allumette", () => {
  assert.equal(semer({ ...feu, ha: 100, contour: [[5000, 4505000, 10, 0, 0, 10, -10, -10]] }).length, 1);
  assert.equal(allumettes(d).filter((a) => !a.bosquet).length, 1);
});

test("feux : tête rouge pendant sept jours, jamais avant le départ", () => {
  assert.deepEqual([0, 1, 7, 8].map((j) => allume(d, feu, j)), [false, true, true, false]);
});

test("feux : la surface dessinée suit les hectares, et une seule forme à la fois", () => {
  const r = longueur(40000, 5) / longueur(10000, 5);
  assert.ok(Math.abs(r - 2) < 1e-9);
  assert.equal(eclate(20, 5), 0);
  assert.equal(eclate(20, 10), 1);
});

test("fumée : octet décodé, valeur entre deux mailles, rien hors du cadre", () => {
  assert.equal(decoder(0), 0);
  assert.ok(Math.abs(decoder(23) - 1) < 1e-9 && Math.abs(decoder(46) - 3) < 1e-9);
  const f = lireFumee(btoa(String.fromCharCode(23, 46, 0, 23, 46, 0)))!;
  assert.ok(Math.abs(fumeeEn(d.grille, f, 0.05, 45.95)! - 2) < 1e-6);
  assert.equal(fumeeEn(d.grille, f, -1, 45.95), null);
  assert.equal(lireFumee(null), null);
});

test("jours : rang, bornes, jour le plus enfumé, premier du mois", () => {
  assert.deepEqual([indexJour(d, "2026-07-03"), indexJour(d, "2020-01-01"), indexJour(d, "2030-01-01")], [2, 0, 9]);
  assert.equal(jourLePlusEnfume(d), 4);
  assert.equal(jourCourt("2026-07-01"), "1er juillet");
});

test("PM10 : 50 est la limite, elle n'est dépassée qu'au-delà", () => {
  assert.equal(couleurPm10(50), couleurPm10(31));
  assert.notEqual(couleurPm10(51), couleurPm10(50));
});

test("fichier publié : le total annuel, les comptes par jour et le fichier du mois concordent", () => {
  const lu: FeuxData = JSON.parse(readFileSync(new URL("../public/data/feux.json", import.meta.url), "utf8"));
  const [date, , stations, depassements] = lu.jours[jourLePlusEnfume(lu)];
  const j = JSON.parse(readFileSync(new URL(`../public/data/feux/${date.slice(0, 7)}.json`, import.meta.url), "utf8")).jours[date];
  const v = Object.values(j.pm10) as number[];
  assert.equal(v.length, stations);
  assert.equal(v.filter((x) => x > lu.limite).length, depassements);
  assert.equal(lireFumee(j.fumee)!.length, lu.grille.nl * lu.grille.nc);
});
