// Lot 1 des panels : guide OMS comparé à la bonne moyenne, nettoyage de l'observabilité. npm test
import assert from "node:assert/strict";
import { test } from "node:test";
import { dureeGuide, expositionGuide } from "../src/lib/guideOms.ts";
import { cleErreur, domaineReferent, erreurIgnoree, estRobot, lireEvenement, nettoyerMessage, normaliserPage } from "../src/lib/obs-core.ts";

test("guide OMS : un pic horaire ne suffit pas, c'est la moyenne qui compte", () => {
  assert.equal(dureeGuide("pm2_5"), 24);
  assert.equal(dureeGuide("ozone"), 8);
  // 23 heures à 10 µg/m³ et un pic à 40 : moyenne 11,25, sous le guide de 15
  const pm = [...Array(23).fill(10), 40];
  assert.ok(Math.abs(expositionGuide(pm, 0, "pm2_5")! - 11.25) < 1e-9);
  // départ décalé : seules les 24 heures à partir de maintenant comptent
  assert.equal(expositionGuide([100, 100, ...Array(24).fill(5)], 2, "pm2_5"), 5);
  // ozone : plus forte moyenne glissante sur 8 h
  const o3 = [...Array(8).fill(60), ...Array(8).fill(120), ...Array(8).fill(60)];
  assert.equal(expositionGuide(o3, 0, "ozone"), 120);
});

test("guide OMS : heures manquantes et série trop courte", () => {
  assert.equal(expositionGuide([], 0, "pm10"), null);
  assert.equal(expositionGuide(Array(10).fill(50), 0, "pm10"), null); // moins de 18 h sur 24
  const trous = [...Array(18).fill(20), ...Array(6).fill(null)];
  assert.equal(expositionGuide(trous, 0, "nitrogen_dioxide"), 20);
});

test("observabilité : pages sans requête ni ancre", () => {
  assert.equal(normaliserPage("/commune/35238?x=1#y"), "/commune/35238");
  assert.equal(normaliserPage("https://pollutions-plus.vercel.app/carte/?lat=48.1"), "/carte");
  assert.equal(normaliserPage("/"), "/");
  assert.equal(normaliserPage("/api/obs"), null);
  assert.equal(normaliserPage("//evil.example"), null);
  assert.equal(normaliserPage(42), null);
});

test("observabilité : domaine d'origine seul, rien pour une visite interne", () => {
  assert.equal(domaineReferent("https://www.google.com/search?q=pfas+rennes"), "google.com");
  assert.equal(domaineReferent("https://pollutions-plus.vercel.app/tendances"), "");
  assert.equal(domaineReferent(""), "");
  assert.equal(domaineReferent("pas une url"), "");
});

test("observabilité : messages d'erreur nettoyés et regroupés", () => {
  assert.equal(nettoyerMessage("Échec https://api.x.fr/a?token=abc pour moi@ex.fr\npile"), "Échec https://api.x.fr/a pour <e-mail>");
  assert.ok(erreurIgnoree("x", "chrome-extension://abc/inject.js"));
  assert.ok(erreurIgnoree("Script error.", ""));
  assert.ok(!erreurIgnoree("TypeError: a is undefined", "/_next/static/chunks/app.js:1:200"));
  const a = cleErreur({ origine: "client", message: "Index 12 hors limites", source: "/a.js:1:20" });
  const b = cleErreur({ origine: "client", message: "Index 40 hors limites", source: "/a.js:1:99" });
  assert.equal(a, b);
  assert.ok(estRobot("Mozilla/5.0 (compatible; Googlebot/2.1)"));
  assert.ok(estRobot(null));
  assert.ok(!estRobot("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Safari/604.1"));
});

test("observabilité : événements validés", () => {
  assert.deepEqual(lireEvenement({ t: "vue", page: "/tendances?a=1", ref: "https://bsky.app/x", ecran: "mobile" }), {
    t: "vue",
    page: "/tendances",
    ref: "bsky.app",
    src: "",
    ecran: "mobile",
  });
  assert.equal(lireEvenement({ t: "vue" }), null);
  assert.equal(lireEvenement({ t: "err", page: "/", message: "ResizeObserver loop limit exceeded" }), null);
  const e = lireEvenement({ t: "err", page: "/", message: "TypeError: x", source: "https://pollutions-plus.vercel.app/_next/a.js?v=3:1:2" });
  assert.deepEqual(e, { t: "err", page: "/", message: "TypeError: x", source: "/_next/a.js:1:2", origine: "client" });
});
