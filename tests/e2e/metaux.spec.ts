import { expect, test, type Page } from "@playwright/test";
import { open } from "./helpers";

// Métaux des sols : métal dessiné en direct à tous les zooms, version à plat, choix du métal, fiche au clic.
type Metal = { implementation?: { visible: boolean; drawn: boolean; count: number } };
const metal = (page: Page) =>
  page.evaluate(() => {
    const l = (window.__carte?.getLayer("metal") as Metal | undefined)?.implementation;
    return l && { visible: l.visible, drawn: l.drawn, count: l.count };
  });
const dessine = (page: Page) => expect.poll(async () => (await metal(page))?.drawn, { timeout: 30_000 }).toBe(true);
const aller = (page: Page, centre: [number, number], zoom: number) => page.evaluate(([c, z]) => window.__carte!.jumpTo({ center: c as [number, number], zoom: z as number }), [centre, zoom]);
const cercles = (page: Page) => page.evaluate(() => window.__carte?.getLayoutProperty("metaux", "visibility"));
/** Part de pixels cuivrés vifs au milieu de l'écran : le métal est vraiment à l'image. */
const cuivre = async (page: Page, x: number, y: number) => {
  const png = await page.screenshot({ clip: { x: x - 6, y: y - 6, width: 12, height: 12 } });
  return page.evaluate(async (b64) => {
    const img = await createImageBitmap(await (await fetch(`data:image/png;base64,${b64}`)).blob());
    const c = new OffscreenCanvas(img.width, img.height).getContext("2d")!;
    c.drawImage(img, 0, 0);
    const p = c.getImageData(0, 0, img.width, img.height).data;
    let n = 0;
    for (let i = 0; i < p.length; i += 4) if (p[i] > 170 && p[i] - p[i + 2] > 70) n++;
    return n / (p.length / 4);
  }, png.toString("base64"));
};
const VIGNOBLE = "Cadillac-sur-Garonne";

test("le métal reste en volume du pays à la commune, et chaque métal a sa carte", async ({ page, request }) => {
  const d = await (await request.get("/data/metaux.json")).json();
  const r = d.rows.find((l: unknown[]) => l[1] === VIGNOBLE);
  const errors = await open(page, "/?vue=territoire&p=metaux");
  await dessine(page);
  for (const z of [6.5, 9, 11]) {
    await aller(page, [r[2], r[3]], z);
    const c = await page.evaluate((l) => window.__carte!.project(l), [r[2], r[3]] as [number, number]);
    await expect.poll(() => cuivre(page, c.x, c.y), { message: `zoom ${z}` }).toBeGreaterThan(0.8);
  }
  await expect(page.locator("aside[aria-label='Ce que montre la carte'] h2")).toHaveText("Le métal dans la terre");
  await page.getByRole("group", { name: "Métal", exact: true }).getByRole("button", { name: "Mercure" }).click();
  await expect(page).toHaveURL(/p=metaux-hg/);
  await expect.poll(async () => (await metal(page))?.count).toBe(d.rows.filter((l: unknown[]) => l[d.columns.indexOf("hg_surf")] != null).length);
  await expect(page.getByText("prélèvements contiennent plus de mercure")).toBeVisible();
  expect(errors).toEqual([]);
});

for (const plat of [false, true])
  test(`un clic sur une coulée ouvre ses huit métaux${plat ? ", à plat aussi" : ""}`, async ({ page, request }) => {
    const d = await (await request.get("/data/metaux.json")).json();
    const r = d.rows.find((l: unknown[]) => l[1] === VIGNOBLE);
    const errors = await open(page, `/?vue=territoire&p=metaux${plat ? "&plat=1" : ""}`);
    if (plat) {
      await expect.poll(() => cercles(page), { timeout: 30_000 }).toBe("visible");
      expect((await metal(page))?.visible).toBe(false);
    } else {
      await dessine(page);
      expect(await cercles(page)).toBe("none");
    }
    await aller(page, [r[2], r[3]], 8);
    const c = await page.evaluate((l) => window.__carte!.project(l), [r[2], r[3]] as [number, number]);
    await expect(async () => {
      await page.mouse.move(c.x + 3, c.y);
      await page.mouse.move(c.x, c.y);
      await expect(page.locator(".pp-popup")).toContainText(VIGNOBLE, { timeout: 800 });
    }).toPass();
    const fiche = page.locator("aside[aria-labelledby=pp-place-title]");
    await expect(async () => {
      if (await fiche.count()) return;
      await page.mouse.click(c.x, c.y);
      await expect(fiche).toBeVisible({ timeout: 1500 });
    }).toPass();
    await expect(fiche.getByRole("heading", { level: 2 })).toHaveText(`Secteur de ${VIGNOBLE}`);
    for (const m of ["Cuivre", "Plomb", "Cadmium", "Mercure", "Arsenic", "Zinc", "Nickel", "Chrome"]) await expect(fiche.getByRole("listitem").filter({ hasText: m }).first()).toBeVisible();
    await expect(page).toHaveURL(/releve=metaux/);
    // la fiche suit le métal choisi au lieu de se fermer
    await page.goto(`/?vue=territoire&p=metaux-pb&releve=metaux:${r[0]}`);
    await expect(fiche).toContainText("Plomb :", { timeout: 30_000 });
    expect(errors).toEqual([]);
  });
