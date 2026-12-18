import { expect, test } from "@playwright/test";
import { expectDrawn, open } from "./helpers";

// Chaque vue de la carte : l'onglet s'active, le bon fichier est chargé et la carte dessine des objets.
const VUES = [
  { onglet: "Air", fichier: null, couches: ["stations"] },
  { onglet: "Robinet", fichier: "/data/carte/eau-pfas.json", couches: ["eau-dots"] },
  { onglet: "Rivières", fichier: "/data/carte/rivieres-no3.json", couches: ["riv-dots"] },
  { onglet: "Nappes", fichier: "/data/carte/nappes-nno3.json", couches: ["riv-dots"] },
  { onglet: "Industrie", fichier: "/data/industrie.json", couches: ["industrie"] },
  { onglet: "Territoire", fichier: "/data/pesticides.json", couches: ["tc-fill-fr"] },
] as const;

for (const v of VUES) {
  test(`vue ${v.onglet}`, async ({ page }) => {
    const errors = await open(page, "/");
    const data = v.fichier ? page.waitForResponse((r) => r.url().endsWith(v.fichier!) && r.ok()) : null;
    await page.getByRole("tab", { name: v.onglet, exact: true }).click();
    await expect(page.getByRole("tab", { name: v.onglet, exact: true })).toHaveAttribute("aria-selected", "true");
    await data;
    await expectDrawn(page, [...v.couches]);
    expect(errors).toEqual([]);
  });
}

test("Territoire : chaque couche s'affiche", async ({ page }) => {
  const errors = await open(page, "/?vue=territoire&p=pesticides");
  await expectDrawn(page, ["tc-fill-fr"]);
  for (const [bouton, couches] of [
    ["Friches", ["sis"]],
    ["Radon", ["tc-fill-fr"]],
    ["Baignade", ["baignade"]],
  ] as const) {
    await page.getByRole("button", { name: bouton, exact: true }).click();
    await expectDrawn(page, [...couches]);
  }
  expect(errors).toEqual([]);
});

test("Territoire : l'artificialisation et ses trois mesures", async ({ page, request }) => {
  const errors = await open(page, "/?vue=territoire&p=artif");
  const seg = page.getByRole("group", { name: "Mesure de l'artificialisation" });
  await expect(seg).toBeVisible();
  // tant que la première collecte n'a pas tourné, le fichier manque : le panneau l'annonce
  const collecte = (await request.get("/data/artif.json")).ok();
  for (const bouton of ["Consommés", "Artificialisé", "Imperméable"]) {
    await seg.getByRole("button", { name: bouton, exact: true }).click();
    if (collecte) await expectDrawn(page, ["tc-fill-fr"]);
    else await expect(page.getByText(/Nouvelle couche/)).toBeVisible();
  }
  expect(errors).toEqual([]);
});

test("le lien partagé rouvre la bonne vue et le bon polluant", async ({ page }) => {
  await open(page, "/?vue=nappes&p=npfas");
  await expect(page.getByRole("tab", { name: "Nappes", exact: true })).toHaveAttribute("aria-selected", "true");
  await expectDrawn(page, ["riv-dots"]);
  // le fichier du polluant demandé est parti avec le HTML (préchargement), sans le champ d'air
  const lus = await page.evaluate(() => performance.getEntriesByType("resource").map((e) => new URL(e.name).pathname));
  expect(lus).toContain("/data/carte/nappes-npfas.json");
  expect(lus).not.toContain("/api/air");
  await expect(page).toHaveURL(/vue=nappes/);
});

test("changer de polluant du robinet charge son fichier", async ({ page }) => {
  await open(page, "/?vue=eau&p=pfas");
  await expectDrawn(page, ["eau-dots"]);
  const nitrates = page.waitForResponse((r) => r.url().endsWith("/data/carte/eau-no3.json") && r.ok());
  await page.getByRole("button", { name: "Nitrates", exact: true }).click();
  await nitrates;
  await expectDrawn(page, ["eau-dots"]);
  await expect(page).toHaveURL(/p=no3/);
});

test("recherche d'une commune : la fiche lieu s'ouvre", async ({ page }) => {
  const errors = await open(page, "/");
  await page.getByPlaceholder("Votre adresse, votre commune…").fill("Lyon");
  // la fiche lieu lit le fichier complet des rivières (tous polluants)
  const rivieres = page.waitForResponse((r) => r.url().endsWith("/data/rivieres.json") && r.ok());
  await page.getByRole("option").first().click();
  await expect(page.getByRole("heading", { level: 2, name: /Lyon/ })).toBeVisible();
  await rivieres;
  await page.getByRole("button", { name: "Fermer la fiche" }).click();
  await expect(page.getByRole("heading", { level: 2, name: /Lyon/ })).toBeHidden();
  expect(errors).toEqual([]);
});

test("MapLibre ne fait pas partie du JavaScript initial", async ({ page }) => {
  // la bibliothèque de carte (≈ 1 Mo) arrive après l'affichage de la page, jamais dans le HTML
  const res = await page.request.get("/");
  const html = await res.text();
  const scripts = [...html.matchAll(/src="(\/_next\/static\/chunks\/[^"]+\.js)"/g)].map((m) => m[1]);
  expect(scripts.length).toBeGreaterThan(0);
  for (const s of scripts) {
    const js = await (await page.request.get(s)).text();
    expect(js, s).not.toContain("maplibregl-ctrl");
  }
});
