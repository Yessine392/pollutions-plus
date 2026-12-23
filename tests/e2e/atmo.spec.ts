import { expect, test, type Page } from "@playwright/test";
import { open } from "./helpers";

// Une petite journée d'indice ATMO autour de Paris : le fichier du site change chaque jour
const jourParis = (dans: number) => new Date(Date.now() + dans * 864e5).toLocaleDateString("sv-SE", { timeZone: "Europe/Paris" });
const PAS = 12 / (40075.017 * Math.cos((46.5 * Math.PI) / 180));
const [I, J] = [Math.round((182.35 / 360) / PAS), Math.round(0.34407 / ((PAS * Math.sqrt(3)) / 2))];
const cases = Array.from({ length: 81 }, (_, n) => [I - 4 + (n % 9), J - 4 + Math.floor(n / 9)]).flat();
const jour = (date: string, maille: string, classes: number[], polluants: object, lieux: object[]) => ({ date, communes: classes.reduce((a, b) => a + b), classes, polluants, lieux, mailles: maille.repeat(81) });
const atmo = () => ({
  source: "test",
  updated: jourParis(0),
  total: 34969,
  pas: PAS,
  cases,
  jours: [
    jour(jourParis(-1), "11111", [30000, 0, 0, 0, 0, 0], { no2: 0, o3: 0, pm10: 0, pm25: 0, so2: 0 }, []),
    jour(jourParis(0), "13121", [1000, 27000, 2000, 0, 0, 0], { no2: 0, o3: 29000, pm10: 0, pm25: 9000, so2: 0 }, [{ nom: "Paris", classe: 3, communes: 1, polluant: "o3", lon: 2.35, lat: 48.86 }]),
    jour(jourParis(1), "11111", [30000, 0, 0, 0, 0, 0], { no2: 0, o3: 0, pm10: 0, pm25: 0, so2: 0 }, []),
  ],
});
const dessine = (page: Page) =>
  page.evaluate(() => {
    const l = window.__carte?.getLayer("atmo-jetons") as { implementation?: { visible: boolean; drawn: boolean } } | undefined;
    return !!l?.implementation?.visible && l.implementation.drawn;
  });

test("indice ATMO : jetons sur la carte, légende, changement de jour, retour aux concentrations", async ({ page }) => {
  await page.route("**/data/atmo.json", (r) => r.fulfill({ json: atmo() }));
  const errors = await open(page, "/?vue=air");
  await page.getByRole("button", { name: /Indice ATMO officiel/ }).click();
  await expect.poll(() => dessine(page), { timeout: 30_000 }).toBe(true);
  await expect(page).toHaveURL(/atmo=1/);
  const cartouche = page.getByRole("complementary", { name: "Ce que montre la carte" });
  await expect(cartouche.getByRole("heading", { name: "L'air est « moyen »" })).toBeVisible();
  const panneau = page.getByTestId("atmo-panneau");
  await expect(panneau.getByText("29 000")).toBeVisible();
  // la veille n'est plus proposée
  await expect(panneau.getByRole("group", { name: "Jour affiché" }).getByRole("button")).toHaveCount(2);
  await panneau.getByRole("group", { name: "Jour affiché" }).getByRole("button").nth(1).click();
  await expect(cartouche.getByRole("heading", { name: "L'air est « bon »" })).toBeVisible();
  await page.getByRole("button", { name: "O₃", exact: true }).click();
  await expect(panneau).toBeHidden();
  await expect(page).not.toHaveURL(/atmo=1/);
  await expect.poll(() => dessine(page)).toBe(false);
  expect(errors).toEqual([]);
});

test("indice ATMO : le survol nomme la classe et le polluant responsable", async ({ page }) => {
  await page.route("**/data/atmo.json", (r) => r.fulfill({ json: atmo() }));
  await open(page, "/?vue=air&atmo=1");
  await expect.poll(() => dessine(page), { timeout: 30_000 }).toBe(true);
  const p = await page.evaluate(() => window.__carte!.project([2.35, 48.6]));
  await page.mouse.move(p.x, p.y);
  await page.mouse.move(p.x + 2, p.y);
  await expect(page.getByText("Dégradé : ozone")).toBeVisible();
});

test("indice ATMO : sans fichier du jour, le site le dit et garde la carte des concentrations", async ({ page }) => {
  await page.route("**/data/atmo.json", (r) => r.fulfill({ status: 404, body: "" }));
  await open(page, "/?vue=air&atmo=1");
  await expect(page.getByText("n'est pas encore disponible pour toute la France")).toBeVisible();
  expect(await dessine(page)).toBe(false);
});
