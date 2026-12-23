import { expect, test, type Page } from "@playwright/test";
import { open } from "./helpers";

const haut = async (page: Page, sel: string) => (await page.locator(sel).boundingBox())!;

for (const [w, h] of [
  [390, 760],
  [360, 640],
  [320, 568],
]) {
  test(`téléphone ${w}×${h} : la carte garde plus de la moitié de l'écran`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h });
    await open(page, "/?vue=eau");
    const dock = page.getByRole("region", { name: "Réglages de la carte" });
    await expect(dock).toHaveAttribute("data-ouvert", "false");
    const barre = await haut(page, ".pp-barre");
    const libre = (await haut(page, ".pp-dock")).y - (barre.y + barre.height);
    expect(libre / h).toBeGreaterThan(0.5);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  });
}

test("téléphone : les réglages s'ouvrent, changent de vue et se referment", async ({ page }) => {
  const errors = await open(page, "/?vue=eau");
  const dock = page.getByRole("region", { name: "Réglages de la carte" });
  await page.getByRole("button", { name: "Réglages", exact: true }).click();
  await expect(dock).toHaveAttribute("data-ouvert", "true");
  await expect(dock.getByRole("button", { name: "PFAS", exact: true })).toBeVisible();
  await dock.getByRole("tab", { name: "Rivières" }).click();
  await expect(page).toHaveURL(/vue=rivieres/);
  await dock.getByRole("button", { name: "Fermer", exact: true }).click();
  await expect(dock).toHaveAttribute("data-ouvert", "false");
  // la poignée se glisse du doigt
  const p = (await dock.getByRole("button", { name: "Déplier les réglages" }).boundingBox())!;
  await page.mouse.move(p.x + 40, p.y + 10);
  await page.mouse.down();
  await page.mouse.move(p.x + 40, p.y - 120, { steps: 5 });
  await page.mouse.up();
  await expect(dock).toHaveAttribute("data-ouvert", "true");
  expect(errors).toEqual([]);
});

test("téléphone : la fiche d'un lieu remplace le volet, puis le rend", async ({ page }) => {
  await open(page, "/?vue=eau&lat=45.75&lon=4.85&lieu=Lyon&insee=69123");
  const dock = page.getByRole("region", { name: "Réglages de la carte" });
  const fiche = page.getByRole("complementary", { name: "Lyon" });
  await expect(fiche).toBeVisible();
  await expect(dock).toBeHidden();
  await fiche.getByRole("button", { name: "Fermer la fiche" }).click();
  await expect(dock).toBeVisible();
});

test("téléphone couché : la carte s'ouvre sans le panneau", async ({ page }) => {
  await page.setViewportSize({ width: 844, height: 390 });
  await open(page, "/?vue=eau");
  await expect(page.getByRole("region", { name: "Réglages de la carte" })).toBeHidden();
  await expect(page.getByRole("button", { name: "Afficher le panneau" })).toBeVisible();
});

test("téléphone : la mention des sources ne passe pas sous « Outre-mer », puis se replie", async ({ page }) => {
  await open(page, "/?vue=eau");
  const mention = page.locator(".maplibregl-ctrl-attrib");
  await expect(mention).toHaveClass(/maplibregl-compact-show/);
  const bouton = (await page.getByRole("button", { name: "Outre-mer", exact: true }).boundingBox())!;
  expect((await mention.boundingBox())!.x).toBeGreaterThanOrEqual(bouton.x + bouton.width);
  await expect(mention).not.toHaveClass(/maplibregl-compact-show/, { timeout: 15_000 });
});
