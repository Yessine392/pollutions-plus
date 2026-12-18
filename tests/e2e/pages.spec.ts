import { expect, test } from "@playwright/test";
import { open } from "./helpers";

// Pages éditoriales : elles répondent, ont un titre principal et pas d'erreur JavaScript
const PAGES = [
  ["/ma-commune", /autour de chez vous/],
  ["/classements", /Classements/],
  ["/comparer", /Comparer des communes/],
  ["/territoires", /territoire par territoire/],
  ["/recits/pfas", /polluants éternels/],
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
