import { expect, test } from "@playwright/test";
import { open } from "./helpers";

// Pages éditoriales : elles répondent, ont un titre principal et pas d'erreur JavaScript
const PAGES = [
  ["/ma-commune", /autour de chez vous/],
  ["/classements", /Classements/],
  ["/comparer", /Comparer des communes/],
  ["/territoires", /territoire par territoire/],
  ["/recits/pfas", /polluants éternels/],
  ["/recits/niveau-de-vie", /à côté des usines/],
  ["/donnees", /État des données/],
  ["/commune/01276", /Pollution à/],
] as const;

for (const [path, h1] of PAGES) {
  test(`page ${path}`, async ({ page }) => {
    const errors = await open(page, path);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(h1);
    expect(errors).toEqual([]);
  });
}

test("fichiers de la carte servis", async ({ request }) => {
  for (const f of ["eau-pfas", "eau-no3", "eau-pest", "rivieres-no3", "nappes-nno3", "sols-carte", "sols-extraits"]) {
    const r = await request.get(`/data/carte/${f}.json`);
    expect(r.ok(), f).toBeTruthy();
  }
});

test("fiche commune : le verdict et « Que faire ? » avant le détail", async ({ page }) => {
  const errors = await open(page, "/commune/13039");
  const verdict = page.getByTestId("commune-verdict");
  await expect(verdict.getByRole("heading", { level: 2 })).toHaveText(/demande votre attention à Fos-sur-Mer/);
  await expect(verdict.getByRole("link", { name: /PFAS au-dessus de la limite/ })).toHaveAttribute("href", "#eau");
  const qf = page.getByTestId("commune-que-faire");
  await expect(qf.getByRole("link", { name: /AtmoSud/ }).first()).toHaveAttribute("href", "https://www.atmosud.org");
  await expect(qf.getByText(/Si la sirène retentit/)).toBeVisible();
  const yVerdict = (await verdict.boundingBox())!.y;
  const yEau = (await page.locator("#eau").boundingBox())!.y;
  expect(yVerdict).toBeLessThan(yEau);
  expect(errors).toEqual([]);
});

test("suivi des visites : fermé sans mot de passe réglé, et hors des moteurs de recherche", async ({ page }) => {
  const errors = await open(page, "/suivi?jours=7");
  await expect(page.getByText("n'est pas encore activé")).toBeVisible();
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
  await expect(page.getByText("Pages les plus vues")).toHaveCount(0);
  expect(errors).toEqual([]);
});

// Récits à carte en volume : le rendu se charge, et chaque étape amène le sien
for (const [path, titre, rendu] of [
  ["/recits/nuit", "La nuit revient", "nuit"],
  ["/recits/sols", "Quand les champs deviennent villes", "artif-sombre"],
] as const) {
  test(`récit ${path} : texte, chiffres et carte en volume`, async ({ page }) => {
    const tuile = page.waitForResponse((r) => r.url().includes(`/data/rendus/${rendu}/`) && r.ok());
    const errors = await open(page, path);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(titre);
    await tuile;
    await expect(page.locator("section[data-i]")).toHaveCount(8);
    // aucun chiffre manquant dans le texte
    expect(await page.locator("main").innerText()).not.toMatch(/NaN|undefined|null|Infinity/);
    expect(errors).toEqual([]);
  });
}

test("récit de la nuit : les villes citées sont étiquetées sur la carte", async ({ page }) => {
  await open(page, "/recits/nuit");
  await page.getByRole("heading", { name: "Les grandes villes ne vont pas au même pas" }).scrollIntoViewIfNeeded();
  await expect(page.locator(".maplibregl-marker", { hasText: "%" }).first()).toBeVisible();
});

test("commune sans analyse d'eau, commune fusionnée, arrondissement : une fiche, jamais « introuvable »", async ({ page }) => {
  // Illiat n'est pas dans eau.json ; Châtillon-en-Michaille a rejoint Valserhône ; Paris 1er renvoie à Paris
  for (const [code, titre] of [["01188", "Illiat"], ["01091", "Valserhône"], ["75101", "Paris"]]) {
    await open(page, `/commune/${code}`);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(`Pollution à ${titre}`);
    await expect(page.getByTestId("commune-verdict")).toBeVisible();
  }
});
