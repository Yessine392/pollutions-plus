// Banc de mesure des vues de la carte (hors CI) : pour chaque vue, temps jusqu'à ce que la carte
// soit au repos avec ses données, tâches longues du fil principal, octets et fichiers chargés.
// Processeur ralenti 4 fois (téléphone milieu de gamme) ; MOBILE=1 simule aussi le réseau 4G lent
// de Lighthouse (1,6 Mbit/s, 150 ms). Services externes simulés (tests/e2e/fixtures.mjs) ; /api/air y est
// servi non compressé, son poids est donc surestimé.
//
//   npm run build && npx next start -p 3000 &
//   node scripts/mesure_vues.mjs            (BASE=http://… pour une autre adresse, VUES=eau,air…)
import { chromium } from "@playwright/test";
import path from "node:path";
import { mockExternal } from "../tests/e2e/fixtures.mjs";

{
  const root = path.join(import.meta.dirname, "..");
  const BASE = process.env.BASE || "http://localhost:3000";
  const views = (
    process.env.VUES ||
    "air,eau,rivieres,nappes,industrie,territoire&p=pesticides,territoire&p=casias,territoire&p=radon,territoire&p=baignade,eau&echelle=communes,eau&echelle=dep"
  ).split(",");
  const browser = await chromium.launch();
  const out = [];
  for (const v of views) {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, serviceWorkers: "block" });
    await mockExternal(ctx, root);
    const page = await ctx.newPage();
    await page.addInitScript(() => {
      localStorage.setItem("pp-intro-vu", "1");
      window.__lt = 0;
      const iv = setInterval(() => {
        if (window.__carte) {
          clearInterval(iv);
          window.__carte.on("idle", () => (window.__idleAt = performance.now()));
        }
      }, 20);
      new PerformanceObserver((l) => {
        for (const e of l.getEntries()) window.__lt += e.duration - 50;
      }).observe({ type: "longtask", buffered: true });
    });
    const cdp = await ctx.newCDPSession(page);
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
    await cdp.send("Network.enable");
    if (process.env.MOBILE)
      await cdp.send("Network.emulateNetworkConditions", { offline: false, latency: 150, downloadThroughput: 1.6e6 / 8, uploadThroughput: 750e3 / 8 });
    const urls = new Map();
    let bytes = 0;
    let js = 0;
    cdp.on("Network.responseReceived", (e) => urls.set(e.requestId, e.response.url));
    cdp.on("Network.loadingFinished", (e) => {
      bytes += e.encodedDataLength;
      if (/\.js(\?|$)/.test(urls.get(e.requestId) || "")) js += e.encodedDataLength;
    });
    await page.goto(`${BASE}/?vue=${v}`, { waitUntil: "load" });
    await page.waitForLoadState("networkidle", { timeout: 120000 }).catch(() => {});
    await page
      .waitForFunction(() => window.__carte?.loaded() && window.__carte.areTilesLoaded(), null, { timeout: 120000 })
      .catch(() => {});
    await page.waitForTimeout(1000);
    const r = await page.evaluate(() => ({
      pret_ms: Math.round(window.__idleAt ?? -1),
      fcp_ms: Math.round(performance.getEntriesByType("paint").find((e) => e.name === "first-contentful-paint")?.startTime ?? -1),
      taches_longues_ms: Math.round(window.__lt),
    }));
    const files = [...urls.values()].filter((u) => u.includes("/data/")).map((u) => u.split("/data/")[1]);
    out.push({ vue: v, ...r, ko: Math.round(bytes / 1024), js_ko: Math.round(js / 1024), fichiers: files.join(" ") });
    await ctx.close();
  }
  await browser.close();
  console.table(out);
}
