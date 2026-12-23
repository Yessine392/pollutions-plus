import { expect, test } from "@playwright/test";
import { expectRendu, open } from "./helpers";

// Protection contre la copie (src/lib/protection.ts). Elle ne s'applique pas à 127.0.0.1 : les tests passent par
// l'adresse pollutions.localhost, que Chromium envoie sur la même machine, ou par l'en-tête Host.
const HOTE = "pollutions-plus.vercel.app";
const NAVIGATEUR = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36";
const FICHIER = "/data/carte/eau-pfas.json";
const TUILE = "/data/rendus/pesticides/6/32/22.webp";

test("la carte s'affiche normalement avec la protection active", async ({ page, baseURL }) => {
  const refus: string[] = [];
  page.on("response", (r) => r.status() === 403 && refus.push(r.url()));
  const errors = await open(page, `http://pollutions.localhost:${new URL(baseURL!).port}/?vue=territoire`);
  await expectRendu(page, "pesticides");
  expect(refus).toEqual([]);
  expect(errors).toEqual([]);
});

test("carte intégrée sur un autre site : ses données se chargent", async ({ page, baseURL }) => {
  const site = `http://pollutions.localhost:${new URL(baseURL!).port}`;
  const statuts: number[] = [];
  page.on("response", (r) => r.url().includes("/data/") && statuts.push(r.status()));
  await open(page, "/licences"); // 127.0.0.1 joue le rôle du site d'un autre
  await page.evaluate((u) => {
    const f = document.createElement("iframe");
    f.src = u;
    f.width = "700";
    f.height = "500";
    document.body.prepend(f);
  }, `${site}/integrer/carte?theme=pfas`);
  await expect.poll(() => statuts.length).toBeGreaterThan(1);
  expect(statuts.every((s) => s === 200 || s === 304)).toBe(true);
});

test("robots d'IA et aspirateurs refusés, moteurs de recherche acceptés", async ({ request }) => {
  const statut = async (url: string, ua: string) => (await request.get(url, { headers: { host: HOTE, "user-agent": ua } })).status();
  for (const ua of ["GPTBot/1.3", "Mozilla/5.0 (compatible; ChatGPT-User/1.0)", "ClaudeBot/1.0", "Claude-User/1.0"]) {
    expect(await statut("/", ua), ua).toBe(403);
    expect(await statut("/commune/01276", ua), ua).toBe(403);
    expect(await statut("/robots.txt", ua), ua).toBe(200);
    expect(await statut("/licences", ua), ua).toBe(200);
  }
  expect(await statut("/classements", "HTTrack")).toBe(403);
  for (const ua of [NAVIGATEUR, "Mozilla/5.0 (compatible; Googlebot/2.1)", "facebookexternalhit/1.1", "pollutions-plus-veille"]) expect(await statut("/classements", ua), ua).toBe(200);
  // l'API publique, les flux et les intégrations restent ouverts aux outils
  for (const url of ["/api/v1/communes?q=lyon", "/integrer/commune/69123", "/sitemap.xml"]) expect(await statut(url, "curl/8.0"), url).toBe(200);
});

test("fichiers de /data : lisibles par le site, pas en direct", async ({ request }) => {
  const statut = async (url: string, headers: Record<string, string>) => (await request.get(url, { headers: { host: HOTE, "user-agent": NAVIGATEUR, ...headers } })).status();
  for (const url of [FICHIER, TUILE]) {
    expect(await statut(url, {})).toBe(403);
    expect(await statut(url, { "sec-fetch-site": "none" })).toBe(403);
    expect(await statut(url, { "sec-fetch-site": "cross-site", referer: "https://copie.example/" })).toBe(403);
    expect(await statut(url, { referer: `https://${HOTE}.copie.example/` })).toBe(403);
    expect(await statut(url, { "sec-fetch-site": "same-origin" })).toBe(200);
    expect(await statut(url, { referer: `https://${HOTE}/?vue=eau` })).toBe(200); // anciens navigateurs
  }
});

test("en-têtes : intégrations affichables partout, le reste seulement sur le site", async ({ request }) => {
  const h = async (u: string) => (await request.get(u)).headers();
  expect((await h("/"))["content-security-policy"]).toBe("frame-ancestors 'self'");
  expect((await h("/integrer/carte?theme=pfas"))["content-security-policy"]).toBe("frame-ancestors *");
  expect((await h("/"))["tdm-reservation"]).toBe("1");
  expect((await h("/api/v1/sources"))["tdm-reservation"]).toBeUndefined();
  expect(await (await request.get("/.well-known/tdmrep.json")).json()).toHaveLength(2);
  const robots = await (await request.get("/robots.txt")).text();
  expect(robots).toMatch(/User-Agent: GPTBot/);
  expect(robots).toMatch(/User-Agent: \*\nAllow: \//);
});
