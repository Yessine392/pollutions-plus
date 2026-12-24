import { expect, test, type Page } from "@playwright/test";
import { open } from "./helpers";

type Bache = { visible: boolean; drawn: boolean; taille: number; gonfle: number; plat: boolean };
const bache = (page: Page) =>
  page.evaluate(() => {
    const i = (window.__carte?.getLayer("ammoniac-bache") as unknown as { implementation?: Bache } | undefined)?.implementation;
    return i ? { on: i.visible && i.drawn, taille: i.taille, gonfle: i.gonfle, plat: i.plat } : null;
  });
const dessine = async (page: Page) => (await bache(page))?.on ?? false;

test("ammoniac : la bâche gonfle, passe à plat, et laisse la place aux concentrations", async ({ page }) => {
  const errors = await open(page, "/?vue=air");
  await page.getByRole("button", { name: /Ammoniac des élevages et des champs/ }).click();
  await expect.poll(() => dessine(page), { timeout: 30_000 }).toBe(true);
  await expect.poll(async () => (await bache(page))?.gonfle, { timeout: 30_000 }).toBe(1);
  await expect(page).toHaveURL(/nh3=1/);
  const cartouche = page.getByRole("complementary", { name: "Ce que montre la carte" });
  await expect(cartouche.getByRole("heading", { name: "L'air qui gonfle" })).toBeVisible();
  const panneau = page.getByTestId("ammoniac-panneau");
  await expect(panneau.getByText("Côtes-d'Armor")).toBeVisible();

  await panneau.getByRole("button", { name: "À plat" }).click();
  await expect(page).toHaveURL(/plat=1/);
  await expect(cartouche.getByRole("heading", { name: "D'où s'échappe l'ammoniac" })).toBeVisible();
  await expect.poll(async () => (await bache(page))?.gonfle, { timeout: 30_000 }).toBe(0);

  await page.getByRole("button", { name: "O₃", exact: true }).click();
  await expect(panneau).toBeHidden();
  await expect(page).not.toHaveURL(/nh3=1/);
  await expect.poll(() => dessine(page)).toBe(false);
  expect(errors).toEqual([]);
});

test("ammoniac : en approchant, le volume reste et la maille s'affine", async ({ page }) => {
  await open(page, "/?vue=air&nh3=1");
  await expect.poll(async () => (await bache(page))?.gonfle, { timeout: 30_000 }).toBe(1);
  expect((await bache(page))?.taille).toBe(3);
  await page.evaluate(() => window.__carte!.jumpTo({ center: [-2.7, 48.3], zoom: 10 }));
  await expect.poll(async () => (await bache(page))?.taille).toBe(1);
  expect(await bache(page)).toMatchObject({ on: true, gonfle: 1, plat: false });
});

test("ammoniac : un clic sur un carreau ouvre sa fiche, l'adresse la retrouve", async ({ page }) => {
  await open(page, "/?vue=air&nh3=1");
  await expect.poll(async () => (await bache(page))?.gonfle, { timeout: 30_000 }).toBe(1);
  const p = await page.evaluate(() => window.__carte!.project([3.4, 47.1]));
  await page.mouse.move(p.x, p.y);
  await page.mouse.move(p.x + 1, p.y);
  await expect(page.getByText(/t par km², dont \d+ % des bâtiments/)).toBeVisible();
  await page.mouse.click(p.x + 1, p.y);
  const fiche = page.getByRole("complementary", { name: "Nièvre" });
  await expect(fiche).toBeVisible();
  await expect(fiche.getByText("Une estimation, pas une mesure")).toBeVisible();
  await expect(page).toHaveURL(/releve=ammoniac/);
  await page.reload();
  await expect(fiche).toBeVisible();
});

test("ammoniac : sans fichier, le site le dit et garde la carte des concentrations", async ({ page }) => {
  await page.route("**/data/ammoniac.json", (r) => r.fulfill({ status: 404, body: "" }));
  await open(page, "/?vue=air&nh3=1");
  await expect(page.getByText("La carte de l'ammoniac n'est pas disponible")).toBeVisible();
  expect(await dessine(page)).toBe(false);
});
