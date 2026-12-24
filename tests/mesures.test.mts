import assert from "node:assert/strict";
import test from "node:test";
import { lireE2, trancheHoraire } from "../src/lib/mesures.ts";

const TETE = '\uFEFF"Date de début";"code site";"Polluant";"valeur";"validité"';
const ligne = (d: string, site: string, pol: string, v: number | string, ok = 1) => `"${d}";"${site}";"${pol}";"${v}";"${ok}"`;
const h = (j: number, n: number) => `2026/07/${String(j).padStart(2, "0")} ${String(n).padStart(2, "0")}:00:00`;
const csv = (...l: string[]) => [TETE, ...l].join("\n");

test("heure : temps universel en métropole, heure locale outre-mer", () => {
  const r = lireE2([csv(ligne(h(1, 23), "FR01011", "NO2", 12), ligne(h(2, 3), "FR38001", "NO2", 8), ligne(h(1, 19), "FR39009", "NO2", 5))]);
  assert.equal(r.values.FR01011.nitrogen_dioxide[1], "2026-07-02T01:00"); // été : deux heures de plus
  assert.equal(r.values.FR38001.nitrogen_dioxide[1], "2026-07-02T03:00");
  assert.equal(r.values.FR39009.nitrogen_dioxide[1], "2026-07-01T19:00");
  assert.equal(r.updated, "2026-07-02T01:00"); // les trois mesures datent du même instant
  assert.equal(lireE2([csv(ligne("2026/12/23 23:00:00", "FR01011", "NO2", 12))]).updated, "2026-12-24T00:00");
});

test("une station muette depuis plus de 6 heures disparaît", () => {
  const r = lireE2([csv(ligne(h(1, 20), "A", "O3", 60), ligne(h(1, 14), "B", "O3", 60), ligne(h(1, 13), "C", "O3", 60))]);
  assert.deepEqual(Object.keys(r.values).sort(), ["A", "B"]);
});

test("valeurs : invalides écartées, petites négatives ramenées à zéro, PM2,5 impossibles retirées", () => {
  const r = lireE2([
    csv(ligne(h(1, 9), "A", "NO2", 30), ligne(h(1, 10), "A", "NO2", -0.6), ligne(h(1, 11), "A", "NO2", 99, -1),
      ligne(h(1, 10), "A", "PM10", 4.5), ligne(h(1, 9), "A", "PM2.5", 3), ligne(h(1, 10), "A", "PM2.5", 204.2)),
  ]);
  assert.equal(r.values.A.nitrogen_dioxide[0], 0);
  assert.deepEqual(r.values.A.pm2_5.slice(0, 2), [3, "2026-07-01T11:00"]);
});

test("moyennes : 24 h pour les particules, plus forte sur 8 h pour l'ozone, null si trop d'heures manquent", () => {
  const l: string[] = [];
  for (let i = 0; i < 24; i++) {
    l.push(ligne(h(1, i), "A", "PM10", i < 12 ? 10 : 30), ligne(h(1, i), "A", "O3", i >= 10 && i < 18 ? 120 : 20));
    if (i >= 7) l.push(ligne(h(1, i), "B", "PM10", 40));
  }
  const r = lireE2([csv(...l)]);
  assert.equal(r.values.A.pm10[2], 20);
  assert.equal(r.values.A.ozone[2], 120);
  assert.equal(r.values.B.pm10[2], null); // 17 heures sur 24
});

test("fichier absent : aucune mesure ; tranche horaire en clair", () => {
  assert.deepEqual(lireE2(["", "<html></html>"]), { updated: "", values: {} });
  assert.equal(trancheHoraire("2026-12-24T23:00"), "de 23 h à 0 h");
});
