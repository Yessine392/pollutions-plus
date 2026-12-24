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
