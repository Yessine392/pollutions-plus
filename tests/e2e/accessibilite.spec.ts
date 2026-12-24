import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { expect, test, type Page } from "@playwright/test";
import { expectDrawn, open } from "./helpers";

const AXE = readFileSync(createRequire(`${process.cwd()}/package.json`).resolve("axe-core/axe.min.js"), "utf8");

/** Défauts WCAG 2.2 A et AA relevés par axe-core sur la page affichée. */
async function defauts(page: Page) {
  await page.evaluate(AXE);
  return page.evaluate(async () => {
    const axe = (window as unknown as { axe: { run(c: Document, o: object): Promise<{ violations: { id: string; nodes: { html: string }[] }[] }> } }).axe;
    const r = await axe.run(document, { runOnly: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] });
    return r.violations.flatMap((v) => v.nodes.map((n) => `${v.id} : ${n.html.slice(0, 160)}`));
  });
}
const annonce = (page: Page) => page.locator(".maplibregl-map > [role=status]").first();
/** Arrive sur la carte au clavier, comme avec Tab : le focus doit être « visible ». */
async function allerCarte(page: Page) {
  await page.keyboard.press("Tab");
  await page.locator(".maplibregl-canvas").first().focus();
  await expect(page.locator(".pp-viseur").first()).toBeVisible();
}

for (const theme of ["papier", "sombre"])
  for (const url of ["/?vue=eau&p=no3", "/?vue=industrie", "/commune/69123", "/tendances", "/recits/nitrates", "/licences", "/visualisations/voisins"])
    test(`contrastes et noms accessibles, ${theme} : ${url}`, async ({ page }) => {
      await page.emulateMedia({ reducedMotion: "reduce" });
      await page.addInitScript((t) => localStorage.setItem("pp-theme", t), theme);
      await open(page, url);
      if (url.startsWith("/?")) await expect.poll(() => page.evaluate(() => !!window.__carte?.getLayer("stations"))).toBe(true);
      await expect(page.getByRole("heading", { level: 1 }).first()).toBeAttached();
      expect(await defauts(page)).toEqual([]);
    });

test("carte au clavier : le viseur lit une station, passe à la suivante, ouvre sa fiche et reprend la main", async ({ page }) => {
  const errors = await open(page, "/?vue=nappes&echelle=points");
  await expectDrawn(page, ["riv-dots"]);
  await page.evaluate(() => window.__carte!.jumpTo({ center: [1.5, 47.5], zoom: 9 }));
  await allerCarte(page);
  await page.keyboard.press("n");
  await expect(annonce(page)).toContainText("Nitrates");
  const premier = await annonce(page).textContent();
  await expect(async () => {
    await page.keyboard.press("n");
    await expect(annonce(page)).not.toHaveText(premier!, { timeout: 1500 });
  }).toPass();
  await page.keyboard.press("Enter");
  const fiche = page.locator("aside[aria-labelledby=pp-place-title]");
  await expect(fiche).toBeVisible();
  await expect(fiche.getByRole("heading", { level: 2 })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(fiche).toHaveCount(0);
  await expect(page.locator(".maplibregl-canvas").first()).toBeFocused();
  // la souris reprend la main : le viseur s'efface
  await page.mouse.move(800, 300);
  await expect(page.locator(".pp-viseur").first()).toBeHidden();
  expect(errors).toEqual([]);
});

test("carte au clavier : les volumes dessinés dans une image se visent aussi", async ({ page }) => {
  await open(page, "/?vue=territoire&p=baignade");
  await expect.poll(() => page.evaluate(() => window.__carte?.getLayer("rendu-baignade") && window.__carte.getLayoutProperty("rendu-baignade", "visibility"))).toBe("visible");
  await allerCarte(page);
  await expect(async () => {
    await page.keyboard.press("n");
    await expect(annonce(page)).toContainText("Qualité :", { timeout: 2000 });
  }).toPass();
});

test("menu : Tab reste dans la fenêtre, Échap rend le focus au bouton", async ({ page }) => {
  await open(page, "/?vue=eau");
  const bouton = page.getByRole("button", { name: "Menu", exact: true });
  await bouton.focus();
  await page.keyboard.press("Enter");
  const menu = page.getByRole("dialog", { name: "Tout le site" });
  await expect(menu).toBeVisible();
  for (let i = 0; i < 60; i++) await page.keyboard.press("Tab");
  expect(await menu.evaluate((m) => m.contains(document.activeElement))).toBe(true);
  await page.keyboard.press("Escape");
  await expect(bouton).toBeFocused();
});

test("vues : les flèches passent d'un onglet à l'autre", async ({ page }) => {
  await open(page, "/?vue=eau");
  await page.getByRole("tab", { name: "Robinet" }).focus();
  await page.keyboard.press("ArrowRight");
  await expect(page.getByRole("tab", { name: "Rivières" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/vue=rivieres/);
});
