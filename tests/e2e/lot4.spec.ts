import { expect, test } from "@playwright/test";
import { expectDrawn, expectRendu, open } from "./helpers";

// Nouvelles données (contrôle sanitaire complet et TFA, bruit, coquillages du littoral) : tant que la
// première collecte n'a pas tourné, le site doit l'expliquer sans erreur au lieu de rester en chargement.

test("Robinet : la couche TFA, avec son repère plutôt qu'une limite", async ({ page, request }) => {
  const errors = await open(page, "/?vue=eau&p=tfa&echelle=points");
  await expect(page.getByRole("button", { name: "TFA", exact: true })).toBeVisible();
  const f = await (await request.get("/data/carte/eau-tfa.json")).json();
  await expect(page.getByText(/Repère indicatif néerlandais/)).toBeVisible();
  if (f.absent) await expect(page.getByText(/Les analyses de TFA arrivent/)).toBeVisible();
  else await expectDrawn(page, ["eau-dots"]);
  await expect(page).toHaveURL(/p=tfa/);
  expect(errors).toEqual([]);
});

test("Territoire : le bruit des routes et des trains, de jour et de nuit", async ({ page }) => {
  const errors = await open(page, "/?vue=territoire&p=bruit");
  await expect(page.getByRole("button", { name: "Bruit", exact: true })).toHaveAttribute("aria-pressed", "true");
  const source = page.getByRole("group", { name: "Source de bruit" });
  const periode = page.getByRole("group", { name: "Période" });
  await expectDrawn(page, ["bruit-bruit"]);
  await expect(page.getByText("55 à 60 dB")).toBeVisible();
  await periode.getByRole("button", { name: "La nuit" }).click();
  await expectDrawn(page, ["bruit-bruit-nuit"]);
  await expect(page.getByText("50 à 55 dB")).toBeVisible();
  // la nuit reste choisie en passant aux trains
  await source.getByRole("button", { name: "Trains", exact: true }).click();
  await expectDrawn(page, ["bruit-bruit-rail-nuit"]);
  await expect(page).toHaveURL(/p=bruit-rail-nuit/);
  expect(errors).toEqual([]);
});

test("Territoire : la carte du bruit se dessine dès l'ouverture, avec plusieurs niveaux", async ({ page }) => {
  await page.setViewportSize({ width: 1086, height: 622 });
  const errors = await open(page, "/?vue=territoire&p=bruit");
  await expectDrawn(page, ["bruit-bruit"]);
  expect(await page.evaluate(() => window.__carte!.getZoom())).toBeLessThan(5);
  const niveaux = await page.evaluate(() => [...new Set((window.__carte!.queryRenderedFeatures({ layers: ["bruit-bruit"] }) as { properties: { n: number } }[]).map((f) => f.properties.n))]);
  expect(niveaux.length).toBeGreaterThanOrEqual(4);
  expect(errors).toEqual([]);
});

test("Territoire : l'ancien lien du bruit des industries ouvre les routes", async ({ page }) => {
  await open(page, "/?vue=territoire&p=bruit-ind");
  await expect(page.getByRole("group", { name: "Source de bruit" }).getByRole("button", { name: "Routes", exact: true })).toHaveAttribute("aria-pressed", "true");
});

test("Territoire : les coquillages du littoral", async ({ page, request }) => {
  const errors = await open(page, "/?vue=territoire&p=littoral");
  await expect(page.getByRole("button", { name: "Littoral", exact: true })).toHaveAttribute("aria-pressed", "true");
  if ((await request.get("/data/rocch.json")).ok()) {
    // les éprouvettes de loin, les points exacts de près
    await expectRendu(page, "littoral");
    await page.evaluate(() => window.__carte!.jumpTo({ center: [-1.1, 44.69], zoom: 9 }));
    await expectDrawn(page, ["rocch"]);
  } else await expect(page.getByText(/Nouvelle couche/)).toBeVisible();
  expect(errors).toEqual([]);
});

test("fiche commune : la conformité du contrôle sanitaire quand elle est collectée", async ({ page, request }) => {
  await page.goto("/commune/69123");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Lyon");
  const sise = await request.get("/api/sise/69123");
  if (sise.ok()) await expect(page.getByTestId("commune-sise")).toContainText(/conforme|non-conformité/);
  else await expect(page.getByTestId("commune-sise")).toHaveCount(0);
});
