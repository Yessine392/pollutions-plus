// Tests de la diffusion : licences des sources, paramètres des cartes intégrables, code d'intégration
import assert from "node:assert/strict";
import { test } from "node:test";
import { LICENCES, SOURCES, attribution, credits } from "../src/lib/sources.ts";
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
