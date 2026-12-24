import { expect, test, type Page } from "@playwright/test";
import { open } from "./helpers";

const etat = (page: Page) =>
  page.evaluate(() => {
    const l = window.__lyon;
    return l ? { leve: l.couche.drawn && l.couche.vague === 1, volume: l.couche.volume, choisi: l.couche.choisi, pitch: Math.round(l.map.getPitch()) } : null;
  });
const levee = (page: Page) => expect.poll(async () => (await etat(page))?.leve, { timeout: 45_000 }).toBe(true);
const vue = (page: Page) => page.getByRole("dialog", { name: "Lyon, rue par rue" });

test.beforeEach(async ({ page }) => page.emulateMedia({ reducedMotion: "reduce" }));

test("Lyon : on y entre depuis la vue Air, on change de pollution, on revient à la France", async ({ page }) => {
  const errors = await open(page, "/?vue=air");
  await page.getByRole("button", { name: /Lyon rue par rue/ }).click();
  await levee(page);
  await expect(page).toHaveURL(/lyon=air/);
  await expect(vue(page).getByText(/moyenne 2025, en µg\/m³/)).toBeVisible();
  await expect(vue(page).getByRole("button", { name: /Station Gerland|Station Lyon Centre/ }).first()).toBeVisible();

  await vue(page).getByRole("button", { name: "Le bruit la nuit" }).click();
  await expect(page).toHaveURL(/lyon=bruit/);
  await vue(page).getByRole("button", { name: /Station Garibaldi/ }).click();
  const fiche = vue(page).getByRole("complementary", { name: "Garibaldi" });
  await expect(fiche.getByText("Calculé au même endroit")).toBeVisible();

  // Échap ferme la fiche, puis la ville
  await page.keyboard.press("Escape");
  await expect(fiche).toBeHidden();
  await expect(vue(page)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(vue(page)).toBeHidden();
  await expect(page).not.toHaveURL(/lyon=/);
  expect(errors).toEqual([]);
});

test("Lyon : un clic sur un immeuble ouvre sa fiche, en 3D comme à plat", async ({ page }) => {
  const errors = await open(page, "/?vue=air&lyon=air");
  await levee(page);
  // la Part-Dieu : le pied de la tour ronde
  const viser = async () => {
    await page.evaluate(() => window.__lyon!.map.jumpTo({ center: [4.85372, 45.76105], zoom: 17 }));
    const p = await page.evaluate(() => {
      const { clientWidth: l, clientHeight: h } = window.__lyon!.map.getCanvas();
      return { x: (l + 340) / 2, y: h / 2 };
    });
    await page.mouse.click(p.x, p.y);
  };
  const fiche = vue(page).getByRole("complementary", { name: /^Immeuble de \d+ m$/ });
  await viser();
  await expect(fiche).toBeVisible();
  await expect(fiche.getByText(/calculs officiels, pas de mesures/)).toBeVisible();
  expect((await etat(page))!.choisi).toBeGreaterThanOrEqual(0);

  await vue(page).getByRole("button", { name: "À plat" }).click();
  await expect(page).toHaveURL(/plat=1/);
  await expect.poll(() => etat(page)).toMatchObject({ volume: 0, pitch: 0 });
  await vue(page).getByRole("button", { name: "Fermer la fiche" }).click();
  await expect(fiche).toBeHidden();
  await viser();
  await expect(fiche).toBeVisible();
  expect(errors).toEqual([]);
});

test("Lyon : un terrain signalé mène à sa fiche Géorisques", async ({ page }) => {
  await open(page, "/?vue=air&lyon=sols");
  await levee(page);
  await vue(page).getByRole("button", { name: /^Sol à surveiller/ }).last().click();
  await expect(vue(page).getByRole("link", { name: /fiche officielle sur Géorisques/ })).toHaveAttribute("href", /georisques/);
});

test("Lyon : sans fichier, le site le dit et laisse revenir", async ({ page }) => {
  await page.route("**/data/lyon/ville.bin", (r) => r.fulfill({ status: 404 }));
  await open(page, "/?vue=air&lyon=air");
  await expect(page.getByText("La carte de Lyon n'est pas disponible pour le moment.")).toBeVisible();
  await page.getByRole("button", { name: "Retour à la France" }).click();
  await expect(vue(page)).toBeHidden();
});

test("Lyon : l'entrée apparaît sur la carte de France en approchant", async ({ page }) => {
  await open(page, "/?vue=air");
  const entree = page.getByRole("button", { name: "Ouvrir Lyon en 3D, rue par rue" });
  await expect.poll(() => page.evaluate(() => !!window.__carte?.loaded()), { timeout: 45_000 }).toBe(true);
  await expect(entree).toBeHidden();
  await page.evaluate(() => window.__carte!.jumpTo({ center: [4.6, 45.76], zoom: 8 }));
  await entree.click();
  await levee(page);
});
