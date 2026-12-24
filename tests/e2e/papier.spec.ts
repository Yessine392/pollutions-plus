import { expect, test, type Page } from "@playwright/test";
import { open } from "./helpers";

// Thème papier : rendus posés sur les bonnes vues, effacés de près, et vue de nuit dans le noir.
const visible = (page: Page, id: string) => page.evaluate((l) => (window.__carte?.getLayer(l) ? window.__carte.getLayoutProperty(l, "visibility") !== "none" : null), id);

// les silhouettes arrivent après l'image : on repasse jusqu'à ce que l'infobulle réponde
const survoler = (page: Page, ou: [number, number]) =>
  expect(async () => {
    const p = await page.evaluate((c) => window.__carte!.project(c), ou);
    await page.mouse.move(p.x + 3, p.y);
    await page.mouse.move(p.x, p.y);
    await expect(page.locator(".pp-popup")).toBeVisible({ timeout: 500 });
  }).toPass();

test("papier : les pesticides se dressent en colonnes, avec leur infobulle", async ({ page }) => {
  const errors = await open(page, "/?vue=territoire&p=pesticides");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "papier");
  await expect.poll(() => visible(page, "rendu-pesticides")).toBe(true);
  expect(await visible(page, "rendu-nuit")).toBe(false);
  // de loin le rendu porte son ombre ; de près le relief fin prend la suite
  expect(await visible(page, "ombrage")).toBe(false);
  expect(await visible(page, "ombrage-fin")).toBe(true);
  await survoler(page, [2.2, 47.9]);
  await expect(page.locator(".pp-popup").getByText("kg/km²")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Des montagnes de pesticides" })).toBeVisible();
  expect(errors).toEqual([]);
});

test("sols consommés : les piles se survolent et se cliquent, en clair comme en foncé", async ({ page }) => {
  const errors = await open(page, "/?vue=territoire&p=artif");
  await expect.poll(() => visible(page, "rendu-artif")).toBe(true);
  await expect(page.locator(".pp-cartouche h2")).toContainText("Des villes posées sur les champs");
  await survoler(page, [1.44, 43.9]);
  const bulle = page.locator(".pp-popup");
  await expect(bulle.getByText("hectares consommés")).toBeVisible();
  // une seule infobulle, une seule colonne cernée, et tout s'efface en mer
  await expect(bulle).toHaveCount(1);
  await expect.poll(() => page.evaluate(() => window.__carte!.queryRenderedFeatures({ layers: ["rendu-colonne"] }).length)).toBeGreaterThan(0);
  const p = await page.evaluate(() => window.__carte!.project([1.44, 43.9]));
  await page.mouse.click(p.x, p.y);
  await expect.poll(() => new URL(page.url()).searchParams.get("insee")).toMatch(/^\d/);
  const mer = await page.evaluate(() => window.__carte!.project([-3.5, 45.2]));
  await page.mouse.move(mer.x, mer.y);
  await expect(bulle).toHaveCount(0);
  await page.evaluate(() => localStorage.setItem("pp-fond-2", JSON.stringify({ ...JSON.parse(localStorage.getItem("pp-fond-2") ?? "{}"), fond: "sombre" })));
  await page.goto("/?vue=territoire&p=artif");
  await expect.poll(() => visible(page, "rendu-artif")).toBe(true);
  expect(errors).toEqual([]);
});

const VOLUMES = [
  { p: "radon", rendu: "radon", titre: "Le sol qui rayonne" },
  { p: "baignade", rendu: "baignade", titre: "Un collier de perles", site: "LAC D'AYDAT" },
  { p: "littoral", rendu: "littoral", titre: "Le littoral en éprouvettes", site: "Comprian" },
  { p: "steu", rendu: "steu", titre: "Que rejettent nos stations d'épuration ?", site: "AURILLAC (SOULEYRIE N°2)" },
  { p: "medicaments", rendu: "medicaments", titre: "Ce que nos rivières avalent" },
  { p: "mines", rendu: "mines", titre: "Ce que la mine a laissé" },
  { p: "algues", rendu: "algues", titre: "Où s'échouent les algues vertes ?", site: "Golfe du Morbihan" },
  { p: "radio", rendu: "radio", titre: "La radioactivité de tous les jours", site: "1103", bulle: "LANDERNEAU" },
  { p: "nitrates", rendu: "zones", titre: "La terre sous surveillance" },
];
for (const { p, rendu, titre, site, bulle } of VOLUMES)
  test(`${p} : la carte en volume`, async ({ page }) => {
    const errors = await open(page, `/?vue=territoire&p=${p}`);
    await expect.poll(() => visible(page, `rendu-${rendu}`)).toBe(true);
    await expect(page.locator(".pp-cartouche h2")).toContainText(titre);
    // la carte vole vers la Bretagne à l'ouverture : un survol pendant le vol perdrait son infobulle
    if (p === "algues") await expect.poll(() => page.evaluate(() => window.__carte!.getZoom() > 6.5 && !window.__carte!.isMoving())).toBe(true);
    if (site) {
      // le survol lit le dessin, puis les points exacts prennent la suite de près
      const { rows } = await (await page.request.get(`/data/rendus/${rendu}.json`)).json();
      const d: number[] = rows.find((r: unknown[]) => r[0] === site || r[1] === site).at(-1);
      let [x, y, sx, sy] = [0, 0, 0, 0];
      for (let k = 0; k < d.length; k += 2) {
        x += d[k];
        y += d[k + 1];
        sx += x;
        sy += y;
      }
      await survoler(page, [sx / (d.length / 2) / 1000, sy / (d.length / 2) / 1000]);
      await expect(page.locator(".pp-popup")).toHaveCount(1);
      await expect(page.locator(".pp-popup")).toContainText(bulle ?? site);
      const couche = rendu === "littoral" ? "rocch" : rendu;
      expect(await page.evaluate((c) => window.__carte!.getLayer(c)?.minzoom, couche)).toBeGreaterThan(7);
    }
    expect(errors).toEqual([]);
  });

test("papier : la lumière la nuit se lit dans le noir, puis le clair revient", async ({ page }) => {
  await open(page, "/?vue=territoire&p=lumiere");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "sombre");
  await expect.poll(() => visible(page, "rendu-nuit")).toBe(true);
  await page.getByRole("button", { name: "Radon", exact: true }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "papier");
  await expect.poll(() => visible(page, "rendu-nuit")).toBe(false);
});

test("industrie : les petites cartes changent de polluant", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await open(page, "/?vue=industrie&p=so2");
  const nox = page.locator(".pp-vignette", { hasText: "NOx" });
  await nox.click();
  await expect(nox).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator(".pp-cartouche h2")).toContainText("NOx");
  await expect(page.locator(".pp-parts")).toContainText("du total");
});

for (const [vue, couche] of [["nitrates", "no3"], ["glyphosate", "gly"]])
  test(`papier : faisceaux de fils pour ${vue}`, async ({ page }) => {
    await open(page, `/?vue=rivieres&p=${couche}&echelle=rubans`);
    await expect.poll(() => visible(page, `rendu-rivieres-${couche}`)).toBe(true);
    const r = await page.request.get(`/data/rendus/rivieres-${couche}/6/32/22.webp`);
    expect(r.headers()["content-type"]).toContain("image/webp");
  });

test("nappes nommées par défaut, puits, nappes creusées et champ au choix, un rendu par polluant", async ({ page }) => {
  const errors = await open(page, "/?vue=nappes");
  const choisir = (name: string) => page.locator(".pp-seg").getByRole("button", { name, exact: true });
  await expect(choisir("Nappes")).toHaveAttribute("aria-pressed", "true");
  await expect.poll(() => visible(page, "rendu-masses-no3")).toBe(true);
  await expect.poll(() => visible(page, "masses-noms")).toBe(true);
  await choisir("Puits").click();
  await expect.poll(() => visible(page, "rendu-puits-no3")).toBe(true);
  expect(await visible(page, "rendu-masses-no3")).toBe(false);
  expect(await visible(page, "masses-eau")).toBe(false);
  await expect(page).toHaveURL(/echelle=puits/);
  await choisir("Creusée").click();
  await expect.poll(() => visible(page, "rendu-nappes-no3")).toBe(true);
  await page.getByRole("button", { name: "Champ", exact: true }).click();
  await expect.poll(() => visible(page, "rendu-nappes-no3")).toBe(false);
  await expect(page).toHaveURL(/echelle=champ/);
  await choisir("Nappes").click();
  await expect(page).not.toHaveURL(/echelle=/);
  await page.getByRole("button", { name: /PFAS/ }).first().click();
  await expect.poll(() => visible(page, "rendu-masses-pfas")).toBe(true);
  for (const id of ["nappes", "puits", "masses"].flatMap((g) => ["no3", "ades", "pfas"].flatMap((p) => [`${g}-${p}`, `${g}-${p}-sombre`]))) {
    const r = await page.request.get(`/data/rendus/${id}/6/32/22.webp`);
    expect(r.headers()["content-type"], id).toContain("image/webp");
  }
  expect(errors).toEqual([]);
});
