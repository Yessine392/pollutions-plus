// Alertes par commune : règles de déclenchement, résumé de la prévision, flux RSS
import assert from "node:assert/strict";
import { test } from "node:test";
import { alertesAir, alertesEau, niveauAtmo, niveauJour, parseCodes, parseTypes, resumeJours, rss, trierAlertes, type Hourly, type Jour } from "../src/lib/alertes-core.ts";
import { WATER } from "../src/lib/pollutants.ts";

test("eau : alerte si la dernière analyse dépasse, vigilance si seul le maximum dépasse", () => {
  const a = alertesEau(
    "69123",
    "Lyon",
    {
      pfas: { max: 0.3, last: 0.2, date: "2026-11-02", n: 4 },
      no3: { max: 60, last: 30, date: "2026-11-05", n: 6 },
      pest: { max: 0.1, last: 0.1, date: "2026-11-05", n: 2 },
    },
    WATER,
  );
  assert.equal(a.length, 2);
  const pfas = a.find((x) => x.id.includes("pfas"))!;
  assert.equal(pfas.level, "alerte");
  assert.equal(pfas.id, "69123-eau-pfas-2026-11-02");
  assert.match(pfas.texte, /2 fois la limite/);
  assert.equal(a.find((x) => x.id.includes("no3"))!.level, "vigilance");
  // exactement à la limite : pas d'alerte
  assert.equal(alertesEau("1", "X", { no3: { max: 50, last: 50, date: "2026-01-01", n: 1 } }, WATER).length, 0);
  assert.equal(alertesEau("1", "X", { pfas: null }, WATER).length, 0);
});

function hourly(day: string, v: Record<string, number>, hours = 24): Hourly {
  const time = Array.from({ length: hours }, (_, h) => `${day}T${String(h).padStart(2, "0")}:00`);
  const h: Hourly = { time };
  for (const [k, x] of Object.entries(v)) h[k] = time.map(() => x);
  return h;
}

test("prévision : moyenne pour les particules, maximum pour l'ozone, jours incomplets écartés", () => {
  const h = hourly("2026-12-18", { pm10: 40, ozone: 50 });
  (h.ozone as number[])[14] = 200;
  (h.pm10 as number[])[3] = 64; // moyenne = 41
  const j = resumeJours(h);
  assert.equal(j.length, 1);
  assert.equal(j[0].values.pm10, 41);
  assert.equal(j[0].values.ozone, 200);
  assert.equal(j[0].values.pm2_5, null);
  // jour à moitié couvert : aucune valeur, donc pas de jour du tout
  assert.equal(resumeJours(hourly("2026-12-18", { pm10: 80 }, 6)).length, 0);
});

test("air : vigilance au niveau mauvais, alerte au niveau très mauvais, rien pour les jours passés", () => {
  const jours: Jour[] = [
    { date: "2026-12-17", values: { pm10: 120 } },
    { date: "2026-12-18", values: { pm10: 60, ozone: 100 } },
    { date: "2026-12-19", values: { pm2_5: 55, grass_pollen: 120 } },
  ];
  const a = alertesAir("75056", "Paris", jours, "2026-12-18", false);
  assert.deepEqual(
    a.map((x) => [x.id, x.level]),
    [
      ["75056-air-pm10-2026-12-18", "vigilance"],
      ["75056-air-pm2_5-2026-12-19", "alerte"],
    ],
  );
  assert.match(a[0].titre, /aujourd'hui/);
  assert.match(a[1].titre, /pic de particules fines PM2,5 prévu le samedi 19 décembre/);
  const p = alertesAir("75056", "Paris", jours, "2026-12-18", true).filter((x) => x.kind === "pollen");
  assert.equal(p.length, 1);
  assert.equal(p[0].level, "alerte"); // 120 ≥ 2 × 50
});

test("indice ATMO : niveaux et pire polluant du jour", () => {
  assert.equal(niveauAtmo("pm2_5", 5), 0);
  assert.equal(niveauAtmo("pm2_5", 25), 2);
  assert.equal(niveauAtmo("pm2_5", 25.1), 3);
  assert.equal(niveauAtmo("ozone", 500), 5);
  assert.equal(niveauAtmo("pm10", null), null);
  assert.deepEqual(niveauJour({ date: "x", values: { pm10: 30, ozone: 140, pm2_5: null } }), { niveau: 3, polluant: "ozone" });
});

test("paramètres : codes INSEE et types d'alerte", () => {
  assert.deepEqual(parseCodes("75056, 69123,2A004,abc,75056,1234"), ["75056", "69123", "2A004"]);
  assert.deepEqual(parseCodes("75056%2C13055"), ["75056", "13055"]);
  assert.equal(parseCodes(Array.from({ length: 30 }, (_, i) => String(10000 + i)).join(",")).length, 20);
  assert.deepEqual(parseTypes(null), { eau: true, air: true, pollens: false });
  assert.deepEqual(parseTypes("pollens"), { eau: false, air: false, pollens: true });
});

test("flux RSS : XML échappé, une entrée par alerte, alertes en tête", () => {
  const a = trierAlertes([
    ...alertesEau("01001", "L'Abergement <test>", { no3: { max: 60, last: 30, date: "2026-11-05", n: 6 } }, WATER),
    ...alertesEau("01001", "L'Abergement <test>", { pfas: { max: 0.3, last: 0.2, date: "2026-10-02", n: 4 } }, WATER),
  ]);
  assert.equal(a[0].level, "alerte");
  const xml = rss({ site: "https://ex.fr", titre: "Alertes & co", self: "/rss/01001", lien: "/commune/01001", alertes: a, now: new Date("2026-12-18T10:00:00Z") });
  assert.equal((xml.match(/<item>/g) ?? []).length, 2);
  assert.ok(xml.includes("Alertes &amp; co"));
  assert.ok(xml.includes("&lt;test&gt;"));
  assert.ok(!xml.includes("<test>"));
  assert.ok(xml.includes("<guid isPermaLink=\"false\">01001-eau-pfas-2026-10-02</guid>"));
  assert.ok(xml.includes("https://ex.fr/commune/01001"));
});

test("notifications : quelles alertes, et vers quels services", async () => {
  const { notifiable, pushEndpointOk } = await import("../src/lib/alertes-core.ts");
  assert.equal(notifiable({ level: "vigilance", kind: "eau" }), false);
  assert.equal(notifiable({ level: "alerte", kind: "eau" }), true);
  assert.equal(notifiable({ level: "vigilance", kind: "air" }), true);
  assert.ok(pushEndpointOk("https://fcm.googleapis.com/fcm/send/abc:def"));
  assert.ok(pushEndpointOk("https://updates.push.services.mozilla.com/wpush/v2/gAAA"));
  assert.ok(pushEndpointOk("https://web.push.apple.com/QAbc"));
  assert.ok(pushEndpointOk("https://db5p.notify.windows.com/w/?token=x"));
  assert.ok(!pushEndpointOk("http://fcm.googleapis.com/x"));
  assert.ok(!pushEndpointOk("https://169.254.169.254/latest"));
  assert.ok(!pushEndpointOk("https://fcm.googleapis.com.evil.fr/x"));
  assert.ok(!pushEndpointOk("pas une adresse"));
});
