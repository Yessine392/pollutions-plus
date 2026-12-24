import { expect, test, type Page } from "@playwright/test";
import { open } from "./helpers";

// De près, les cartes en volume restent en volume : dessin en direct, infobulle et clic compris.
type Couche = { implementation?: { dessines: number; lots: { donnees: Float64Array }[] } };
const dessines = (page: Page) => page.evaluate(() => (window.__carte?.getLayer("volumes-pres") as Couche | undefined)?.implementation?.dessines ?? 0);
const aller = async (page: Page, center: [number, number], zoom: number) => {
  await expect.poll(() => page.evaluate(() => !!window.__carte?.getLayer("volumes-pres")), { timeout: 30_000 }).toBe(true);
  await page.evaluate(([c, z]) => window.__carte!.jumpTo({ center: c as [number, number], zoom: z as number }), [center, zoom]);
};

const VUES: { nom: string; url: string; centre: [number, number] }[] = [
  { nom: "pesticides", url: "/?vue=territoire&p=pesticides", centre: [2.6, 48.6] },
  { nom: "sols consommés", url: "/?vue=territoire&p=artif", centre: [1.44, 43.6] },
  { nom: "baignade", url: "/?vue=territoire&p=baignade", centre: [-1.2, 44.5] },
  { nom: "littoral", url: "/?vue=territoire&p=littoral", centre: [-1.2, 46] },
  { nom: "nappes creusées", url: "/?vue=nappes&echelle=creux", centre: [2.6, 49.2] },
  { nom: "puits", url: "/?vue=nappes&echelle=puits", centre: [2.6, 49.2] },
  { nom: "déchets des plages", url: "/?vue=territoire&p=plages", centre: [7.1, 43.5] },
  { nom: "stations d'épuration", url: "/?vue=territoire&p=steu", centre: [2.35, 48.8] },
  { nom: "médicaments", url: "/?vue=territoire&p=medicaments", centre: [3.06, 50.6] },
  { nom: "décharges et incinérateurs", url: "/?vue=industrie&dechets=1", centre: [2.75, 48.95] },
  { nom: "vannes des usines", url: "/?vue=industrie&usines=vannes", centre: [0.82, 45.87] },
  { nom: "poids des usines", url: "/?vue=industrie&usines=poids", centre: [4.92, 43.45] },
  { nom: "anciennes mines", url: "/?vue=territoire&p=mines", centre: [3.94, 44.03] },
  { nom: "niveau de vie", url: "/?vue=territoire&p=niveau", centre: [2.35, 48.9] },
  { nom: "algues vertes", url: "/?vue=territoire&p=algues", centre: [-2.75, 48.6] },
  { nom: "radioactivité", url: "/?vue=territoire&p=radio", centre: [-4.256, 48.455] },
  { nom: "anciens sites", url: "/?vue=territoire&p=casias", centre: [5.03, 45.75] },
  { nom: "extinction des lumières", url: "/?vue=territoire&p=lumiere-ext", centre: [4.83, 45.76] },
  { nom: "sols pollués en gouttes", url: "/?vue=industrie&sites=buvard", centre: [4.85, 45.74] },
  { nom: "plastique en briques", url: "/?vue=industrie&sites=briques", centre: [5.66, 46.25] },
];
for (const { nom, url, centre } of VUES)
  test(`${nom} : les volumes restent de la région à la commune`, async ({ page }) => {
    const errors = await open(page, url);
    for (const z of [8.6, 10, 12.5]) {
      await aller(page, centre, nom === "littoral" || nom === "baignade" ? Math.min(z, 9.5) : z);
      await expect.poll(() => dessines(page)).toBeGreaterThan(0);
    }
    expect(errors).toEqual([]);
  });

test("nappes nommées : de près, l'eau garde ses berges et les points de mesure en sortent", async ({ page }) => {
  const errors = await open(page, "/?vue=nappes");
  await aller(page, [3.6, 49.1], 9.5);
  await expect.poll(() => dessines(page)).toBeGreaterThan(0);
  for (const l of ["masses-eau", "masses-berge"])
    await expect.poll(() => page.evaluate((id) => (window.__carte!.getLayer(id) ? window.__carte!.queryRenderedFeatures({ layers: [id] }).length : 0), l)).toBeGreaterThan(0);
  expect(errors).toEqual([]);
});

for (const [p, toit] of [["radon", "plateau-radon3-toit-fr"], ["nitrates", "plateau-zones-toit"]])
  test(`${p} : le plateau garde sa falaise de près`, async ({ page }) => {
    const errors = await open(page, `/?vue=territoire&p=${p}`);
    await aller(page, [-2.9, 48], 8.7);
    await expect.poll(() => page.evaluate((l) => (window.__carte!.getLayer(l) ? window.__carte!.queryRenderedFeatures({ layers: [l] }).length : 0), toit)).toBeGreaterThan(0);
    expect(errors).toEqual([]);
  });

test("pesticides : de près, la colonne survolée lit la commune à son pied", async ({ page }) => {
  await open(page, "/?vue=territoire&p=pesticides");
  await aller(page, [2.6, 48.6], 8.7);
  await expect.poll(() => dessines(page)).toBeGreaterThan(50);
  const c = await page.evaluate(() => window.__carte!.project([2.9, 48.5]));
  await expect(async () => {
    await page.mouse.move(c.x + 3, c.y);
    await page.mouse.move(c.x, c.y);
    await expect(page.locator(".pp-popup")).toContainText("kg/km²", { timeout: 800 });
  }).toPass();
  await expect(page.locator(".pp-popup")).toHaveCount(1);
});

test("littoral : de près, l'éprouvette entière répond, pas seulement son pied", async ({ page }) => {
  await open(page, "/?vue=territoire&p=littoral");
  await aller(page, [-1.14, 44.68], 9);
  await expect.poll(() => dessines(page)).toBeGreaterThan(0);
  const c = await page.evaluate(() => {
    const m = window.__carte!;
    const lot = (m.getLayer("volumes-pres") as unknown as Required<Couche>).implementation.lots[1].donnees;
    let [ici, d] = [{ x: 0, y: 0 }, Infinity];
    for (let o = 0; o < lot.length; o += 14) {
      const lat = (Math.atan(Math.exp((0.5 - lot[o + 1]) * 2 * Math.PI)) * 360) / Math.PI - 90;
      const p = m.project([lot[o] * 360 - 180, lat]);
      const e = Math.hypot(p.x - 640, p.y - 400);
      if (e < d) [ici, d] = [{ x: p.x, y: p.y }, e];
    }
    return ici;
  });
  await expect(async () => {
    await page.mouse.move(c.x + 3, c.y - 60);
    await page.mouse.move(c.x, c.y - 60);
    await expect(page.locator(".pp-popup")).toContainText("ROCCH", { timeout: 800 });
  }).toPass();
  await expect(page.locator(".pp-popup")).toHaveCount(1);
});
