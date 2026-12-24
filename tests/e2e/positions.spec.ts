import { expect, test } from "@playwright/test";
import { expectDrawn, open } from "./helpers";

const COLONNES = ["nom", "commune", "insee", "seuil", "lon", "lat", "naf", "ied", "etat", "aiot", "accidents", "dernier", "precis"];
const site = (nom: string, lon: number, precis: number) => [nom, "Donges", "44052", "haut", lon, 47.31, "19", 1, "En exploitation avec titre", nom, 0, "", precis];

test("un site mal situé est cerclé de pointillés, sa bulle dit pourquoi, et le cercle part avec sa couche", async ({ page }) => {
  await page.route("**/data/seveso.json", (r) => r.fulfill({ json: { updated: "2026-12-19", total: 2, haut: 2, bas: 0, columns: COLONNES, rows: [site("DOUTEUX", -2.07, 5), site("SUR", -2.05, 1)] } }));
  const errors = await open(page, "/?vue=industrie&p=co2");
  await expectDrawn(page, ["seveso"]);
  await page.evaluate(() => window.__carte!.jumpTo({ center: [-2.06, 47.31], zoom: 12 }));
  await expectDrawn(page, ["seveso-approx"]);
  const cercles = () => page.evaluate(() => (window.__carte!.queryRenderedFeatures({ layers: ["seveso-approx"] }) as { properties: { nom: string } }[]).map((f) => f.properties.nom));
  expect(new Set(await cercles())).toEqual(new Set(["DOUTEUX"]));

  const viser = async (lon: number) => {
    const p = await page.evaluate((l) => {
      const c = window.__carte!;
      const [q, r] = [c.project([l, 47.31]), c.getCanvas().getBoundingClientRect()];
      return { x: q.x + r.x, y: q.y + r.y };
    }, lon);
    await page.mouse.move(p.x - 3, p.y);
    await page.mouse.move(p.x, p.y);
  };
  const bulle = page.locator(".pp-popup");
  await viser(-2.07);
  await expect(bulle).toContainText("Position incertaine : deux registres officiels");
  await viser(-2.05);
  await expect(bulle).toContainText("SUR");
  await expect(bulle).not.toContainText("Position");

  await page.getByTestId("seveso-toggles").getByRole("button", { name: /établissements Seveso/ }).click();
  await expect.poll(() => page.evaluate(() => window.__carte?.getLayoutProperty("seveso-approx", "visibility"))).toBe("none");
  expect(errors).toEqual([]);
});
