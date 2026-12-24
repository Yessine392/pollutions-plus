import { expect, test } from "@playwright/test";
import { airZone, mockExternal } from "./fixtures.mjs";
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

test("outre-mer : un clic avant l'arrivée de la carte n'est pas perdu", async ({ page }) => {
  // le code de la carte arrive en dernier, comme sur une connexion lente
  let lacher = () => {};
  const attendre = new Promise<void>((f) => (lacher = f));
  await page.route((u) => u.pathname.startsWith("/_next/static/chunks/"), async (r) => {
    const reponse = await r.fetch();
    const body = await reponse.text();
    if (body.includes("NavigationControl.ZoomIn") && body.includes("Carte des pollutions")) await attendre;
    await r.fulfill({ response: reponse, body });
  });
  await page.addInitScript(() => localStorage.setItem("pp-intro-vu", "1"));
  await mockExternal(page);
  await page.goto("/?vue=rivieres&p=gly", { waitUntil: "commit" });
  await page.getByRole("button", { name: "Voir Martinique sur la carte" }).click();
  expect(await page.evaluate(() => !!window.__carte)).toBe(false);
  lacher();
  await expect(page.getByText("chaque point est une station de mesure")).toBeVisible();
});
