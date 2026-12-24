import { expect, test, type Page } from "@playwright/test";
import { open } from "./helpers";

type Etat = { drawn: boolean; onde: number; rang: number; plat: number };
const etat = (page: Page) =>
  page.evaluate(() => {
    const i = (window.__carte?.getLayer("filtres") as unknown as { implementation?: Etat } | undefined)?.implementation;
    return i ? { drawn: i.drawn, onde: i.onde, rang: i.rang, plat: i.plat } : null;
  });
const pret = (page: Page) => expect.poll(async () => (await etat(page))?.onde, { timeout: 30_000 }).toBe(1);

test("voisins : les filtres se posent, se divisent en zoomant et passent à plat", async ({ page }) => {
  const errors = await open(page, "/visualisations/voisins");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(/Un an d'air dans un filtre/);
  await pret(page);
  expect(await etat(page)).toMatchObject({ drawn: true, rang: 0, plat: 0 });
  await page.evaluate(() => window.__carte!.jumpTo({ center: [9.2, 45.5], zoom: 8 }));
  await expect.poll(async () => (await etat(page))?.rang).toBe(3);
  expect((await etat(page))?.plat).toBe(0);
  await page.getByRole("button", { name: "À plat" }).click();
  await expect.poll(async () => (await etat(page))?.plat).toBe(1);
  expect(errors).toEqual([]);
});

test("voisins : un clic ouvre la fiche du filtre, la rangée des pays amène au pays", async ({ page }) => {
  await open(page, "/visualisations/voisins");
  await pret(page);
  const p = await page.evaluate(() => {
    const r = window.__carte!.getCanvas().getBoundingClientRect();
    const q = window.__carte!.project([9.19, 45.46]);
    return { x: r.left + q.x, y: r.top + q.y };
  });
  await page.mouse.click(p.x, p.y);
  const fiche = page.getByTestId("fiche-filtre");
  await expect(fiche).toContainText("Italie");
  await expect(fiche).toContainText("au-dessus de la limite européenne de 2030");
  await fiche.getByRole("button", { name: "Fermer la fiche" }).click();
  await expect(fiche).toBeHidden();
  const avant = await page.evaluate(() => window.__carte!.getZoom());
  await page.getByRole("button", { name: /^Belgique/ }).click();
  await expect.poll(() => page.evaluate(() => window.__carte!.getZoom())).toBeGreaterThan(avant + 1);
  await page.getByText("Voir les chiffres en tableau").click();
  await expect(page.locator("details table tbody tr")).toHaveCount(8);
});

test("voisins : au clavier, le viseur lit un filtre et Entrée ouvre sa fiche", async ({ page }) => {
  await open(page, "/visualisations/voisins");
  await pret(page);
  await page.getByTestId("carte-voisins").locator("canvas").focus();
  await page.keyboard.press("n");
  await expect(page.getByTestId("carte-voisins").getByRole("status").filter({ hasText: "µg/m³" })).toHaveCount(1);
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("fiche-filtre")).toBeVisible();
});
