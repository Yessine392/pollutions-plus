import { expect, test } from "@playwright/test";
import { open } from "./helpers";

test("la France entière s'ouvre à droite du panneau, sur le socle en relief", async ({ page }) => {
  const errors = await open(page, "/?vue=eau&p=no3");
  await page.waitForFunction(() => !!window.__carte?.getLayer("ombrage") && !!window.__carte.getLayer("socle"));
  const [brest, corse] = await page.evaluate(() => [window.__carte!.project([-4.8, 48.4]), window.__carte!.project([9.5, 42])]);
  const panneau = await page.locator(".pp-panel").first().boundingBox();
  expect(brest.x).toBeGreaterThan(panneau!.x + panneau!.width);
  expect(corse.x).toBeLessThan(1280);
  expect(corse.y).toBeLessThan(800);
  expect(errors).toEqual([]);
});

test("les libellés des valeurs extrêmes ne se recouvrent pas", async ({ page }) => {
  await open(page, "/?vue=nappes&p=no3&echelle=creux");
  await expect(page.locator(".pp-annot[data-pos]").first()).toBeAttached();
  await page.waitForTimeout(2500); // apparition en cascade
  const boites = await page.evaluate(() =>
    [...document.querySelectorAll('.pp-annot:not([data-pos="point"], [data-pos="off"]) .pp-annot-txt')].map((e) => e.getBoundingClientRect().toJSON() as DOMRect),
  );
  expect(boites.length).toBeGreaterThan(1);
  for (const [i, a] of boites.entries())
    for (const b of boites.slice(i + 1)) expect(a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top).toBe(true);
});
