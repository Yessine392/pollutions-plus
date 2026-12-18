import { expect, test } from "@playwright/test";
import { LAT, LON, openSite } from "./site-fixtures";

test("téléphone : vue satellite d'un site, volet repliable", async ({ page }) => {
  const errors = await openSite(page, `/?vue=industrie&site=${LAT},${LON}&sn=Usine&sk=industrie`);
  const vue = page.getByRole("dialog", { name: "Usine" });
  await expect(vue.getByText("Usage : industriel")).toBeVisible();
  await page.screenshot({ path: "test-results/site-mobile.png" });
  await vue.getByRole("button", { name: "Masquer le détail" }).click();
  await expect(vue.getByText("Usage : industriel")).toHaveCount(0);
  await expect(vue.getByRole("option", { name: "2018", exact: true })).toBeVisible();
  expect(errors).toEqual([]);
});
