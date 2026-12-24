import { expect, test } from "@playwright/test";
import { open } from "./helpers";

test("échelle et niveau de zoom en bas à droite : ×1 à l'ouverture, puis suivent la carte", async ({ page }) => {
  const errors = await open(page, "/?vue=eau");
  const echelle = page.locator(".pp-echelle");
  await expect(echelle).toBeVisible();
  await expect(echelle.locator(".pp-echelle-zoom")).toHaveText("×1");
  const b = (await echelle.boundingBox())!;
  expect(b.x + b.width).toBeGreaterThan(1280 - 30);
  expect(b.y + b.height).toBeGreaterThan(800 - 60);

  // la barre mesure bien la distance qu'elle annonce
  await page.evaluate(() => window.__carte!.jumpTo({ center: [2.35, 46.5], zoom: 9 }));
  await expect(echelle.locator(".pp-echelle-trait")).toHaveText("10 km");
  const attendu = await page.evaluate(() => {
    const degre = 10_000 / ((40075016.686 / 360) * Math.cos((46.5 * Math.PI) / 180));
    const m = window.__carte!;
    return m.project([2.35 + degre, 46.5]).x - m.project([2.35, 46.5]).x;
  });
  expect(Math.abs((await echelle.locator(".pp-echelle-trait").boundingBox())!.width - attendu)).toBeLessThan(1);

  const avant = await echelle.locator(".pp-echelle-zoom").textContent();
  await page.getByRole("button", { name: "Zoomer", exact: true }).click();
  await expect(echelle.locator(".pp-echelle-zoom")).not.toHaveText(avant!);
  expect(errors).toEqual([]);
});

// l'échelle reste lisible : ni sous la frise, ni sur la fiche d'un lieu
for (const [largeur, adresse, voisin] of [
  [1280, "/?vue=air", ".pp-frise"],
  [1024, "/?vue=air", ".pp-frise"],
  [1280, "/?vue=eau&lat=45.75&lon=4.85&lieu=Lyon&insee=69123", "role=complementary[name='Lyon']"],
  [390, "/?vue=air", ".pp-frise"],
] as const)
  test(`échelle dégagée en ${largeur} px : ${voisin}`, async ({ page }) => {
    await page.setViewportSize({ width: largeur, height: 800 });
    await open(page, adresse, { air: true });
    await expect(page.locator(voisin)).toBeVisible();
    await expect
      .poll(async () => {
        const [a, b] = [(await page.locator(".pp-echelle").boundingBox())!, (await page.locator(voisin).boundingBox())!];
        return a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y;
      })
      .toBe(false);
  });
