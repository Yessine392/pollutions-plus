import { expect, test, type Page } from "@playwright/test";
import { open } from "./helpers";

// Gaz à effet de serre en ballons : dessinés en direct à tous les zooms, cliquables, avec une version à plat.
type Couche = { implementation?: { dessines: number } };
const dessines = (page: Page) => page.evaluate(() => (window.__carte?.getLayer("volumes-pres") as Couche | undefined)?.implementation?.dessines ?? 0);

test("un bouquet par département de loin, par intercommunalité de près, et la légende suit", async ({ page }) => {
  const errors = await open(page, "/?vue=territoire&p=ges");
  await expect.poll(() => dessines(page), { timeout: 30_000 }).toBeGreaterThan(500);
  const loin = await dessines(page);
  const cartouche = page.getByRole("complementary", { name: "Ce que montre la carte" });
  await expect(cartouche).toContainText(/1 ballon = 500\s000 tonnes/);
  await page.evaluate(() => window.__carte!.jumpTo({ center: [4.85, 45.75], zoom: 9 }));
  await expect.poll(() => dessines(page)).toBeGreaterThan(loin * 2);
  await expect(cartouche).toContainText(/1 ballon = 50\s000 tonnes/);
  expect(errors).toEqual([]);
});

test("cliquer un bouquet ouvre sa fiche, et la carte reste à l'échelle des départements", async ({ page }) => {
  await open(page, "/?vue=territoire&p=ges");
  await expect.poll(() => dessines(page), { timeout: 30_000 }).toBeGreaterThan(500);
  await page.evaluate(() => window.__carte!.jumpTo({ center: [5.2, 43.9], zoom: 6 }));
  await expect(async () => {
    await page.mouse.move(637, 330);
    await page.mouse.move(640, 330);
    await expect(page.locator(".pp-popup")).toContainText("Bouches-du-Rhône", { timeout: 800 });
  }).toPass();
  await page.mouse.click(640, 330);
  await expect(page.getByRole("heading", { name: "Bouches-du-Rhône" })).toBeVisible();
  await expect(page.getByText("D'abord : industrie")).toBeVisible();
  await expect(page).toHaveURL(/releve=ges/);
  await page.waitForTimeout(2500);
  expect(await page.evaluate(() => (window.__carte as unknown as { getZoom(): number }).getZoom())).toBeLessThan(7.2);
});

test("la version à plat colore les communes, sans ballon", async ({ page }) => {
  const errors = await open(page, "/?vue=territoire&p=ges&plat=1");
  await expect.poll(() => page.evaluate(() => (window.__carte?.getLayer("tc-fill-fr") ? window.__carte.getLayoutProperty("tc-fill-fr", "visibility") : null)), { timeout: 30_000 }).toBe("visible");
  expect(await dessines(page)).toBe(0);
  await expect(page.getByRole("heading", { name: "Ce que la France envoie dans l'air" })).toBeVisible();
  expect(errors).toEqual([]);
});
