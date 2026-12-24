import { expect, test } from "@playwright/test";
import { open } from "./helpers";

// Mode clair / foncé : visible sur la carte et sur les pages, gardé d'une page et d'une visite à l'autre.
test("mode foncé : choisi sur la carte, suivi sur les pages, puis retour au clair", async ({ page }) => {
  const errors = await open(page, "/?vue=eau&p=no3");
  const html = page.locator("html");
  await expect(html).toHaveAttribute("data-theme", "papier");
  await expect.poll(() => page.evaluate(() => !!window.__carte?.getLayer("stations"))).toBe(true);

  await page.getByRole("button", { name: "Mode foncé" }).click();
  await expect(html).toHaveAttribute("data-theme", "sombre");
  await expect(page.getByRole("button", { name: "Mode foncé" })).toHaveAttribute("aria-pressed", "true");
  // la carte est repeinte sans perdre la vue
  await expect(page.getByRole("tab", { name: "Robinet" })).toHaveAttribute("aria-selected", "true");
  await expect.poll(() => page.locator(".maplibregl-map").first().getAttribute("data-profil")).toBe("sombre");

  await page.goto("/tendances");
  await expect(html).toHaveAttribute("data-theme", "sombre");
  await page.getByRole("button", { name: "Mode clair" }).click();
  await expect(html).toHaveAttribute("data-theme", "papier");

  // les récits restent foncés, la carte revient au clair
  await page.goto("/recits/nitrates");
  await expect(html).toHaveAttribute("data-theme", "sombre");
  await page.goto("/");
  await expect(html).toHaveAttribute("data-theme", "papier");
  await expect.poll(() => page.locator(".maplibregl-map").first().getAttribute("data-profil")).toBe("clair");
  expect(errors).toEqual([]);
});

test("mode foncé : le satellite garde son image", async ({ page }) => {
  await page.addInitScript(() => localStorage.getItem("pp-fond-2") ?? localStorage.setItem("pp-fond-2", JSON.stringify({ fond: "satellite" })));
  await open(page, "/");
  await expect.poll(() => page.evaluate(() => !!window.__carte?.getLayer("fond"))).toBe(true);
  await page.getByRole("button", { name: "Mode foncé" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "sombre");
  await expect.poll(() => page.evaluate(() => !!window.__carte?.getLayer("fond"))).toBe(true);
});

// Le foncé ne revient pas aux anciennes cartes : mêmes représentations, jeu de tuiles noir.
for (const [url, couche, tuiles] of [
  ["/?vue=territoire&p=pesticides", "rendu-pesticides", "pesticides-sombre"],
  ["/?vue=territoire&p=artif", "rendu-artif", "artif-sombre"],
  ["/?vue=territoire&p=radon", "rendu-radon", "radon-sombre"],
  ["/?vue=territoire&p=baignade", "rendu-baignade", "baignade-sombre"],
  ["/?vue=territoire&p=littoral", "rendu-littoral", "littoral-sombre"],
  ["/?vue=territoire&p=plages", "rendu-plages", "plages-sombre"],
  ["/?vue=territoire&p=steu", "rendu-steu", "steu-sombre"],
  ["/?vue=territoire&p=medicaments", "rendu-medicaments", "medicaments-sombre"],
  ["/?vue=industrie&dechets=1", "rendu-dechets", "dechets-sombre"],
  ["/?vue=territoire&p=mines", "rendu-mines", "mines-sombre"],
  ["/?vue=territoire&p=algues", "rendu-algues", "algues-sombre"],
  ["/?vue=territoire&p=radio", "rendu-radio", "radio-sombre"],
  ["/?vue=territoire&p=nitrates", "rendu-zones", "zones-sombre"],
  ["/?vue=rivieres&p=no3", "rendu-rivieres-no3", "rivieres-no3-sombre"],
  ["/?vue=territoire&p=lumiere", "rendu-nuit", "nuit"],
])
  test(`mode foncé : ${couche} en version noire`, async ({ page }) => {
    const lues: string[] = [];
    page.on("response", (r) => r.ok() && r.url().includes("/data/rendus/") && lues.push(r.url()));
    await page.addInitScript(() => localStorage.setItem("pp-theme", "sombre"));
    const errors = await open(page, url);
    await expect.poll(() => page.evaluate((id) => window.__carte?.getLayer(id) && window.__carte.getLayoutProperty(id, "visibility"), couche)).toBe("visible");
    await expect.poll(() => lues.some((u) => u.includes(`/data/rendus/${tuiles}/`))).toBe(true);
    expect(errors).toEqual([]);
  });
