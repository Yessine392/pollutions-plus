import { expect, test } from "@playwright/test";
import { open } from "./helpers";

// Chaque vue dit de quand datent ses données, sous le titre de la carte.
for (const [nom, url, attendu] of [
  ["robinet, tous polluants", "/?vue=eau", /^Analyses de .+ 20\d\d à .+ 20\d\d$/],
  ["rivières", "/?vue=rivieres&p=no3", /^Analyses de .+ 20\d\d à .+ 20\d\d$/],
  ["industrie", "/?vue=industrie", /^Déclarations 20\d\d$/],
  ["radon", "/?vue=territoire&p=radon", /^Classement publié en 2019$/],
] as const)
  test(`date des données : ${nom}`, async ({ page }) => {
    const errors = await open(page, url);
    const c = page.getByRole("complementary", { name: "Ce que montre la carte" });
    await expect(c.locator("[data-fraicheur]")).toHaveText(attendu);
    expect(errors).toEqual([]);
  });
