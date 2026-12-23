import { expect, test } from "@playwright/test";
import { expectDrawn, open } from "./helpers";

// Panneau de gauche, plein écran et désélection d'un lieu.

test("le panneau de gauche se masque, reste masqué au rechargement, et se rouvre", async ({ page }) => {
  const errors = await open(page, "/?vue=eau&echelle=points");
  const panneau = page.getByRole("region", { name: "Réglages de la carte" });
  await expect(panneau).toBeVisible();
  await page.getByRole("button", { name: "Masquer le panneau" }).click();
  await expect(panneau).toBeHidden();
  await page.reload();
  await expect(page.getByRole("button", { name: "Afficher le panneau" })).toBeVisible();
  await expect(panneau).toBeHidden();
  await page.getByRole("button", { name: "Afficher le panneau" }).click();
  await expect(panneau).toBeVisible();
  expect(errors).toEqual([]);
});

test("plein écran : le panneau s'efface, puis revient à la sortie", async ({ page }) => {
  await open(page, "/?vue=eau&echelle=points");
  await expectDrawn(page, ["eau-dots"]);
  const panneau = page.getByRole("region", { name: "Réglages de la carte" });
  await page.getByRole("button", { name: "Carte en plein écran" }).click();
  await expect(panneau).toBeHidden();
  await expect.poll(() => page.evaluate(() => !!document.fullscreenElement)).toBe(true);
  // sortie par le navigateur (Échap, F11) : même effet que nos boutons
  await page.evaluate(() => document.exitFullscreen());
  await expect(panneau).toBeVisible();
  await page.getByRole("button", { name: "Carte en plein écran" }).click();
  await page.getByRole("button", { name: "Quitter le plein écran" }).first().click();
  await expect(panneau).toBeVisible();
  await expect.poll(() => page.evaluate(() => !!document.fullscreenElement)).toBe(false);
});

test("un lieu choisi se désélectionne : repère, Échap, croix", async ({ page }) => {
  const errors = await open(page, "/?vue=eau&echelle=points&lat=45.75&lon=4.85&lieu=Lyon");
  await expectDrawn(page, ["eau-dots"]);
  const repere = page.getByRole("button", { name: "Désélectionner ce point" });
  const fiche = page.getByRole("button", { name: "Fermer la fiche" });
  await expect(fiche).toBeVisible();
  await repere.click();
  await expect(fiche).toBeHidden();
  await expect(repere).toHaveCount(0);
  await expect(page).not.toHaveURL(/lat=/);

  const carte = page.getByRole("region", { name: "Carte", exact: true }).locator("canvas").first();
  const choisir = async () => {
    await carte.click({ position: { x: 640, y: 420 } });
    await expect(fiche).toBeVisible();
    await expect(repere).toHaveCount(1);
  };
  await choisir();
  await page.keyboard.press("Escape");
  await expect(repere).toHaveCount(0);
  await choisir();
  await fiche.click();
  await expect(repere).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("en vue Communes, recliquer la commune choisie la désélectionne", async ({ page }) => {
  // Arles, la plus grande commune de métropole : on clique loin du repère, mais dans la commune
  await open(page, "/?vue=eau&p=no3&echelle=communes&lat=43.55&lon=4.65&lieu=Arles&insee=13004");
  const fiche = page.getByRole("button", { name: "Fermer la fiche" });
  await expect(fiche).toBeVisible();
  type Vue = { isMoving(): boolean; jumpTo(o: { center: [number, number]; zoom: number }): void };
  await expect.poll(() => page.evaluate(() => (window.__carte as unknown as Vue | undefined)?.isMoving()), { timeout: 30_000 }).toBe(false);
  // sous le zoom 9 : contours servis par le site (au-delà, tuiles IGN externes)
  await page.evaluate(() => (window.__carte as unknown as Vue).jumpTo({ center: [4.65, 43.55], zoom: 8.8 }));
  await expectDrawn(page, ["com-fill-fr"]);
  await page.getByRole("region", { name: "Carte", exact: true }).locator("canvas").first().click({ position: { x: 640, y: 440 } });
  await expect(fiche).toBeHidden();
  await expect(page.getByRole("button", { name: "Désélectionner ce point" })).toHaveCount(0);
});
