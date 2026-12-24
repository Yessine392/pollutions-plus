import { expect, test } from "@playwright/test";
import { open } from "./helpers";

test("Lyon sur téléphone : le panneau, la ville et la fiche tiennent à l'écran", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  const errors = await open(page, "/?vue=air&lyon=air");
  await expect.poll(() => page.evaluate(() => window.__lyon?.couche.vague), { timeout: 45_000 }).toBe(1);
  const vue = page.getByRole("dialog", { name: "Lyon, rue par rue" });
  const { width, height } = page.viewportSize()!;
  const fiche = vue.getByRole("complementary");
  await page.evaluate(() => window.__lyon!.map.jumpTo({ center: [4.85372, 45.76105], zoom: 17 }));
  await page.touchscreen.tap(width / 2, (height + 150) / 2);
  await expect(fiche).toBeVisible();
  const b = (await fiche.boundingBox())!;
  expect(b.x).toBeGreaterThanOrEqual(0);
  expect(b.x + b.width).toBeLessThanOrEqual(width);
  expect(b.y + b.height).toBeLessThanOrEqual(height);
  const panneau = (await vue.locator("section").boundingBox())!;
  expect(panneau.y + panneau.height).toBeLessThan(height * 0.45);
  await vue.getByRole("button", { name: "Retour à la France" }).click();
  await expect(vue).toBeHidden();
  expect(errors).toEqual([]);
});
