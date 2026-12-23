import { expect, test, type Page } from "@playwright/test";
import { open } from "./helpers";

// Eau du robinet en gouttes : la couche est dessinée par la carte graphique, on lit son état et on la
// touche à la souris.
type Couche = { visible: boolean; drawn: boolean; count: number; gouttes: { sorte: string; k: string; ratio: number; loin: [number, number]; pres: [number, number] }[] };
const lire = (page: Page) =>
  page.evaluate(() => {
    const m = window.__carte as unknown as { style?: { _layers?: Record<string, { implementation?: Couche }> } } | undefined;
    const l = m?.style?._layers?.gouttes?.implementation;
    return l ? { visible: l.visible, drawn: l.drawn, count: l.count, polluants: [...new Set(l.gouttes.map((g) => g.k))].sort() } : null;
  });
const dessine = (page: Page) => expect.poll(async () => (await lire(page))?.drawn, { timeout: 30_000 }).toBe(true);

/** Cadre la carte sur la plus forte goutte et rend sa place à l'écran. */
const viser = (page: Page, zoom: number) =>
  page.evaluate((z) => {
    const m = window.__carte as unknown as { style: { _layers: Record<string, { implementation: Couche }> }; jumpTo(o: object): void; project(ll: [number, number]): { x: number; y: number }; getCanvas(): HTMLCanvasElement };
    const g = m.style._layers.gouttes.implementation.gouttes.at(-1)!;
    const [x, y] = z > 8.6 ? g.pres : g.loin;
    const ll: [number, number] = [x * 360 - 180, (Math.atan(Math.sinh(Math.PI * (1 - 2 * y))) * 180) / Math.PI];
    m.jumpTo({ center: ll, zoom: z });
    const p = m.project(ll);
    const r = m.getCanvas().getBoundingClientRect();
    return { x: p.x + r.left, y: p.y + r.top };
  }, zoom);

for (const fond of ["papier", "sombre"]) {
  test(`gouttes du robinet, fond ${fond} : les trois polluants, puis un seul, infobulle et fiche`, async ({ page }) => {
    await page.addInitScript((f) => localStorage.setItem("pp-fond-2", JSON.stringify({ fond: f })), fond);
    const errors = await open(page, "/?vue=eau");
    await expect(page.getByRole("button", { name: "Gouttes", exact: true })).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByRole("heading", { name: "Chaque goutte compte" })).toBeVisible();
    await dessine(page);
    expect((await lire(page))!.count).toBeGreaterThan(20_000);
    expect((await lire(page))!.polluants).toEqual(["no3", "pest", "pfas"]);
    await expect(page).toHaveURL(/p=tous/);

    // l'infobulle donne les trois polluants, de loin comme de près
    for (const zoom of [7, 10]) {
      const p = await viser(page, zoom);
      await page.mouse.move(p.x - 3, p.y - 3);
      await page.mouse.move(p.x, p.y);
      const bulle = page.locator(".maplibregl-popup.pp-popup");
      await expect(bulle).toContainText("× la limite");
      await expect(bulle).toContainText("Nitrates");
      await expect(bulle).toContainText("PFAS");
    }
    const p = await viser(page, 10);
    await page.mouse.click(p.x, p.y);
    await expect(page).toHaveURL(/insee=/);

    // un polluant seul : l'adresse le garde
    await page.goto("/?vue=eau&p=pfas");
    await dessine(page);
    expect((await lire(page))!.polluants).toEqual(["pfas"]);
    await page.getByRole("button", { name: "Les trois", exact: true }).click();
    await expect.poll(async () => (await lire(page))!.polluants.length).toBe(3);

    // les autres échelles effacent les gouttes
    await page.getByRole("button", { name: "Départements", exact: true }).click();
    await expect.poll(async () => (await lire(page))!.visible).toBe(false);
    expect(errors).toEqual([]);
  });
}
