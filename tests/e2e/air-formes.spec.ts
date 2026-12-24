import { expect, test, type Page } from "@playwright/test";
import { open } from "./helpers";

// Vitrail (ozone), brume (particules), fleurs (pollens) : une forme par polluant, et l'ancienne carte au choix.
type Couche = { implementation?: { opacite?: number; visible?: boolean; prog?: unknown; echec?: boolean } };
const etat = (page: Page) =>
  page.evaluate(() => {
    const m = window.__carte;
    const c = (id: string) => (m?.getLayer(id) as Couche | undefined)?.implementation;
    const verre = m?.getLayer("vitrail-verre-0") ? m.getLayoutProperty("vitrail-verre-0", "visibility") === "visible" : false;
    return [verre && "vitrail", (c("air-brume")?.opacite ?? 0) > 0 && !!c("air-brume")?.prog && !c("air-brume")?.echec && "sol", c("air-fleurs")?.visible && !!c("air-fleurs")?.prog && !c("air-fleurs")?.echec && "fleurs", (c("air-champ")?.opacite ?? 0) > 0 && "feuilles"].filter(Boolean);
  });
const attendre = (page: Page, v: string[]) => expect.poll(() => etat(page), { timeout: 30_000 }).toEqual(v);

test("chaque polluant prend sa forme, « à plat » rend l'ancienne carte", async ({ page }) => {
  const errors = await open(page, "/?vue=air&p=ozone", { air: true });
  await attendre(page, ["vitrail"]);
  await page.getByRole("button", { name: "PM2,5", exact: true }).click();
  await attendre(page, ["sol"]);
  await page.getByRole("button", { name: "NO₂", exact: true }).click();
  await attendre(page, ["feuilles"]);
  await expect(page.getByRole("switch", { name: "À plat" })).toHaveCount(0);
  await page.getByRole("button", { name: "O₃", exact: true }).click();
  await page.getByRole("switch", { name: "À plat" }).click();
  await attendre(page, ["feuilles"]);
  await expect(page).toHaveURL(/plat=1/);
  await page.getByRole("switch", { name: "À plat" }).click();
  await attendre(page, ["vitrail"]);
  expect(errors).toEqual([]);
});

test("ozone : les carreaux sont teintés à la valeur de l'heure", async ({ page }) => {
  await open(page, "/?vue=air&p=ozone", { air: true });
  await expect
    .poll(() => page.evaluate(() => {
        const m = window.__carte as unknown as { getSource(id: string): unknown; getFeatureState(f: object): { vitre?: string } } | undefined;
        return m?.getSource("vitrail-0") ? (m.getFeatureState({ source: "vitrail-0", id: 100 }).vitre ?? "") : "";
      }), { timeout: 30_000 })
    .toMatch(/^rgb\(/);
});

test("pollens : la saison en fleurs, un pollen mis en avant, la fiche d'une fleur", async ({ page }) => {
  const errors = await open(page, "/?vue=air&p=pollens", { air: true });
  await attendre(page, ["sol", "fleurs"]);
  const cartouche = page.getByRole("complementary", { name: "Ce que montre la carte" });
  await expect(cartouche.getByRole("heading", { name: "La France en fleurs" })).toBeVisible();
  await expect(page.locator(".pp-frise")).toHaveCount(0);
  await page.getByRole("button", { name: "Ambroisie", exact: true }).click();
  await expect(page).toHaveURL(/p=ragweed_pollen/);
  await expect(cartouche.getByRole("heading", { name: "Pollen d'ambroisie" })).toBeVisible();
  // une fleur au milieu de la carte
  const xy = await page.evaluate(() => {
    const m = window.__carte!;
    const f = (m.getLayer("air-fleurs") as unknown as { implementation: { d: { points: [number, number, number][] } } }).implementation.d.points;
    const p = f.filter((q) => q[2] < 2).sort((a, b) => Math.hypot(a[0] - 3, a[1] - 46) - Math.hypot(b[0] - 3, b[1] - 46))[0];
    const r = m.getCanvas().getBoundingClientRect();
    const q = m.project([p[0], p[1]]);
    return { x: q.x + r.left, y: q.y + r.top };
  });
  await page.mouse.click(xy.x, xy.y);
  const bulle = page.locator(".pp-popup", { hasText: "Pollens, saison" });
  await expect(bulle).toBeVisible();
  await bulle.getByRole("button", { name: "Ouvrir la fiche du lieu" }).click();
  await expect(page).toHaveURL(/lat=/);
  expect(errors).toEqual([]);
});

test("pollens au clavier : le viseur lit une fleur, Entrée ouvre sa saison", async ({ page }) => {
  await open(page, "/?vue=air&p=pollens", { air: true });
  await attendre(page, ["sol", "fleurs"]);
  const toile = page.locator(".maplibregl-canvas");
  await toile.focus();
  await page.keyboard.press("n");
  await expect(page.locator(".maplibregl-map [role=status]").filter({ hasText: /pollens|semaine du/i })).toHaveCount(1);
  await page.keyboard.press("Enter");
  await expect(page.locator(".pp-popup", { hasText: "Pollens, saison" })).toBeVisible();
});
