// Banc de fluidité de la carte (hors CI) : téléphone simulé (390 × 844, processeur ralenti 4 fois), la carte
// glisse de près et l'on mesure chaque image. « pose » : calcul des volumes et des tuiles dans la page ;
// « dessin » : l'image entière, dessinée sans carte graphique, donc proportionnelle à ce que le processeur
// graphique d'un téléphone aurait à peindre. Seule la comparaison avant / après a un sens, pas la valeur.
//
//   npm run build && npx next start -p 3000 &
//   node scripts/mesure_fluidite.mjs        (BASE=http://…, VUES=territoire&p=pesticides,… ZOOM=9.2, DPR=2)
import { chromium } from "@playwright/test";
import path from "node:path";
import { mockExternal } from "../tests/e2e/fixtures.mjs";

const root = path.join(import.meta.dirname, "..");
const BASE = process.env.BASE || "http://localhost:3000";
const ZOOM = Number(process.env.ZOOM || 9.2);
const DPR = Number(process.env.DPR || 2);
const VUES = (process.env.VUES || "territoire&p=pesticides,territoire&p=artif,territoire&p=baignade,territoire&p=littoral,nappes,industrie,territoire&p=radon,territoire&p=casias").split(",");
const LIEU = { baignade: [-3.0, 47.6], littoral: [-3.0, 47.6], industrie: [4.85, 45.7] };

const med = (l, q = 0.5) => [...l].sort((a, b) => a - b)[Math.floor(q * (l.length - 1))];
const browser = await chromium.launch();
const out = [];
for (const v of VUES) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: DPR, isMobile: true, hasTouch: true, serviceWorkers: "block" });
  await mockExternal(ctx, root);
  const page = await ctx.newPage();
  await page.addInitScript(() => {
    localStorage.setItem("pp-intro-vu", "1");
    window.__longues = [];
    new PerformanceObserver((l) => window.__longues.push(...l.getEntries().map((e) => e.duration))).observe({ type: "longtask", buffered: true });
  });
  const cdp = await ctx.newCDPSession(page);
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
  await page.goto(`${BASE}/?vue=${v}`, { waitUntil: "load" });
  await page.waitForFunction(() => window.__carte?.loaded(), null, { timeout: 120000 });
  await page.waitForTimeout(1500);
  const ouverture = await page.evaluate(() => ({ n: window.__longues.length, max: Math.max(0, ...window.__longues) }));
  const lieu = LIEU[v.split("p=")[1] ?? v] ?? [1.2, 47.2];
  if (process.env.PROFIL) await cdp.send("Profiler.enable");
  await page.evaluate(({ lieu, z }) => window.__carte.jumpTo({ center: lieu, zoom: z }), { lieu, z: ZOOM });
  await page.waitForTimeout(3000);
  if (process.env.PROFIL) await cdp.send("Profiler.start");
  const r = await page.evaluate(async (images) => {
    const m = window.__carte;
    const gl = m.getCanvas().getContext("webgl2");
    const px = new Uint8Array(4);
    const [pose, dessin] = [[], []];
    window.__longues.length = 0;
    for (let k = 0; k < images; k++) {
      await new Promise((f) => requestAnimationFrame(f));
      const t0 = performance.now();
      m.panBy([4, 3], { duration: 0 });
      m.redraw();
      const t1 = performance.now();
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
      pose.push(t1 - t0);
      dessin.push(performance.now() - t0);
    }
    return { pose, dessin, longues: [...window.__longues], tampon: `${m.getCanvas().width}×${m.getCanvas().height}` };
  }, Number(process.env.IMAGES || 60));
  if (process.env.PROFIL) {
    const { profile } = await cdp.send("Profiler.stop");
    const self = new Map();
    const dt = profile.timeDeltas;
    const byId = new Map(profile.nodes.map((n) => [n.id, n]));
    profile.samples.forEach((s, i) => {
      const f = byId.get(s).callFrame;
      const k = `${f.functionName || "(anonyme)"} ${f.url.split("/").pop()}:${f.lineNumber}:${f.columnNumber}`;
      self.set(k, (self.get(k) ?? 0) + dt[i] / 1000);
    });
    console.log(v, [...self].sort((a, b) => b[1] - a[1]).slice(0, 12).map(([k, t]) => `\n  ${t.toFixed(0)} ms ${k}`).join(""));
  }
  if (process.env.IMAGE) await page.screenshot({ path: `${process.env.IMAGE}-${v.replace(/\W+/g, "_")}.png` });
  out.push({
    vue: v,
    "ouverture : pire blocage": Math.round(ouverture.max),
    "pose médiane": +med(r.pose).toFixed(1),
    "pose 95 %": +med(r.pose, 0.95).toFixed(1),
    "dessin médian": +med(r.dessin).toFixed(0),
    "dessin 95 %": +med(r.dessin, 0.95).toFixed(0),
    "blocages au glissement": r.longues.length,
    tampon: r.tampon,
  });
  await ctx.close();
}
await browser.close();
console.table(out);
