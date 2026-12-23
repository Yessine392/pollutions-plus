import { expect, test } from "@playwright/test";
import { open } from "./helpers";

test("téléphone : plein écran, puis retour au panneau", async ({ page }) => {
  await open(page, "/?vue=eau");
  const panneau = page.getByRole("region", { name: "Réglages de la carte" });
  await expect(panneau).toBeVisible();
  await page.getByRole("button", { name: "Carte en plein écran" }).click();
  await expect(panneau).toBeHidden();
  await page.getByRole("button", { name: /^Quitter/ }).first().click();
  await expect(panneau).toBeVisible();
});
