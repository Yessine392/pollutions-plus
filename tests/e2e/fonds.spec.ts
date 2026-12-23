import { expect, test } from "@playwright/test";
import { open } from "./helpers";

// Fonds de carte : le volet s'ouvre, un fond image se pose sous les données sans effacer les couches
// du site, l'habillage s'ajoute, et le choix est gardé pour la visite suivante.
type M = {
  getLayer(id: string): unknown;
  getLayoutProperty(id: string, p: string): unknown;
  getStyle(): { layers: { id: string }[] };
  getMaxPitch(): number;
  getTerrain(): unknown;
};

test("fonds de carte : choix, habillage, mémoire", async ({ page }) => {
  const errors = await open(page, "/");
  await expect.poll(() => page.evaluate(() => !!(window as unknown as { __carte?: M }).__carte?.getLayer("stations"))).toBe(true);

  const bouton = page.getByRole("button", { name: "Fonds", exact: true });
  await bouton.click();
  const volet = page.getByRole("dialog", { name: "Fond de carte" });
  await expect(volet).toBeVisible();
  await volet.getByRole("radio", { name: "Plan IGN", exact: true }).click();
  await expect(volet.getByRole("radio", { name: "Plan IGN", exact: true })).toHaveAttribute("aria-checked", "true");

  // le fond image est la première couche après le fond uni, les couches de données restent
  const ordre = await page.evaluate(() => {
    const ids = (window as unknown as { __carte: M }).__carte.getStyle().layers.map((l) => l.id);
    return { fond: ids.indexOf("fond"), stations: ids.indexOf("stations") };
  });
  expect(ordre.fond).toBe(1);
  expect(ordre.stations).toBeGreaterThan(ordre.fond);

  // satellite : frise de dates
  await volet.getByRole("radio", { name: "Satellite", exact: true }).click();
  await volet.getByRole("button", { name: "S2 2021", exact: true }).click();
  await expect(volet.getByRole("button", { name: "S2 2021", exact: true })).toHaveAttribute("data-active", "true");

  // habillage : ombrage et relief 3D
  await volet.getByRole("switch", { name: "Ombrage du relief" }).click();
  await expect.poll(() => page.evaluate(() => !!(window as unknown as { __carte: M }).__carte.getLayer("hab-ombrage"))).toBe(true);
  await volet.getByRole("switch", { name: "Relief en 3D" }).click();
  await expect.poll(() => page.evaluate(() => (window as unknown as { __carte: M }).__carte.getMaxPitch())).toBeGreaterThan(60);

  // Échap referme le volet ; le choix est relu à la visite suivante (sans la 3D, qui repart à plat)
  await page.keyboard.press("Escape");
  await expect(volet).toBeHidden();
  await page.reload();
  await expect.poll(() => page.evaluate(() => !!(window as unknown as { __carte?: M }).__carte?.getLayer("fond"))).toBe(true);
  expect(await page.evaluate(() => !!(window as unknown as { __carte: M }).__carte.getTerrain())).toBe(false);
  expect(await page.evaluate(() => !!(window as unknown as { __carte: M }).__carte.getLayer("hab-ombrage"))).toBe(true);

  // retour au fond sombre : plus de couche image
  await bouton.click();
  await page.getByRole("dialog", { name: "Fond de carte" }).getByRole("radio", { name: "Sombre", exact: true }).click();
  // le site passe en thème sombre (la page se recharge pour repeindre la carte)
  await expect(page.locator("html")).toHaveAttribute("data-theme", "sombre");
  await expect
    .poll(() =>
      page.evaluate(() => {
        const m = (window as unknown as { __carte?: M }).__carte;
        return m?.getLayer("stations") ? !!m.getLayer("fond") : null;
      }),
    )
    .toBe(false);
  expect(errors).toEqual([]);
});
