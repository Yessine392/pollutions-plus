import { expect, test } from "@playwright/test";
import { open } from "./helpers";

// Tout ce qui se touche fait au moins 40 px de haut dans les réglages de la carte et le menu.
test("téléphone : zones à toucher assez grandes", async ({ page }) => {
  await open(page, "/?vue=eau");
  await page.getByRole("button", { name: "Réglages", exact: true }).click();
  const petits = () =>
    page.evaluate(() =>
      [...document.querySelectorAll<HTMLElement>(".pp-dock :is(button, a, select), .pp-barre button, .maplibregl-ctrl-group button, [role=dialog] :is(button, a)")]
        .filter((e) => e.checkVisibility({ visibilityProperty: true }) && getComputedStyle(e).display !== "inline")
        .map((e) => ({ h: e.getBoundingClientRect().height, t: (e.getAttribute("aria-label") ?? e.textContent ?? "").trim().slice(0, 40) }))
        .filter((e) => e.h > 0 && e.h < 39.5),
    );
  expect(await petits()).toEqual([]);
  await page.getByRole("button", { name: "Fermer", exact: true }).click();
  await page.getByRole("button", { name: "Menu", exact: true }).click();
  await expect(page.getByRole("dialog", { name: "Tout le site" })).toBeVisible();
  expect(await petits()).toEqual([]);
});
