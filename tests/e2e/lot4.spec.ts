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

test("Territoire : le bruit, quatre sources en images de l'Agence européenne", async ({ page }) => {
  const errors = await open(page, "/?vue=territoire&p=bruit");
  await expect(page.getByRole("button", { name: "Bruit", exact: true })).toHaveAttribute("aria-pressed", "true");
  const seg = page.getByRole("group", { name: "Source de bruit" });
  for (const [bouton, id] of [["Trains", "bruit-rail"], ["Avions", "bruit-air"], ["Industrie", "bruit-ind"], ["Routes", "bruit"]] as const) {
    await seg.getByRole("button", { name: bouton, exact: true }).click();
    await expect
      .poll(() => page.evaluate((l) => window.__carte?.getLayoutProperty(`bruit-${l}`, "visibility"), id))
      .toBe("visible");
  }
  await expect(page.getByTestId("bruit-legende")).toContainText("75 dB");
  await expect(page).toHaveURL(/p=bruit/);
  expect(errors).toEqual([]);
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

test("Territoire : le panneau prévient quand les cartes de bruit ne répondent pas", async ({ page }) => {
  await page.route("**/api/bruit/legende", (r) => r.fulfill({ status: 502, json: { error: "AEE 403" } }));
  await open(page, "/?vue=territoire&p=bruit");
  await expect(page.getByTestId("bruit-legende").getByRole("status")).toContainText("momentanément indisponibles");
});
