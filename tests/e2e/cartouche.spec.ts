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
  await expect.poll(() => vis(page, "terr-dep-fill")).toBe("none");
  await expect.poll(() => page.evaluate(() => window.__carte?.getPitch() ?? 0), { timeout: 10_000 }).toBeGreaterThan(30);
  await relief.click();
  await expect.poll(() => vis(page, "terr-dep-fill")).toBe("visible");
  expect(errors).toEqual([]);
});
