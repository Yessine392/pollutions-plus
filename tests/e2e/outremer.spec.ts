import { expect, test } from "@playwright/test";
import { airZone } from "./fixtures.mjs";
import { expectDrawn, open } from "./helpers";

test("à La Réunion, le modèle d'air change de grille et la carte dit sa finesse", async ({ page }) => {
  let demandes = 0;
  await page.route(/\/api\/air\?zone=reunion$/, (r) => {
    demandes++;
    return r.fulfill({ json: airZone([54.4, -22.4, 56.8, -20]) });
  });
  const errors = await open(page, "/?vue=air&p=nitrogen_dioxide", { air: true });
  await page.getByRole("button", { name: "Voir La Réunion sur la carte" }).click();
  await expect(page.getByText("Modèle mondial Copernicus")).toBeVisible();
  await expectDrawn(page, ["stations"]);
  await expectDrawn(page, ["air-values"]);
  expect(demandes).toBe(1);
  await page.getByRole("button", { name: "Revenir à la métropole" }).click();
  await expect(page.getByText("Modèle mondial Copernicus")).toBeHidden();
  expect(errors).toEqual([]);
});

test("en Martinique, les stations de rivière remplacent les rubans", async ({ page }) => {
  const errors = await open(page, "/?vue=rivieres&p=gly");
  await page.getByRole("button", { name: "Voir Martinique sur la carte" }).click();
  await expect(page.getByText("chaque point est une station de mesure")).toBeVisible();
  await expectDrawn(page, ["riv-dots"]);
  expect(errors).toEqual([]);
});
