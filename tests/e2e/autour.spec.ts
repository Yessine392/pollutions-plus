import { expect, test, type Page } from "@playwright/test";
import { expectDrawn, open } from "./helpers";

// « Autour de chez moi » : une adresse ou la position, un rayon, ce qui s'y trouve ; la position ne s'écrit nulle part.
const LYON = { latitude: 45.75812, longitude: 4.83517 };
const adresse = (page: Page) =>
  page.route(/data\.geopf\.fr\/geocodage\/search/, (r) =>
    r.fulfill({ json: { features: [{ geometry: { type: "Point", coordinates: [4.835, 45.758] }, properties: { label: "10 Rue de la Charité 69002 Lyon", city: "Lyon", citycode: "69382", type: "housenumber" } }] } }),
  );
const nombre = async (page: Page) => page.evaluate(() => (!window.__carte ? -1 : window.__carte.getLayer("autour-pts") ? window.__carte.queryRenderedFeatures({ layers: ["autour-pts"] }).length : 0));

test("adresse : les environs s'ouvrent, le rayon les élargit, et le lien les rouvre", async ({ page }) => {
  const errors = await open(page, "/?vue=industrie");
  await adresse(page);
  await page.locator("#pp-search").fill("10 rue de la charité");
  await page.getByRole("option", { name: /Charité/ }).click();
  const zone = page.getByTestId("autour");
  await expect(zone.getByRole("heading")).toContainText("Dans un rayon de 2 km");
  await expect(page).toHaveURL(/[?&]r=2(&|$)/);
  await expectDrawn(page, ["autour-pts"]);
  const avant = await nombre(page);
  await zone.getByRole("slider").press("ArrowRight");
  await expect(zone.getByRole("heading")).toContainText("5 km");
  await expect.poll(() => nombre(page)).toBeGreaterThan(avant);
  // du plus proche au plus loin
  await zone.locator("li button").first().click();
  await expect(zone.locator("li[data-choisi]")).toHaveCount(1);
  await expect(page.locator(".pp-popup-autour")).toBeVisible();
  // une famille masquée quitte la liste et la carte
  const sols = zone.getByRole("button", { name: /^Sols pollués/ });
  await sols.click();
  await expect(sols).toHaveAttribute("aria-pressed", "false");
  await expect(page).toHaveURL(/[?&]r=5(&|$)/);
  await page.reload();
  await expect(zone.getByRole("heading")).toContainText("5 km");
  await expectDrawn(page, ["autour-pts"]);
  await page.keyboard.press("Escape");
  await expect(zone).toHaveCount(0);
  await expect.poll(() => nombre(page)).toBe(0);
  await expect(page).not.toHaveURL(/lat=/);
  expect(errors).toEqual([]);
});

test("un point cliqué sur la carte s'ouvre dans la liste ; à côté, l'adresse reste en place", async ({ page }) => {
  const errors = await open(page, "/?vue=eau&p=no3&echelle=communes&lat=45.758&lon=4.835&lieu=Lyon&insee=69123&r=2");
  await expectDrawn(page, ["autour-pts"]);
  const zone = page.getByTestId("autour");
  await expect(async () => {
    const c = await page.evaluate(() => {
      const f = window.__carte!.queryRenderedFeatures({ layers: ["autour-pts"] }) as { geometry: { coordinates: [number, number] } }[];
      return window.__carte!.project(f[0].geometry.coordinates);
    });
    await page.mouse.click(c.x, c.y);
    await expect(zone.locator("li[data-choisi]")).toBeInViewport({ timeout: 1500 });
  }).toPass();
  // un endroit du cercle sans aucun point
  const vide = await page.evaluate(() => {
    const m = window.__carte!;
    const pts = (m.queryRenderedFeatures({ layers: ["autour-pts"] }) as { geometry: { coordinates: [number, number] } }[]).map((f) => m.project(f.geometry.coordinates));
    const o = m.project([4.835, 45.758]);
    pts.push(o);
    for (let r = 40; r < 130; r += 10)
      for (let a = 0; a < 6.28; a += 0.3) {
        const p = { x: o.x + r * Math.cos(a), y: o.y + r * Math.sin(a) };
        if (pts.every((q) => Math.hypot(q.x - p.x, q.y - p.y) > 28)) return p;
      }
    return null;
  });
  expect(vide).not.toBeNull();
  await page.mouse.click(vide!.x, vide!.y);
  await expect(zone.locator("li[data-choisi]")).toHaveCount(0);
  await expect(page).toHaveURL(/lat=45\.75800/);
  expect(errors).toEqual([]);
});

test("eau de baignade : ses relevés s'ouvrent, et les refermer ramène aux environs", async ({ page }) => {
  // Miribel, au bord du plan d'eau
  const errors = await open(page, "/?vue=air&lat=45.803&lon=4.945&lieu=Miribel&r=2");
  const zone = page.getByTestId("autour");
  await zone.getByRole("button", { name: /MIRIBEL-PLAGE/ }).first().click();
  await zone.getByRole("button", { name: "Tous ses relevés" }).click();
  const fiche = page.locator("aside[aria-labelledby=pp-place-title]");
  await expect(fiche).toContainText("Escherichia coli");
  await fiche.getByRole("button", { name: "Fermer la fiche" }).click();
  await expect(zone.getByRole("heading")).toContainText("2 km");
  expect(errors).toEqual([]);
});

test("station d'épuration : sa fiche s'ouvre sur sa carte", async ({ page }) => {
  const errors = await open(page, "/?vue=air&lat=45.694&lon=4.85&lieu=Saint-Fons&r=2");
  const zone = page.getByTestId("autour");
  await zone.getByRole("button", { name: /SAINT FONS/ }).first().click();
  await zone.getByRole("button", { name: "Voir sa fiche" }).click();
  const fiche = page.locator("aside[aria-labelledby=pp-place-title]");
  await expect(fiche).toContainText("Équipement de traitement");
  await expect(page).toHaveURL(/p=steu/);
  expect(errors).toEqual([]);
});

test("position : rien dans l'adresse ni dans l'onglet, et l'IGN ne la reçoit qu'arrondie", async ({ page, context }) => {
  await context.grantPermissions(["geolocation"]);
  await context.setGeolocation({ ...LYON, accuracy: 900 });
  const errors = await open(page, "/?vue=air");
  const demandes: string[] = [];
  page.on("request", (r) => demandes.push(r.url() + (r.postData() ?? "")));
  await page.locator("#pp-search").locator("..").getByRole("button", { name: "Me localiser" }).click();
  const zone = page.getByTestId("autour");
  await expect(zone).toContainText("à 900 m près");
  await expect(zone.locator("li").first()).toBeVisible();
  await expect.poll(() => demandes.filter((u) => u.includes("geocodage/reverse")).length).toBeGreaterThan(0);
  expect(demandes.filter((u) => u.includes("45.7581") || u.includes("4.8351"))).toEqual([]);
  expect(demandes.find((u) => u.includes("geocodage/reverse"))).toContain("lat=45.758&lon=4.835&");
  expect(page.url()).not.toMatch(/lat=|lieu=|[?&]r=/);
  const range = await page.evaluate(() => JSON.stringify([{ ...sessionStorage }, { ...localStorage }]));
  expect(range).not.toMatch(/45\.75|Autour de moi/);
  await expect(page.getByRole("button", { name: /Vue satellite et avant/ })).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("menu « Autour de chez moi » : la carte dit quoi faire, et un refus de position aussi", async ({ page }) => {
  await open(page, "/?autour=1");
  const aide = page.getByRole("status").filter({ hasText: "Tapez votre adresse" });
  await expect(aide.filter({ visible: true })).toBeVisible();
  await page.locator("#pp-search").locator("..").getByRole("button", { name: "Me localiser" }).click();
  await expect(page.getByText(/Position (refusée|introuvable)/).filter({ visible: true })).toBeVisible();
});
