import { expect, test, type Page } from "@playwright/test";
import { open } from "./helpers";

const dessine = (page: Page) =>
  page.evaluate(() => {
    const l = window.__carte?.getLayer("moulins") as { implementation?: { visible: boolean; drawn: boolean } } | undefined;
    return !!l?.implementation?.visible && l.implementation.drawn;
  });
/** Le moyeu d'un moulin à l'écran : le pied du lieu, plus la tige. */
const moyeu = (page: Page, nom: string) =>
  page.evaluate((n) => {
    const m = window.__carte!;
    const c = (m.getLayer("moulins") as unknown as { implementation: { lieux: { nom: string; lon: number; lat: number }[]; tetes: [number, number][] } }).implementation;
    const i = c.lieux.findIndex((l) => l.nom === n);
    const p = m.project([c.lieux[i].lon, c.lieux[i].lat]);
    return { x: p.x + c.tetes[i][0], y: p.y - c.tetes[i][1] };
  }, nom);

test("pesticides dans l'air : moulins, survol, fiche au clic, lien partageable", async ({ page }) => {
  const errors = await open(page, "/?vue=air");
  await page.getByRole("button", { name: /Pesticides dans l'air/ }).click();
  await expect.poll(() => dessine(page), { timeout: 30_000 }).toBe(true);
  await expect(page).toHaveURL(/moulins=1/);
  await expect(page.getByRole("complementary", { name: "Ce que montre la carte" }).getByRole("heading", { name: "Ce que le vent emporte" })).toBeVisible();
  await expect(page.getByTestId("moulins-panneau").getByText("Mont-Saint-Éloi")).toBeVisible();
  const p = await moyeu(page, "Beaune");
  await page.mouse.move(p.x - 1, p.y);
  await page.mouse.move(p.x, p.y);
  await expect(page.getByText(/Beaune · pic en octobre/)).toBeVisible();
  await page.mouse.click(p.x, p.y);
  await expect(page.getByRole("heading", { name: "Beaune" })).toBeVisible();
  await expect(page.getByText("Prosulfocarbe", { exact: true })).toBeVisible();
  await expect(page).toHaveURL(/releve=pesticides-air%3Abeaune/);
  await page.reload();
  await expect(page.getByRole("heading", { name: "Beaune" })).toBeVisible();
  expect(errors).toEqual([]);
});

test("pesticides dans l'air : à plat, puis retour aux concentrations", async ({ page }) => {
  await open(page, "/?vue=air&moulins=1");
  await expect.poll(() => dessine(page), { timeout: 30_000 }).toBe(true);
  const panneau = page.getByTestId("moulins-panneau");
  await panneau.getByRole("button", { name: "À plat" }).click();
  await expect(page).toHaveURL(/plat=1/);
  await expect(page.getByText(/Chaque disque est un lieu de mesure/)).toHaveCount(1);
  await page.getByRole("button", { name: "O₃", exact: true }).click();
  await expect(panneau).toBeHidden();
  await expect(page).not.toHaveURL(/moulins=1/);
  await expect.poll(() => dessine(page)).toBe(false);
});

test("pesticides dans l'air : sans fichier, le site le dit", async ({ page }) => {
  await page.route("**/data/pesticides-air.json", (r) => r.fulfill({ status: 404, body: "" }));
  await open(page, "/?vue=air&moulins=1");
  await expect(page.getByText("ne sont pas disponibles pour le moment")).toBeVisible();
  expect(await dessine(page)).toBe(false);
});

test("pesticides dans l'air au clavier : le viseur lit un moulin, Entrée ouvre sa fiche", async ({ page }) => {
  await open(page, "/?vue=air&moulins=1");
  await expect.poll(() => dessine(page), { timeout: 30_000 }).toBe(true);
  await page.locator(".maplibregl-canvas").first().focus();
  await page.keyboard.press("n");
  await expect(page.locator(".maplibregl-map > [role=status]").filter({ hasText: /pic en/ })).toHaveCount(1);
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/releve=pesticides-air/);
});

test("pesticides dans l'air et feux : une seule carte à la fois", async ({ page }) => {
  await open(page, "/?vue=air&moulins=1");
  await expect.poll(() => dessine(page), { timeout: 30_000 }).toBe(true);
  const [moulins, feux] = [page.getByRole("button", { name: /Pesticides dans l'air/ }), page.getByRole("button", { name: /Feux de forêt et leur fumée/ })];
  await feux.click();
  await expect(moulins).toHaveAttribute("aria-pressed", "false");
  await expect(page).toHaveURL(/feux=1/);
  await expect(page).not.toHaveURL(/moulins=1/);
  await expect.poll(() => dessine(page)).toBe(false);
  await moulins.click();
  await expect(feux).toHaveAttribute("aria-pressed", "false");
  await expect.poll(() => dessine(page)).toBe(true);
});
