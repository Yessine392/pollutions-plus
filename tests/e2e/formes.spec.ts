import { expect, test } from "@playwright/test";
import { open } from "./helpers";

// Formes de /visualisations : chaque page répond, dessine ses marques à partir des vraies données,
// réagit à ses commandes et ne lève aucune erreur JavaScript.
const FORMES = [
  { path: "/visualisations/tuiles", h1: /France en tuiles/, marques: "svg[role=img] a rect[fill^='rgb(']", min: 500, bouton: "Courbes" },
  { path: "/visualisations/cretes", h1: /crêtes du robinet/, marques: "svg[role=img] path[fill^='url(']", min: 10, bouton: "PFAS" },
  { path: "/visualisations/gaufres", h1: /1 000 communes/, marques: "svg[role=img] rect", min: 3000 },
  { path: "/visualisations/mosaique", h1: /mosaïque des rejets/, marques: "svg[role=img] rect", min: 100, bouton: "NOx" },
  { path: "/visualisations/fleuve", h1: /fleuve des rejets/, marques: "svg[role=img] path[fill]", min: 8, bouton: "Parts en %" },
  { path: "/visualisations/classement", h1: /classement mouvant/, marques: "svg[role=img] circle", min: 20, bouton: "Nitrates (nappes)" },
  { path: "/visualisations/nuage", h1: /nuage des départements/, marques: "svg[role=img] circle[stroke]", min: 60, bouton: "Inverser" },
] as const;

for (const f of FORMES) {
  test(`forme ${f.path}`, async ({ page }) => {
    const errors = await open(page, f.path);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(f.h1);
    await expect.poll(() => page.locator(f.marques).count()).toBeGreaterThanOrEqual(f.min);
    if ("bouton" in f) {
      await page.getByRole("button", { name: f.bouton, exact: true }).click();
      await expect.poll(() => page.locator("svg[role=img]").first().locator("path, rect, circle").count()).toBeGreaterThan(5);
    }
    // les mêmes chiffres existent en tableau
    await page.getByText("Voir les chiffres en tableau").click();
    await expect.poll(() => page.locator("details table tbody tr").count()).toBeGreaterThan(3);
    expect(errors).toEqual([]);
  });
}

test("essaim : les points sont dessinés et un secteur s'isole", async ({ page }) => {
  const errors = await open(page, "/visualisations/essaim");
  const canvas = page.locator("canvas[role=img]");
  await expect(canvas).toHaveAttribute("aria-label", /\d+ sites industriels/);
  const encre = () =>
    canvas.evaluate((c: HTMLCanvasElement) => {
      const d = c.getContext("2d")!.getImageData(0, 0, c.width, c.height).data;
      let n = 0;
      for (let i = 3; i < d.length; i += 4) if (d[i] > 200) n++;
      return n;
    });
  await expect.poll(encre).toBeGreaterThan(5000);
  await page.getByRole("button", { name: /^Énergie et chaleur/ }).click();
  await expect(page.getByRole("button", { name: /^Déchets et eaux usées/ })).toHaveAttribute("aria-pressed", "false");
  expect(errors).toEqual([]);
});

test("galerie : toutes les formes sont liées", async ({ page }) => {
  await open(page, "/visualisations");
  for (const f of [...FORMES.map((x) => x.path), "/visualisations/essaim", "/visualisations/bulles"]) await expect(page.locator(`a[href="${f}"]`).first()).toBeVisible();
});
