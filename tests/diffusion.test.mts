// Tests de la diffusion : licences des sources, paramètres des cartes intégrables, code d'intégration
import assert from "node:assert/strict";
import { test } from "node:test";
import { COMMUNE_SOURCES, LICENCES, SOURCES, attribution, credits, creditsHtml, nomsLicences } from "../src/lib/sources.ts";
import { sourcesCarte } from "../src/lib/creditsCarte.ts";
import { eoxAnnees } from "../src/lib/imagerie.ts";
import { carteQuery, iframeCode, parseCarte } from "../src/lib/embed.ts";

test("chaque source a une licence connue et une mention", () => {
  for (const [id, s] of Object.entries(SOURCES)) {
    assert.ok(s.licence in LICENCES, `${id} : licence inconnue`);
    assert.ok(s.mention.length > 3, `${id} : mention vide`);
    assert.match(s.url, /^https:\/\//);
  }
});

test("les données OpenStreetMap déclenchent l'avertissement ODbL", () => {
  assert.equal(credits(["eau"]).odbl, undefined);
  assert.match(credits(["eau", "datacenters"]).odbl ?? "", /ODbL/);
  assert.match(attribution(["eau", "datacenters"]), /OpenStreetMap/);
  // une mention n'apparaît qu'une fois
  assert.equal(attribution(["datacenters", "parcs"]).match(/OpenStreetMap/g)?.length, 1);
});

test("paramètres de carte : valeurs par défaut et bornes", () => {
  const d = parseCarte({});
  assert.equal(d.theme, "pfas");
  assert.equal(d.legende, true);
  const p = parseCarte({ theme: "industrie", lat: "99", lon: "-50", z: "40", insee: "2A004", titre: "x".repeat(200), legende: "0" });
  assert.equal(p.theme, "industrie");
  assert.equal(p.lat, 52);
  assert.equal(p.lon, -6);
  assert.equal(p.z, 12);
  assert.equal(p.insee, "2A004");
  assert.equal(p.titre?.length, 90);
  assert.equal(p.legende, false);
  assert.equal(parseCarte({ theme: "<script>", insee: "abc" }).theme, "pfas");
  assert.equal(parseCarte({ insee: "abc" }).insee, undefined);
  assert.deepEqual(parseCarte(Object.fromEntries(new URLSearchParams(carteQuery(p)))), { ...p, lat: 52, lon: -6 });
});

test("code d'intégration : attributs échappés, script seulement si demandé", () => {
  const c = iframeCode({ src: 'https://x/?a=1&b="2"', titre: "Lyon <b>", hauteur: 500, id: "pp-1", auto: false });
  assert.ok(c.includes("a=1&amp;b=&quot;2&quot;"));
  assert.ok(c.includes("Lyon &lt;b>"));
  assert.ok(!c.includes("<script>"));
  const a = iframeCode({ src: "https://x", titre: "t", hauteur: 500, id: "pp-1", auto: true });
  assert.ok(a.includes("<script>") && a.includes("pollutions-plus:hauteur") && a.includes('e.origin==="https://pollutions-plus.vercel.app"'));
});

test("la carte crédite ce qu'elle montre", () => {
  const vue = {
    modes: ["air" as const], sat: false, atmo: false, feux: false, waterKey: "pfas", nappes: false, trace: null, terrKey: "radon" as const,
    sols: true, datacenters: true, seveso: true, accidents: true, plastique: false, parcs: false, relief: false,
  };
  assert.deepEqual(sourcesCarte(vue), ["air", "stations", "contours"]);
  assert.deepEqual(sourcesCarte({ ...vue, atmo: true }), ["atmo", "contours"]);
  assert.deepEqual(sourcesCarte({ ...vue, nh3: true }), ["ammoniac", "contours"]);
  assert.deepEqual(sourcesCarte({ ...vue, azote: true }), ["azote", "azoteStations", "corine", "contours"]);
  assert.deepEqual(sourcesCarte({ ...vue, feux: true }), ["feux", "fumee", "stations", "contours"]);
  assert.deepEqual(sourcesCarte({ ...vue, brume: true }), ["air", "stations", "contours", "relief", "reliefPres"]);
  const ind = sourcesCarte({ ...vue, modes: ["industrie"] });
  for (const id of ["industrie", "sols", "datacenters", "seveso", "accidents"] as const) assert.ok(ind.includes(id), id);
  assert.ok(sourcesCarte({ ...vue, modes: ["eau", "territoire"], waterKey: "tfa" }).includes("sise"));
  assert.ok(sourcesCarte({ ...vue, modes: ["rivieres"], trace: "reseau" }).includes("reseau"));
  assert.ok(sourcesCarte({ ...vue, modes: ["rivieres"], nappes: true, nappesNommees: true }).includes("contoursNappes"));
  assert.match(creditsHtml(["air"]), /href="https:\/\/open-meteo\.com/); // lien exigé par Open-Meteo
});

test("l'indice crédite les stations de l'air, pas le satellite", () => {
  assert.ok(COMMUNE_SOURCES.includes("stations"));
  assert.ok(!COMMUNE_SOURCES.includes("no2_sat"));
  assert.match(nomsLicences(["accidents"]), /BARPI/);
});

test("EOX : la mention porte l'année des images", () => {
  const [a2018, a2019] = eoxAnnees(2018, 2019);
  assert.match(a2018.attribution, /data 2017 & 2018/);
  assert.match(a2019.attribution, /data 2019\).*CC BY-NC-SA/);
});
