import { expect, test, type Page } from "@playwright/test";
import { expectDrawn, open } from "./helpers";

// Sites Seveso et accidents ARIA de la vue Industrie (fichiers simulés : la collecte tourne après la fusion)
const SEVESO = {
  source: "test",
  updated: "2026-12-19T00:00:00+00:00",
  total: 2,
  haut: 1,
  bas: 1,
  columns: ["nom", "commune", "insee", "seuil", "lon", "lat", "naf", "ied", "etat", "aiot", "accidents", "dernier", "precis"],
  rows: [
    ["RAFFINERIE TEST", "Donges", "44052", "haut", -2.07, 47.31, "19", 1, "En exploitation avec titre", "0001", 2, "2024-03-01", 1],
    ["DEPOT TEST", "Lyon", "69123", "bas", 4.83, 45.75, "52", 0, "En exploitation avec titre", "0002", 0, "", 1],
  ],
};
const ACCIDENTS = {
  source: "test",
  updated: "2026-12-19T00:00:00+00:00",
  fiche: "https://www.aria.developpement-durable.gouv.fr/accident/{}/",
  licence: "non commercial",
  columns: ["aria", "date", "lon", "lat", "insee", "commune", "aiot", "cite", "gravite", "humain", "environnement", "matieres", "titre", "activite", "evenements", "fiche"],
  rows: [
    [60001, "2024-03-01", -2.07, 47.31, "44052", "Donges", "0001", 1, 3, 3, 1, 2, "Incendie d'une unité de distillation", "Raffinage du pétrole", "Incendie", ""],
    [50001, "2010-06-12", -2.07, 47.31, "44052", "Donges", "0001", 0, 1, 0, 1, 1, "Fuite d'hydrocarbures", "Raffinage du pétrole", "Rejet prolongé", ""],
    [21329, "2001-09-21", 1.42919, 43.56402, "31555", "Toulouse", "", 2, 6, 6, 2, 4, "Explosion d'un stock de nitrate d'ammonium", "Engrais", "Explosion", "fiche_detaillee/21329-2/"],
  ],
};

async function servir(page: Page, ok: boolean) {
  for (const [f, body] of [
    ["seveso", SEVESO],
    ["accidents", ACCIDENTS],
  ] as const)
    await page.route(`**/data/${f}.json`, (r) => (ok ? r.fulfill({ json: body }) : r.fulfill({ status: 404, body: "" })));
}

test("vue Industrie : sites Seveso et accidents liés, masquables", async ({ page }) => {
  await servir(page, true);
  const errors = await open(page, "/?vue=industrie&p=co2");
  const panneau = page.getByTestId("seveso-toggles");
  await expect(panneau).toContainText("2 établissements Seveso");
  await expect(panneau).toContainText("2 accidents liés à un site Seveso et 1 accident majeur survenu ailleurs, depuis 2001");
  await expectDrawn(page, ["seveso"]);
  await expectDrawn(page, ["accidents"]);

  await panneau.getByRole("button", { name: /accidents liés/ }).click();
  await expect.poll(() => page.evaluate(() => window.__carte?.getLayoutProperty("accidents", "visibility"))).toBe("none");
  await panneau.getByRole("button", { name: /établissements Seveso/ }).click();
  await expect.poll(() => page.evaluate(() => window.__carte?.getLayoutProperty("seveso", "visibility"))).toBe("none");
  expect(errors).toEqual([]);
});

test("vue Industrie : AZF, absent de la liste Seveso, a son cercle et son récit sourcé", async ({ page }) => {
  await servir(page, true);
  const errors = await open(page, "/?vue=industrie&p=co2");
  await expectDrawn(page, ["accidents-grands"]);
  const liste = page.getByTestId("grands-accidents");
  await liste.locator("summary").click();
  await liste.getByRole("button", { name: /AZF/ }).click();
  const recit = page.getByTestId("grand-accident");
  await expect(recit).toContainText("31 morts");
  // l'adresse ordinaire accident/21329/ n'existe pas chez ARIA
  await expect(recit.getByRole("link", { name: /ARIA n° 21329/ })).toHaveAttribute("href", "https://www.aria.developpement-durable.gouv.fr/fiche_detaillee/21329-2/");
  await expect(page.locator(".pp-marker")).toBeVisible();
  await liste.getByRole("button", { name: /AZF/ }).click();
  await expect(page.locator(".pp-marker")).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("vue Industrie : avant la première collecte, la couche Seveso est annoncée", async ({ page }) => {
  await servir(page, false);
  const errors = await open(page, "/?vue=industrie&p=co2");
  await expect(page.getByText(/Sites et accidents Seveso : nouvelle couche/)).toBeVisible();
  expect(errors).toEqual([]);
});

for (const theme of ["papier", "sombre"])
  test(`vue Industrie, fond ${theme} : la fumée souffle, les billes s'ajoutent et se retirent`, async ({ page }) => {
    await page.addInitScript((f) => {
      localStorage.setItem("pp-theme", f);
      localStorage.setItem("pp-fond-2", JSON.stringify({ fond: f }));
    }, theme);
    const errors = await open(page, "/?vue=industrie&p=so2", { air: true });
    const fumee = page.getByTestId("panaches");
    await expect(fumee).toHaveCSS("opacity", "1");
    const visible = (l: string) => page.evaluate((id) => window.__carte?.getLayoutProperty(id, "visibility"), l);

    const bouton = page.getByTestId("billes-toggle");
    await bouton.click();
    await expect.poll(() => visible("rendu-billes")).toBe("visible");
    await expectDrawn(page, ["billes"]);
    await expect(page.getByRole("heading", { name: "Un accident, une bille" })).toBeVisible();
    // de près, les tas se dressent devant les disques des sites, qui reviennent dessus une fois les billes retirées
    const billesDevant = () => page.evaluate(() => ((o) => o.indexOf("volumes-pres") > o.indexOf("seveso"))(window.__carte!.getLayersOrder()));
    await expect.poll(billesDevant).toBe(true);
    await expect(fumee).toHaveCSS("opacity", "0");
    expect(await page.evaluate(() => window.__carte!.queryRenderedFeatures({ layers: ["industrie"] }).length)).toBe(0);

    await bouton.click();
    await expect.poll(() => visible("rendu-billes")).toBe("none");
    expect(await billesDevant()).toBe(false);
    await expectDrawn(page, ["industrie"]);
    await expect(fumee).toHaveCSS("opacity", "1");
    expect(errors).toEqual([]);
  });
