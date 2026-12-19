import { expect, test } from "@playwright/test";
import { expectDrawn, open } from "./helpers";

// Couches superposées : plusieurs pollutions sur la même carte, gardées dans l'adresse
test("superposer l'industrie, le robinet et le territoire à la vue Air", async ({ page }) => {
  const errors = await open(page, "/?vue=air");
  const zone = page.getByRole("group", { name: "Couches à superposer" });
  // la vue principale n'est pas proposée
  await expect(zone.getByRole("button", { name: /Air/ })).toHaveCount(0);

  const indus = page.waitForResponse((r) => r.url().endsWith("/data/industrie.json") && r.ok());
  await zone.getByRole("button", { name: /Industrie/ }).click();
  await indus;
  await expectDrawn(page, ["industrie"]);
  await expect(page).toHaveURL(/c=industrie%3Aco2/);

  const eau = page.waitForResponse((r) => r.url().endsWith("/data/carte/eau-pfas.json") && r.ok());
  await zone.getByRole("button", { name: /Robinet/ }).click();
  await eau;
  await expectDrawn(page, ["eau-dots"]);
  // les deux couches restent ensemble, avec la vue principale
  await expectDrawn(page, ["industrie"]);
  await expectDrawn(page, ["stations"]);

  // changer le polluant d'une couche
  await page.getByLabel("Polluant de la couche Industrie").selectOption("nox");
  await expect(page).toHaveURL(/industrie%3Anox/);

  await zone.getByRole("button", { name: /Territoire/ }).click();
  await expectDrawn(page, ["tc-fill-fr"]);
  await expect(page.getByRole("button", { name: "Tout retirer" })).toBeVisible();

  // retirer une couche
  await page.getByRole("button", { name: "Retirer la couche Robinet" }).click();
  await expect
    .poll(() => page.evaluate(() => window.__carte?.getLayoutProperty("eau-dots", "visibility")))
    .toBe("none");
  expect(errors).toEqual([]);
});

test("lien partagé avec couches, et vue principale qui reprend une couche", async ({ page }) => {
  const errors = await open(page, "/?vue=industrie&p=co2&c=nappes:nno3,eau:no3");
  await expectDrawn(page, ["industrie"]);
  await expectDrawn(page, ["riv-dots"]);
  await expectDrawn(page, ["eau-dots"]);
  await expect(page.getByLabel("Polluant de la couche Robinet")).toHaveValue("no3");
  // ouvrir le Robinet en vue principale : la couche disparaît de la liste
  await page.getByRole("tab", { name: "Robinet", exact: true }).click();
  await expect(page.getByLabel("Polluant de la couche Robinet")).toHaveCount(0);
  await expect(page.getByLabel("Polluant de la couche Nappes")).toHaveValue("nno3");
  // retour à l'industrie : la couche Robinet revient
  await page.getByRole("tab", { name: "Industrie", exact: true }).click();
  await expect(page.getByLabel("Polluant de la couche Robinet")).toHaveValue("no3");
  expect(errors).toEqual([]);
});
