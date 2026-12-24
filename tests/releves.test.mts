import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { type FichierBaignade, cleBaignade, familleRocch, fichierBaignade, germes, lectureCommune, memeEndroit, mesureEau, pageBaignade, qualifier, releveDepuisParam, releveVersParam, trouver } from "../src/lib/releves.ts";
import { type NitratesData, type PointsData, type RocchData, paliersAPlat } from "../src/lib/territoire.ts";

const lire = (f: string) => JSON.parse(readFileSync(new URL(`../public/data/${f}.json`, import.meta.url), "utf8"));

test("un prélèvement se juge aux limites du ministère, le pire germe l'emporte", () => {
  assert.equal(qualifier("mer", 15, 100), 0);
  assert.equal(qualifier("mer", 196, 15), 1); // Les Laurons, 9 juillet 2025 : « Moyen » sur la page officielle
  assert.equal(qualifier("mer", 371, 15), 2);
  assert.equal(qualifier("douce", 371, 15), 1);
  assert.equal(qualifier("douce", 15, 1801), 2);
  assert.equal(qualifier("mer", -15, -15), 0);
});

test("sous la limite de détection, le chiffre le dit", () => {
  assert.equal(germes(-15, 2025), "< 15");
  assert.equal(germes(15, 2025), "15");
  assert.equal(germes(15, 2023), "≤ 15"); // avant 2025, le fichier ne distingue pas
});

test("l'adresse garde la fiche ouverte", () => {
  const r = { quoi: "baignade", cle: "33009|plage d'ete : nord" } as const;
  assert.deepEqual(releveDepuisParam(releveVersParam(r)), r);
  for (const p of [null, "", "baignade:", "autre:1"]) assert.equal(releveDepuisParam(p), null);
});

test("chaque eau de baignade de la carte retrouve ses prélèvements", () => {
  const b: PointsData = lire("baignade");
  const [n, i] = ["nom", "insee"].map((c) => b.columns.indexOf(c));
  const fichiers = new Map<string, FichierBaignade>();
  let sans = 0;
  const cles = new Set<string>();
  for (const r of b.rows) {
    const cle = cleBaignade(String(r[i]), String(r[n]));
    cles.add(cle);
    const f = fichierBaignade(cle);
    if (!fichiers.has(f) && existsSync(new URL(`../public${f}`, import.meta.url))) fichiers.set(f, lire(f.slice(6, -5)));
    const s = fichiers.get(f)?.sites[cle];
    if (!s) sans++;
    else if (s.id) assert.match(pageBaignade(s.id, 2025), /dptddass=\w{3}&site=\w{9}&annee=2025/);
  }
  assert.equal(cles.size, b.rows.length, "deux sites partagent une clé");
  assert.ok(sans < b.rows.length * 0.02, `${sans} sites sans relevés`);
});

test("une fiche retrouve son point, et rien si la carte ne le contient pas", () => {
  const rocch: RocchData = lire("rocch");
  const r = rocch.rows[3];
  assert.deepEqual(trouver({ quoi: "littoral", cle: r[0] }, { terr: { rocch }, eaux: null }), { nom: r[1], lon: r[2], lat: r[3], ligne: 3 });
  assert.equal(trouver({ quoi: "littoral", cle: "inconnu" }, { terr: { rocch }, eaux: null }), null);
  assert.equal(trouver({ quoi: "littoral", cle: r[0] }, { terr: { rocch: { absent: true } }, eaux: null }), null);
  for (const l of rocch.rows) for (const k of Object.keys(l[6])) assert.notEqual(k in rocch.seuils ? "" : familleRocch(k), "Autres", k);
});

test("un paramètre jamais analysé n'affiche pas zéro", () => {
  const d = { columns: ["code", "x_max", "x_moy", "x_n", "x_nq", "x_date"], rows: [] };
  assert.equal(mesureEau(d, ["a", null, null, 0, 0, null], "x"), null);
  assert.deepEqual(mesureEau(d, ["a", 0, 0, 3, 0, "2025-01-02"], "x"), { max: 0, moy: 0, n: 3, nq: 0, date: "2025-01-02" });
});

test("les points d'eau d'une même position se retrouvent tous, le plus chargé d'abord", () => {
  const l = (code: string, lon: number, max: number, n: number) => [code, code, lon, 45, max, max, n, 1, "2025-01-01"];
  const d = { columns: ["code", "nom", "lon", "lat", "x_max", "x_moy", "x_n", "x_nq", "x_date"], rows: [l("a", 2, 1, 3), l("b", 2, 5, 3), l("c", 2, 0, 0), l("d", 3, 9, 3)] };
  assert.deepEqual(memeEndroit(d, 0, "x").map((p) => [p.cle, p.max]), [["b", 5], ["a", 1], ["c", null]]);
});

test("la fiche d'une commune dit ce que montre la carte", () => {
  const pesticides = lire("pesticides");
  const r = pesticides.rows[100];
  const l = lectureCommune("pesticides", { pesticides }, r[6][0], { lon: 0, lat: 0 })!;
  assert.equal(l.valeur, r[1].toLocaleString("fr-FR", { maximumFractionDigits: 0 }));
  assert.equal(lectureCommune("pesticides", { pesticides }, "00000", { lon: 0, lat: 0 })!.valeur, "–");
  assert.equal(lectureCommune("baignade", {}, "33009", { lon: 0, lat: 0 }), null);
  // un trou dans une zone n'est pas dans la zone
  const carre = (a: number, b: number) => [[a, a], [b, a], [b, b], [a, b], [a, a]];
  const nitrates_zv = { features: [{ type: "Feature", properties: { bassin: "Test" }, geometry: { type: "Polygon", coordinates: [carre(0, 10), carre(4, 6)] } }] } as unknown as NitratesData;
  const zone = (lon: number, lat: number) => lectureCommune("nitrates", { nitrates_zv }, "1", { lon, lat })!.valeur;
  assert.deepEqual([zone(2, 2), zone(5, 5), zone(11, 2)], ["Classé", "Hors zone", "Hors zone"]);
});

test("à plat, la légende du cartouche suit les classes de la carte", () => {
  const p = paliersAPlat("pesticides", { pesticides: lire("pesticides") })!;
  assert.ok(p.length >= 5);
  assert.equal(p[0].seuil, "");
  assert.ok(p.slice(1).every((x) => /\d/.test(x.seuil)));
  assert.equal(paliersAPlat("pesticides", {}), null);
});

test("la carte des baignades montre le dernier classement officiel", () => {
  const b: PointsData = lire("baignade");
  const [n, i, q] = ["nom", "insee", "qualite"].map((c) => b.columns.indexOf(c));
  const officiel = new Map<string, number>();
  for (const f of new Set(b.rows.map((r) => fichierBaignade(cleBaignade(String(r[i]), String(r[n])))))) {
    if (!existsSync(new URL(`../public${f}`, import.meta.url))) continue;
    const d: FichierBaignade = lire(f.slice(6, -5));
    assert.equal(d.saisons.at(-1), b.classement);
    for (const [cle, s] of Object.entries(d.sites)) if (s.q[b.classement!] != null) officiel.set(cle, s.q[b.classement!]);
  }
  const faux = b.rows.filter((r) => (officiel.get(cleBaignade(String(r[i]), String(r[n]))) ?? r[q]) !== r[q]);
  assert.deepEqual(faux, []);
});

test("station d'épuration : le code de la carte ouvre sa fiche", () => {
  const steu = lire("steu");
  const r = steu.rows[7];
  const v = (c: string) => r[steu.columns.indexOf(c)];
  assert.deepEqual(trouver({ quoi: "steu", cle: r[0] }, { terr: { steu }, eaux: null }), { nom: v("nom"), lon: v("lon"), lat: v("lat"), ligne: 7 });
  assert.equal(trouver({ quoi: "steu", cle: "inconnu" }, { terr: { steu }, eaux: null }), null);
  assert.deepEqual(releveDepuisParam(`steu:${r[0]}`), { quoi: "steu", cle: r[0] });
  const radio = lire("radio");
  assert.equal(trouver({ quoi: "radio", cle: radio.rows[3][0] }, { terr: { radio }, eaux: null })?.ligne, 3);
});
