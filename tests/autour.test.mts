import assert from "node:assert/strict";
import test from "node:test";
import { CATS_AUTOUR, autourDe, cap, casesDe, cercle, distanceTexte, rayonDepuisParam } from "../src/lib/autour.ts";
import { distKm } from "../src/lib/coupe.ts";
import { casesAutour, nomCase, sitesIndustriels, solsPollues } from "../scripts/autour.mjs";

const LYON = { lat: 45.758, lon: 4.835 };
const T = (columns: string[], ...rows: unknown[][]) => ({ columns, rows });

test("les cases lues couvrent tout le plus grand rayon, longitudes négatives comprises", () => {
  for (const l of [LYON, { lat: 48.39, lon: -4.49 }, { lat: 47.01, lon: 0.01 }, { lat: -21.1, lon: 55.5 }]) {
    const cases = casesDe(l.lat, l.lon);
    assert.ok(cases.length <= 6);
    for (const [lon, lat] of cercle(l, 20)) assert.ok(cases.includes(nomCase(lon, lat)), `${lon},${lat}`);
  }
});

test("le cercle est au bon rayon et fermé", () => {
  const c = cercle(LYON, 5);
  assert.deepEqual(c[0], c.at(-1));
  for (const p of c) assert.ok(Math.abs(distKm([LYON.lon, LYON.lat], p) - 5) < 0.02);
});

test("un établissement présent dans trois listes ne compte qu'une fois", () => {
  const s = sitesIndustriels({
    industrie: T(["id", "nom", "commune", "activite", "lon", "lat", "top"], ["A1", "Usine", "Feyzin", "raffinerie", 4.86, 45.68, [["air", "NOx (oxydes)", 2000]]]),
    seveso: T(["nom", "commune", "seuil", "lon", "lat", "aiot", "accidents", "precis"], ["USINE SA", "Feyzin", "haut", 4.861, 45.681, "A1", 3, 1]),
    plastique: T(["nom", "commune", "cat", "lon", "lat", "aiot", "accidents", "precis"], ["USINE", "Feyzin", "production", 4.86, 45.68, "A1", 1, 1], ["Autre", "Lyon", "stockage", 4.8, 45.7, "B2", 0, 0]),
  });
  assert.equal(s.length, 2);
  assert.deepEqual([s[0][0], s[0][4], s[0][5], s[0][9]], ["Usine", "haut", "production", 3]);
});

test("un secteur d'information complète le site pollué du même code", () => {
  const s = solsPollues({
    sols: T(["code", "nom", "commune", "statut", "lon", "lat", "polluants"], ["SSP0000035", "Usine à gaz", "Mantes", "En cours", 1.7, 48.9, ["Cyanures"]], ["SSP9", "USINE A GAZ", "Mantes", "En cours", 1.7, 48.9, []]),
    sis: T(["code", "nom", "commune", "lon", "lat"], ["SSP000003501", "Usine à gaz", "Mantes", 1.7, 48.9], ["SSP000007701", "Garage", "Mantes", 1.8, 48.9]),
  });
  assert.equal(s.length, 2);
  assert.equal(s[0][6], 1);
  assert.equal(s[1][4], null);
});

test("autour d'un lieu : triés par distance, décrits, et le premier au-delà", () => {
  const cases = Object.values(
    casesAutour({
      seveso: T(["nom", "commune", "seuil", "lon", "lat", "aiot", "accidents", "precis"], ["Dépôt", "Lyon", "haut", 4.835, 45.767, "A", 2, 1]),
      rivieres: T(["code", "nom", "lon", "lat", "no3_max", "no3_n", "no3_date", "gly_max", "gly_n", "gly_date", "ampa_max", "ampa_n", "ampa_date"], ["06", "La Saône", 4.83, 45.76, 12, 4, "2026-01-02", 0.4, 3, "2026-03-04", null, 0, null]),
      baignade: T(["nom", "commune", "insee", "eau", "qualite", "lon", "lat"], ["LAC", "Miribel", "01249", "douce", 1, 4.95, 45.8]),
    }) as Record<string, object>,
  );
  const r = autourDe(LYON, 2, cases);
  assert.deepEqual(r.points.map((p) => p.cat), ["riviere", "industrie"]);
  const [riv, usine] = r.points;
  assert.equal(riv.polluant, "gly");
  assert.match(riv.resume, /^Glyphosate au-dessus du repère/);
  assert.ok(!riv.lignes.some((l) => l.startsWith("AMPA")), "un polluant jamais cherché n'est pas donné pour absent");
  assert.ok(riv.lignes.some((l) => l.includes("04/03/2026")));
  assert.equal(usine.cap, "au nord");
  assert.equal(usine.alerte, "Seveso seuil haut");
  assert.equal(r.auDela?.nom, "LAC");
  const large = autourDe(LYON, 20, cases);
  assert.equal(large.points.length, 3);
  assert.equal(large.points[2].alerte, "qualité insuffisante");
  assert.equal(large.auDela, null);
  assert.equal(CATS_AUTOUR.length, 8);
});

test("autour d'un lieu : une station d'épuration sans avis n'est ni conforme ni en alerte", () => {
  const steu = { annee: 2024, ...T(["code", "nom", "commune", "lon", "lat", "capacite", "charge", "perf", "perf_avant"], ["A", "Saint-Fons", "Saint-Fons", 4.84, 45.76, 983333, 797936, 0, 0], ["B", "Neyron", "Neyron", 4.83, 45.76, 3000, null, null, 1]) };
  const { points } = autourDe(LYON, 5, Object.values(casesAutour({ steu }) as Record<string, object>));
  const [a, b] = ["A", "B"].map((c) => points.find((p) => p.releve?.cle === c)!);
  assert.equal(a.alerte, "non conforme");
  assert.equal(a.resume, "Rejets en 2024 : non conforme deux années de suite");
  assert.equal(b.alerte, null);
  assert.match(b.resume, /sans avis/);
  assert.ok(b.lignes.some((l) => l.startsWith("Taille : 3")));
});

test("autour d'un lieu : une balise de radioactivité donne son niveau, jamais une alerte", () => {
  const radio = T(["code", "nom", "commune", "lon", "lat", "med", "ciel"], ["1", "LYON", "Lyon", 4.84, 45.76, 190, 36], ["6001", "SITE", "Lyon", 4.83, 45.76, 60, null]);
  const { points } = autourDe(LYON, 5, Object.values(casesAutour({ radio }) as Record<string, object>));
  assert.equal(points.length, 2);
  assert.ok(points.every((p) => p.alerte === null && p.releve?.quoi === "radio"));
  assert.match(points.find((p) => p.releve!.cle === "1")!.resume, /190/);
});

test("caps, distances et rayon partagé", () => {
  assert.equal(cap(LYON, { lat: 45.758, lon: 5 }), "à l'est");
  assert.equal(cap(LYON, { lat: 45.6, lon: 4.6 }), "au sud-ouest");
  assert.equal(distanceTexte(0.02), "sur place");
  assert.equal(distanceTexte(0.344), "340 m");
  assert.equal(distanceTexte(0.996), "1 km");
  assert.equal(rayonDepuisParam("5"), 5);
  assert.equal(rayonDepuisParam("7"), null);
  assert.equal(rayonDepuisParam(null), null);
});
