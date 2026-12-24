import { expect, test, type Page } from "@playwright/test";
import { open } from "./helpers";

// Filet des navires : dessiné par la carte graphique à tous les zooms, il s'ouvre au clic et a sa version à plat.
type Filet = { implementation?: { visible: boolean; drawn: boolean; state: string; count: number } };
const filet = (page: Page) =>
  page.evaluate(() => {
    const f = (window.__carte?.getLayer("filet") as Filet | undefined)?.implementation;
    return f ? { visible: f.visible, drawn: f.drawn, state: f.state, count: f.count } : null;
  });
const plat = (page: Page) => page.evaluate(() => window.__carte?.getLayer("navires-plat") && window.__carte.getLayoutProperty("navires-plat", "visibility"));
const viser = (page: Page, ll: [number, number], zoom: number) =>
  page.evaluate(([c, z]) => {
    const m = window.__carte!;
    m.jumpTo({ center: c as [number, number], zoom: z as number });
    const p = m.project(c as [number, number]);
    const r = m.getCanvas().getBoundingClientRect();
    return { x: p.x + r.left, y: p.y + r.top };
  }, [ll, zoom]);

for (const theme of ["papier", "sombre"])
  test(`filet des navires, ${theme} : il reste en volume de près, le survol et le clic lisent la maille`, async ({ page }) => {
    await page.addInitScript((t) => localStorage.setItem("pp-theme", t), theme);
    const errors = await open(page, "/?vue=territoire&p=navires");
    await expect(page.getByRole("heading", { name: "Le filet des navires" })).toBeVisible();
    await expect.poll(async () => (await filet(page))?.drawn, { timeout: 30_000 }).toBe(true);
    expect((await filet(page))!.count).toBeGreaterThan(25_000);
    expect(await plat(page)).toBe("none");
    for (const z of [6.2, 7.5, 9]) {
      const p = await viser(page, [-6.05, 48.45], z);
      await page.mouse.move(p.x - 3, p.y);
      await page.mouse.move(p.x, p.y);
      await expect(page.locator(".pp-popup")).toContainText("km d'Ouessant");
      expect(await filet(page)).toMatchObject({ visible: true, drawn: true, state: "ok" });
    }
    const p = await viser(page, [-6.05, 48.45], 9);
    await page.mouse.click(p.x, p.y);
    await expect(page).toHaveURL(/releve=navires/);
    await expect(page.getByRole("heading", { level: 2, name: /km d'Ouessant/ })).toBeVisible();
    await expect(page.getByText("pas une mesure. La place des routes est celle de 2019")).toBeVisible();
    await page.reload();
    await expect(page.getByRole("heading", { level: 2, name: /km d'Ouessant/ })).toBeVisible({ timeout: 30_000 });
    expect(errors).toEqual([]);
  });

test("navires à plat : une couleur par maille, la fiche s'ouvre aussi, et le filet revient", async ({ page }) => {
  const errors = await open(page, "/?vue=territoire&p=navires&plat=1");
  await expect.poll(() => plat(page), { timeout: 30_000 }).toBe("visible");
  expect((await filet(page))!.visible).toBe(false);
  const p = await viser(page, [0.15, 49.45], 9);
  await page.mouse.click(p.x, p.y);
  await expect(page.getByRole("heading", { level: 2, name: "Devant Le Havre" })).toBeVisible();
  await page.getByRole("button", { name: "En volume" }).click();
  await expect.poll(async () => (await filet(page))?.drawn).toBe(true);
  expect(await plat(page)).toBe("none");
  // une autre couche : la mer redevient celle du fond
  await page.getByRole("button", { name: "Radon", exact: true }).click();
  await expect.poll(async () => (await filet(page))?.visible).toBe(false);
  expect(errors).toEqual([]);
});
