import { expect, test, type Page } from "@playwright/test";
import { open } from "./helpers";

// Vingt ans de nitrates en sequins : dessinés en direct à tous les zooms, rivières et nappes, à plat, fiche au clic.
type Couche = { implementation?: { visible: boolean; drawn: boolean; dessines: number } };
const sequins = (page: Page) =>
  page.evaluate(() => {
    const l = (window.__carte?.getLayer("sequins") as Couche | undefined)?.implementation;
    return l && { visible: l.visible, drawn: l.drawn, dessines: l.dessines };
  });
const dessine = (page: Page) => expect.poll(async () => (await sequins(page))?.drawn, { timeout: 30_000 }).toBe(true);
const aller = (page: Page, centre: [number, number], zoom: number) => page.evaluate(([c, z]) => window.__carte!.jumpTo({ center: c as [number, number], zoom: z as number }), [centre, zoom]);
const disques = (page: Page) => page.evaluate(() => window.__carte?.getLayoutProperty("evolution", "visibility"));
/** Part de pixels bleu-vert autour d'un point de l'écran : le sequin couché est vraiment à l'image. */
const bleuVert = async (page: Page, x: number, y: number) => {
  const png = await page.screenshot({ clip: { x: x - 4, y: y - 4, width: 8, height: 8 } });
  return page.evaluate(async (b64) => {
    const img = await createImageBitmap(await (await fetch(`data:image/png;base64,${b64}`)).blob());
    const c = new OffscreenCanvas(img.width, img.height).getContext("2d")!;
    c.drawImage(img, 0, 0);
    const p = c.getImageData(0, 0, img.width, img.height).data;
    let n = 0;
    for (let i = 0; i < p.length; i += 4) if (p[i + 2] - p[i] > 60) n++;
    return n / (p.length / 4);
  }, png.toString("base64"));
};
type Ligne = [string, string, string, number, number, number, number];
/** Un point de l'intérieur des Côtes-d'Armor en forte baisse, sans voisin proche. */
const choisir = (l: Ligne[]) => l.find((r) => r[2] === "22" && r[6] - r[5] < -10 && r[4] < 48.4 && l.every((o) => o === r || Math.hypot(o[3] - r[3], o[4] - r[4]) > 0.06))!;

test("les sequins restent en volume du pays à la commune, en rivière et en nappe", async ({ page, request }) => {
  const d = await (await request.get("/data/carte/evolution.json")).json();
  const r = choisir(d.rivieres);
  const errors = await open(page, "/?vue=territoire&p=evolution");
  await dessine(page);
  for (const z of [6.5, 9, 11]) {
    await aller(page, [r[3], r[4]], z);
    const c = await page.evaluate((l) => window.__carte!.project(l), [r[3], r[4]] as [number, number]);
    await expect.poll(() => bleuVert(page, c.x, c.y + (z > 8 ? 10 : 0)), { message: `zoom ${z}` }).toBeGreaterThan(0.8);
  }
  await expect(page.locator("aside[aria-label='Ce que montre la carte'] h2")).toHaveText("Côté pile, côté face");
  await page.getByRole("group", { name: "Milieu", exact: true }).getByRole("button", { name: "Nappes" }).click();
  await expect(page).toHaveURL(/p=evolution-nap/);
  await expect(page.getByRole("complementary", { name: "Ce que montre la carte" }).getByText("des points suivis dans les nappes ont baissé")).toBeVisible();
  expect((await sequins(page))?.visible).toBe(true);
  expect(errors).toEqual([]);
});

for (const plat of [false, true])
  test(`un clic sur un sequin ouvre la fiche de son point${plat ? ", à plat aussi" : ""}`, async ({ page, request }) => {
    const d = await (await request.get("/data/carte/evolution.json")).json();
    const r = choisir(d.rivieres);
    const errors = await open(page, `/?vue=territoire&p=evolution${plat ? "&plat=1" : ""}`);
    if (plat) {
      await expect.poll(() => disques(page), { timeout: 30_000 }).toBe("visible");
      expect((await sequins(page))?.visible).toBe(false);
    } else {
      await dessine(page);
      expect(await disques(page)).toBe("none");
    }
    await aller(page, [r[3], r[4]], 9);
    const c = await page.evaluate((l) => window.__carte!.project(l), [r[3], r[4]] as [number, number]);
    if (!plat) c.y += 8; // couché vers le bas
    await expect(async () => {
      await page.mouse.move(c.x + 2, c.y);
      await page.mouse.move(c.x, c.y);
      await expect(page.locator(".pp-popup")).toContainText(r[1], { ignoreCase: true, timeout: 800 });
    }).toPass();
    const fiche = page.locator("aside[aria-labelledby=pp-place-title]");
    await expect(async () => {
      if (await fiche.count()) return;
      await page.mouse.click(c.x, c.y);
      await expect(fiche).toBeVisible({ timeout: 1500 });
    }).toPass();
    await expect(fiche).toContainText("en baisse");
    await expect(fiche).toContainText(`point ${r[0]}`);
    await expect(page).toHaveURL(new RegExp(`releve=evolution`));
    // la fiche d'une rivière ne reste pas ouverte sur la carte des nappes
    await page.goto(`/?vue=territoire&p=evolution-nap&releve=evolution:${r[0]}`);
    await dessine(page);
    await expect(fiche).toHaveCount(0);
    expect(errors).toEqual([]);
  });
