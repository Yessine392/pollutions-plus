import { expect, test } from "@playwright/test";
import { open } from "./helpers";

// « Qui vit à côté des usines ? » : les maisons sur la carte, puis le récit.
type Couche = { implementation?: { dessines: number } };
type Village = { columns: string[]; rows: (string | number)[][] };

for (const theme of ["papier", "sombre"])
  test(`maisons, fond ${theme} : dès la France entière, et un clic ouvre la fiche de la commune`, async ({ page, request }) => {
    const d: Village = await (await request.get("/data/niveau_vie.json")).json();
    const [x, y] = ["lon", "lat"].map((c) => Number(d.rows.find((r) => r[0] === "59350")![d.columns.indexOf(c)]));
    await page.addInitScript((t) => localStorage.setItem("pp-theme", t), theme);
    const errors = await open(page, "/?vue=territoire&p=niveau");
    await expect(page.locator("aside[aria-label='Ce que montre la carte'] h2")).toHaveText("Qui vit à côté des usines ?");
    await expect.poll(() => page.evaluate(() => (window.__carte?.getLayer("volumes-pres") as Couche | undefined)?.implementation?.dessines ?? 0), { timeout: 30_000 }).toBeGreaterThan(200);
    await page.evaluate((c) => window.__carte!.jumpTo({ center: c as [number, number], zoom: 11 }), [x, y]);
    const c = await page.evaluate((l) => window.__carte!.project(l as [number, number]), [x, y]);
    // le toit, pas seulement le pied
    await expect(async () => {
      await page.mouse.move(c.x + 3, c.y - 8);
      await page.mouse.move(c.x, c.y - 8);
      await expect(page.locator(".pp-popup")).toContainText("Lille", { timeout: 800 });
    }).toPass();
    const fiche = page.locator("aside[aria-labelledby=pp-place-title]");
    await expect(async () => {
      if (await fiche.count()) return;
      await page.mouse.click(c.x, c.y - 8);
      await expect(fiche).toBeVisible({ timeout: 1500 });
    }).toPass();
    await expect(fiche).toContainText("Lille");
    await expect(fiche).toContainText("Niveau de vie");
    expect(errors).toEqual([]);
  });

test("maisons : à plat, la carte se colore par commune", async ({ page }) => {
  const errors = await open(page, "/?vue=territoire&p=niveau&plat=1");
  await expect.poll(() => page.evaluate(() => (window.__carte?.getLayer("tc-fill-fr") ? window.__carte.queryRenderedFeatures({ layers: ["tc-fill-fr"] }).length : 0)), { timeout: 30_000 }).toBeGreaterThan(1000);
  // les couleurs attendent les données : la carte ne doit pas rester grise une fois le fichier arrivé
  await expect.poll(() => page.evaluate(() => Array.isArray(window.__carte!.getPaintProperty("tc-fill-fr", "fill-color")))).toBe(true);
  expect(errors).toEqual([]);
});

test("récit des maisons : le dessin suit le texte, et mène à la carte", async ({ page }) => {
  const errors = await open(page, "/recits/niveau-de-vie");
  const village = page.getByTestId("village");
  await expect(village).toHaveAttribute("data-etat", "pret");
  for (const i of [1, 3, 7]) {
    await page.locator("section[data-i]").nth(i).evaluate((e) => e.scrollIntoView({ block: "center" }));
    await expect(village).toHaveAttribute("data-etape", String(i));
  }
  await page.getByRole("link", { name: /Explorer sur la carte · / }).click();
  await expect(page).toHaveURL(/p=niveau/);
  expect(errors).toEqual([]);
});
