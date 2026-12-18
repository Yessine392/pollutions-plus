import { expect, test } from "@playwright/test";
import { mockExternal } from "./fixtures.mjs";
import { open } from "./helpers";

// Parcours centré sur la carte : on y entre par l'accueil, on en sort vers les autres pages, on y revient.

test("l'accueil cherche une adresse et pose la carte dessus", async ({ page }) => {
  await mockExternal(page);
  await page.goto("/");
  const accueil = page.getByRole("dialog", { name: "Bienvenue sur Pollutions+" });
  await expect(accueil).toBeVisible();
  await accueil.getByRole("combobox").fill("Lyon");
  await accueil.getByRole("option", { name: "Lyon" }).click();
  await expect(accueil).toBeHidden();
  const fiche = page.getByRole("complementary", { name: "Lyon" });
  await expect(fiche.getByRole("link", { name: /Fiche complète/ })).toHaveAttribute("href", "/commune/69123");
  await expect(fiche.getByRole("link", { name: "Comparer" })).toHaveAttribute("href", "/comparer?c=69123");
});

test("la carte propose la suite selon la vue, et les pages y ramènent", async ({ page }) => {
  const errors = await open(page, "/?vue=eau&p=no3&echelle=communes");
  const suite = page.getByRole("navigation", { name: "Aller plus loin" });
  await expect(suite.getByRole("link", { name: /Récit : les nitrates/ })).toBeVisible();
  await suite.getByRole("link", { name: /Récit : les nitrates/ }).click();
  await expect(page).toHaveURL(/\/recits\/nitrates/);
  const retour = page.getByRole("link", { name: /Retour à la carte/ });
  await expect(retour).toHaveAttribute("href", /vue=eau&p=no3&echelle=communes/);
  await expect(page.getByRole("link", { name: /Explorer sur la carte/ }).first()).toBeVisible();
  expect(errors).toEqual([]);
});

test("le menu de la carte liste tout le site", async ({ page }) => {
  await open(page, "/?vue=air");
  await page.getByRole("button", { name: "Menu" }).click();
  const menu = page.getByRole("dialog", { name: "Tout le site" });
  await expect(menu.getByRole("link", { name: /Ma commune/ })).toBeVisible();
  await expect(menu.getByRole("link", { name: /API/ })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(menu).toBeHidden();
});

test("une page ouverte directement propose d'ouvrir la carte", async ({ page }) => {
  await open(page, "/classements");
  await expect(page.getByRole("link", { name: "Ouvrir la carte" })).toHaveAttribute("href", "/");
});
