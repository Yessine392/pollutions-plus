import { expect, test, type Page } from "@playwright/test";
import { expectDrawn, open } from "./helpers";

// Sites du plastique et accidents ARIA de la vue Industrie (fichier simulé : la collecte tourne après la fusion)
const PLASTIQUE = {
  source: "test",
  updated: "2026-12-19T00:00:00+00:00",
  total: 3,
  categories: { production: 1, transformation: 1, dechets: 1, stockage: 0 },
  columns: ["nom", "commune", "insee", "cat", "cats", "q", "regime", "seveso", "ied", "lon", "lat", "aiot", "accidents", "precis"],
  rows: [
    ["POLYMERES TEST", "Lillebonne", "76384", "production", 3, 0, "Autorisation", 1, 1, 0.53, 49.52, "0001", 1, 1],
    ["PLASTURGIE TEST", "Oyonnax", "01283", "transformation", 2, 40, "Enregistrement", 0, 0, 5.65, 46.26, "0002", 0, 1],
    ["TRI TEST", "Lyon", "69123", "dechets", 4, 0, "Enregistrement", 0, 0, 4.83, 45.75, "0003", 0, 1],
  ],
  accidents: {
    source: "test",
    columns: ["aria", "date", "lon", "lat", "insee", "commune", "aiot", "incendie", "gravite", "humain", "environnement", "titre", "activite", "evenements"],
    rows: [
      [61001, "2024-03-01", 0.53, 49.52, "76384", "Lillebonne", "0001", 1, 2, 0, 2, "Incendie d'un stock de granulés plastiques", "Fabrication de matières plastiques de base", "Incendie"],
      [52001, "2012-06-12", 4.83, 45.75, "69123", "Lyon", "", 0, 1, 0, 1, "Rejet de particules de PET", "Récupération de déchets triés", "Rejet prolongé"],
    ],
  },
  ademe: [{ valeur: "3 sols sur 4", texte: "contiennent des microplastiques.", source: "ADEME", url: "https://librairie.ademe.fr/" }],
};

async function servir(page: Page, ok: boolean) {
  await page.route("**/data/plastique.json", (r) => (ok ? r.fulfill({ json: PLASTIQUE }) : r.fulfill({ status: 404, body: "" })));
}

test("vue Industrie : sites et accidents du plastique, filtrables par activité", async ({ page }) => {
  await servir(page, true);
  const errors = await open(page, "/?vue=industrie&p=co2");
  const panneau = page.getByTestId("plastique-toggles");
  await expect(panneau).toContainText("3 sites du plastique");
  await expect(panneau).toContainText("2 accidents avec du plastique depuis 2012");
  // masqués au départ
  await expect.poll(() => page.evaluate(() => window.__carte?.getLayoutProperty("plastique", "visibility"))).toBe("none");
  await panneau.getByRole("button", { name: /sites du plastique/ }).click();
  await expectDrawn(page, ["plastique"]);
  await expect(page.getByTestId("plastique-ademe")).toContainText("3 sols sur 4");
  await panneau.getByRole("button", { name: /accidents avec du plastique/ }).click();
  await expectDrawn(page, ["plast-acc"]);

  // une seule activité : les autres disparaissent de la carte
  await panneau.getByRole("button", { name: /^Production/ }).click();
  await expect
    .poll(() =>
      page.evaluate(async () => {
        const src = window.__carte?.getSource("plastique") as { getData: () => Promise<{ features: unknown[] }> } | undefined;
        return (await src?.getData())?.features.length;
      }),
    )
    .toBe(2);
  expect(errors).toEqual([]);
});

test("vue Industrie : avant la première collecte, la couche plastique est annoncée", async ({ page }) => {
  await servir(page, false);
  const errors = await open(page, "/?vue=industrie&p=co2");
  await expect(page.getByText(/Plastique : nouvelle couche/)).toBeVisible();
  expect(errors).toEqual([]);
});
