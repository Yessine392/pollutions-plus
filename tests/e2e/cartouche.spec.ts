import { expect, test } from "@playwright/test";
import { open } from "./helpers";

// Habillage façon mapped.earth : cartouche éditorial, France détachée, relief des territoires.

const vis = (page: import("@playwright/test").Page, id: string) => page.evaluate((i) => window.__carte?.getLayoutProperty(i, "visibility"), id);

test("cartouche : titre, codage et chiffre clé de la vue ; France détachée", async ({ page }) => {
  const errors = await open(page, "/?vue=eau&p=pfas");
  const c = page.getByRole("complementary", { name: "Ce que montre la carte" });
  await expect(c.getByRole("heading", { name: "PFAS dans l'eau du robinet" })).toBeVisible();
  await expect(c).toContainText("Rien d'autre n'est codé");
  await expect(c).toContainText("au-dessus de la limite");
  await expect.poll(() => vis(page, "masque-voile")).toBe("visible");
  await page.getByRole("tab", { name: "Industrie", exact: true }).click();
  await expect(c.getByRole("heading", { name: /Rejets de/ })).toBeVisible();
  expect(errors).toEqual([]);
});

test("relief : les départements s'élèvent et la carte s'incline", async ({ page }) => {
  const errors = await open(page, "/?vue=rivieres&p=no3&echelle=dep");
  const relief = page.getByRole("switch", { name: "Relief" });
  await relief.click();
  await expect(relief).toHaveAttribute("aria-checked", "true");
  await expect.poll(() => vis(page, "terr-dep-relief")).toBe("visible");
  // l'aplat reste pour le survol, mais transparent
  await expect.poll(() => page.evaluate(() => (window.__carte as unknown as { getPaintProperty(l: string, p: string): unknown }).getPaintProperty("terr-dep-fill", "fill-opacity"))).toBe(0);
  await expect.poll(() => page.evaluate(() => window.__carte?.getPitch() ?? 0), { timeout: 20_000 }).toBeGreaterThan(30);
  await relief.click();
  await expect.poll(() => vis(page, "terr-dep-relief")).toBe("none");
  expect(errors).toEqual([]);
});

test("relief de la maille : des colonnes hexagonales", async ({ page }) => {
  const errors = await open(page, "/?vue=eau&p=no3&echelle=hex");
  await page.getByRole("switch", { name: "Relief" }).click();
  await expect.poll(() => vis(page, "hex-relief")).toBe("visible");
  await expect(page.getByRole("complementary", { name: "Ce que montre la carte" })).toContainText("en relief");
  expect(errors).toEqual([]);
});

test("annotations : les valeurs les plus fortes sont nommées sur la carte", async ({ page }) => {
  const errors = await open(page, "/?vue=industrie");
  const annots = page.locator(".pp-annot");
  await expect(annots).toHaveCount(4);
  await expect(annots.first().locator(".pp-annot-val")).toContainText("t");
  // aplats par département : plus d'annotations ponctuelles
  await page.goto("/?vue=eau&p=no3&echelle=dep");
  await expect(page.locator(".pp-annot")).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("cadran du temps : les 24 mois des rivières tournent sur un anneau des mois", async ({ page }) => {
  const errors = await open(page, "/?vue=rivieres&p=no3");
  await page.getByRole("button", { name: /Rejouer les/ }).click();
  const cadran = page.locator("svg.pp-cadran");
  await expect(cadran).toBeVisible();
  await expect(cadran.locator(".pp-cadran-grad")).toHaveCount(12);
  await page.getByRole("button", { name: /Pause/ }).first().click();
  expect(errors).toEqual([]);
});
