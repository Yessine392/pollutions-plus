import { expect, test } from "@playwright/test";
import { expectDrawn, open } from "./helpers";

test("téléphone : le cercle tient au-dessus de la fiche, sans défilement horizontal", async ({ page }) => {
  const errors = await open(page, "/?vue=air&lat=45.758&lon=4.835&lieu=Lyon&insee=69123&r=2");
  await expectDrawn(page, ["autour-pts"]);
  const fiche = page.locator("aside[aria-labelledby=pp-place-title]");
  await expect
    .poll(async () => {
      const haut = (await fiche.boundingBox())!.y;
      const [n, s, o, e] = await page.evaluate(() => {
        const m = window.__carte!;
        return [m.project([4.835, 45.776]).y, m.project([4.835, 45.74]).y, m.project([4.8093, 45.758]).x, m.project([4.8607, 45.758]).x];
      });
      return n > 60 && s < haut && o > 0 && e < page.viewportSize()!.width;
    })
    .toBe(true);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  expect(errors).toEqual([]);
});
