import { expect, test, type Page } from "@playwright/test";
import { expectRendu, open } from "./helpers";

// Rouille, carton percé, étoffe, buvard et briques : la forme, sa version à plat, et le clic jusqu'au site.
const visible = (page: Page, id: string) => page.evaluate((l) => (window.__carte?.getLayer(l) ? window.__carte.getLayoutProperty(l, "visibility") : null), id);
const etoffe = (page: Page) => page.evaluate(() => !!(window.__carte?.getLayer("tissu") as { implementation?: { visible: boolean; prete: boolean } } | undefined)?.implementation?.visible);
const auCalme = (page: Page) => page.emulateMedia({ reducedMotion: "reduce" });

for (const [p, titre] of [["casias", "La rouille du passé"], ["lumiere-ext", "Éteindre, trou par trou"]])
  test(`${p} : en volume, puis à plat`, async ({ page }) => {
    await auCalme(page);
    const errors = await open(page, `/?vue=territoire&p=${p}`);
    const rendu = p === "casias" ? "rouille" : "carton";
    await expectRendu(page, rendu);
    await expect(page.getByRole("complementary", { name: "Ce que montre la carte" })).toContainText(titre);
    await page.getByRole("button", { name: "À plat", exact: true }).first().click();
    await expect.poll(() => visible(page, `rendu-${rendu}`)).not.toBe("visible");
    await expect.poll(() => page.evaluate(() => window.__carte!.getPaintProperty("tc-fill", "fill-opacity"))).not.toBe(0);
    expect(errors).toEqual([]);
  });

test("pesticides achetés et au robinet : l'étoffe est tissée, puis se lit à plat", async ({ page }) => {
  await auCalme(page);
  const errors = await open(page, "/?vue=territoire&p=x-pest");
  await expect.poll(() => etoffe(page), { timeout: 30_000 }).toBe(true);
  await expect(page.getByRole("complementary", { name: "Ce que montre la carte" })).toContainText("Ce que l'on verse, ce que l'on boit");
  await page.getByRole("button", { name: "À plat", exact: true }).first().click();
  await expect.poll(() => etoffe(page)).toBe(false);
  expect(errors).toEqual([]);
});

for (const [forme, autre] of [["buvard", "briques"], ["briques", "buvard"]])
  test(`${forme} : le bouton l'allume, l'adresse la retient, une seule forme à la fois`, async ({ page }) => {
    await auCalme(page);
    const errors = await open(page, "/?vue=industrie");
    await page.getByTestId(`${forme}-toggle`).click();
    await expectRendu(page, forme);
    await expect.poll(() => page.url()).toContain(`sites=${forme}`);
    await page.getByTestId(`${autre}-toggle`).click();
    await expectRendu(page, autre);
    await expect.poll(() => visible(page, `rendu-${forme}`)).not.toBe("visible");
    await expect(page.getByTestId(`${forme}-toggle`)).toHaveAttribute("aria-pressed", "false");
    await page.getByTestId(`${autre}-toggle`).click();
    await expect.poll(() => visible(page, `rendu-${autre}`)).not.toBe("visible");
    expect(errors).toEqual([]);
  });

test("buvard : cliquer un groupe l'approche, cliquer un site ouvre sa fiche", async ({ page }) => {
  await auCalme(page);
  await open(page, "/?vue=industrie&sites=buvard");
  await expectRendu(page, "buvard");
  type Couche = { implementation: { lots: { donnees: Float64Array }[] } };
  // la goutte la plus proche du centre de la carte
  const goutte = () =>
    page.evaluate(() => {
      const m = window.__carte!;
      const lot = (m.getLayer("volumes-pres") as unknown as Couche).implementation.lots[1].donnees;
      let [ici, d] = [{ x: 0, y: 0 }, Infinity];
      for (let o = 0; o < lot.length; o += 14) {
        const lat = (Math.atan(Math.exp((0.5 - lot[o + 1]) * 2 * Math.PI)) * 360) / Math.PI - 90;
        const p = m.project([lot[o] * 360 - 180, lat]);
        const e = Math.hypot(p.x - 800, p.y - 400);
        if (e < d) [ici, d] = [{ x: p.x, y: p.y }, e];
      }
      return ici;
    });
  await page.evaluate(() => window.__carte!.jumpTo({ center: [4.85, 45.74], zoom: 9 }));
  await expect.poll(() => page.evaluate(() => (window.__carte!.getLayer("volumes-pres") as unknown as Couche).implementation.lots.length)).toBe(2);
  await expect(async () => {
    const c = await goutte();
    await page.mouse.click(c.x, c.y);
    await expect(page.getByText("Site ou sol pollué").first()).toBeVisible({ timeout: 2500 });
  }).toPass({ timeout: 40_000 });
  expect(await page.evaluate(() => window.__carte!.getZoom())).toBeGreaterThan(9);
});
