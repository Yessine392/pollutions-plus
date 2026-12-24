import { expect, test, type Page } from "@playwright/test";
import { open } from "./helpers";

type Lichens = { visible: boolean; drawn: boolean; niveau: number; pousse: number; plat: boolean; centres(): [number, number][] };
const lichens = (page: Page) =>
  page.evaluate(() => {
    const i = (window.__carte?.getLayer("azote-lichens") as unknown as { implementation?: Lichens } | undefined)?.implementation;
    return i ? { on: i.visible && i.drawn, niveau: i.niveau, pousse: i.pousse, plat: i.plat, n: i.centres().length } : null;
  });
const dessine = async (page: Page) => (await lichens(page))?.on ?? false;
const pousse = (page: Page) => expect.poll(async () => (await lichens(page))?.pousse, { timeout: 30_000 }).toBe(1);

test("azote : les lichens poussent, passent à plat, et laissent la place aux concentrations", async ({ page }) => {
  const errors = await open(page, "/?vue=air");
  await page.getByRole("button", { name: /Azote qui retombe sur les bois/ }).click();
  await pousse(page);
  await expect(page).toHaveURL(/azote=1/);
  await expect(page.getByRole("complementary", { name: "Ce que montre la carte" }).getByRole("heading", { name: "Ce qui retombe sur les bois" })).toBeVisible();
  const panneau = page.getByTestId("azote-panneau");
  await expect(panneau.getByText("Nord", { exact: true })).toBeVisible();

  await panneau.getByRole("button", { name: "À plat" }).click();
  await expect(page).toHaveURL(/plat=1/);
  await expect.poll(async () => (await lichens(page))?.plat).toBe(true);
  expect(await dessine(page)).toBe(true);

  await page.getByRole("button", { name: /Ammoniac des élevages et des champs/ }).click();
  await expect(panneau).toBeHidden();
  await expect(page).not.toHaveURL(/azote=1/);
  await expect.poll(() => dessine(page)).toBe(false);
  expect(errors).toEqual([]);
});

test("azote : en approchant, les lichens restent et se partagent", async ({ page }) => {
  await open(page, "/?vue=air&azote=1");
  await pousse(page);
  const loin = (await lichens(page))!.niveau;
  for (const zoom of [9, 13]) {
    await page.evaluate((z) => window.__carte!.jumpTo({ center: [2.9, 49.37], zoom: z }), zoom);
    await expect.poll(async () => (await lichens(page))?.niveau).toBeGreaterThan(loin);
    const l = (await lichens(page))!;
    expect(l).toMatchObject({ on: true, plat: false });
    expect(l.n).toBeGreaterThan(10);
  }
});

test("azote : un clic sur un lichen ouvre sa fiche, l'adresse la retrouve", async ({ page }) => {
  await open(page, "/?vue=air&azote=1");
  await pousse(page);
  // le lichen le plus proche du centre du pays
  const p = await page.evaluate(() => {
    const c = window.__carte!;
    const i = (c.getLayer("azote-lichens") as unknown as { implementation: Lichens }).implementation;
    const [lon, lat] = i.centres().sort((a, b) => Math.hypot(a[0] - 3.4, a[1] - 47.1) - Math.hypot(b[0] - 3.4, b[1] - 47.1))[0];
    return c.project([lon, lat]);
  });
  await page.mouse.move(p.x, p.y);
  await page.mouse.move(p.x + 1, p.y);
  await expect(page.getByText(/kg d'azote par hectare, dont \d+ % venus de l'ammoniac/)).toBeVisible();
  await page.mouse.click(p.x + 1, p.y);
  const fiche = page.getByRole("complementary", { name: "Nièvre" });
  await expect(fiche).toBeVisible();
  await expect(fiche.getByText("Un calcul, pas une mesure")).toBeVisible();
  await expect(page).toHaveURL(/releve=azote/);
  await page.reload();
  await expect(fiche).toBeVisible();
});

test("azote : sans fichier, le site le dit et garde la carte des concentrations", async ({ page }) => {
  await page.route("**/data/azote.json", (r) => r.fulfill({ status: 404, body: "" }));
  await open(page, "/?vue=air&azote=1");
  await expect(page.getByText("La carte de l'azote déposé n'est pas disponible")).toBeVisible();
  expect(await dessine(page)).toBe(false);
});
