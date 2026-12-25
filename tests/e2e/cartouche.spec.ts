import { expect, test } from "@playwright/test";
import { open } from "./helpers";

// Habillage façon mapped.earth : cartouche éditorial, France détachée, relief des territoires.

const vis = (page: import("@playwright/test").Page, id: string) => page.evaluate((i) => window.__carte?.getLayoutProperty(i, "visibility"), id);

test("cartouche : titre, codage et chiffre clé de la vue ; France détachée", async ({ page }) => {
  const errors = await open(page, "/?vue=eau&p=pfas");
  const c = page.getByRole("complementary", { name: "Ce que montre la carte" });
  await expect(c.getByRole("heading", { name: "PFAS dans l'eau du robinet" })).toBeVisible();
  await expect(c).toContainText("Rien d'autre n'est codé");
  await expect(c).toContainText("au-dessus de la limite");
  await expect.poll(() => vis(page, "masque-voile")).toBe("visible");
  await page.getByRole("tab", { name: "Industrie", exact: true }).click();
  await expect(c.getByRole("heading", { name: /Rejets de/ })).toBeVisible();
  expect(errors).toEqual([]);
});

// Fenêtre d'un petit ordinateur, panneau ouvert : le cartouche couvrait la Bretagne et coupait les mots de sa légende
for (const [largeur, hauteur] of [
  [1086, 622],
  [1280, 700],
])
  test(`cartouche à ${largeur} px : il laisse voir l'ouest du pays, sans mot coupé`, async ({ page }) => {
    await page.setViewportSize({ width: largeur, height: hauteur });
    const errors = await open(page, "/?vue=territoire&p=plages");
    const c = page.getByRole("complementary", { name: "Ce que montre la carte" });
    await expect(c.getByRole("heading", { name: "Ce que la mer nous rend" })).toBeVisible();
    await expect(c.getByRole("listitem").first()).toBeVisible();
    await expect.poll(() => page.evaluate(() => !!window.__carte && !window.__carte.isMoving())).toBe(true);
    const pointe = await page.evaluate(() => window.__carte!.project([-4.8, 48.4]).x + window.__carte!.getCanvas().getBoundingClientRect().left);
    const droites = await c.locator(".pp-cartouche-num, li").evaluateAll((l) => l.map((e) => e.getBoundingClientRect().right));
    expect(Math.max(...droites)).toBeLessThan(pointe);
    // six marches nommées, de « très faible » à « extrême » : chaque mot tient sur une ligne
    await page.goto("/?vue=air&p=no2");
    const mots = c.locator(".pp-palier-mot");
    await expect(mots).toHaveCount(6);
    expect(await mots.last().evaluate((e) => e.getBoundingClientRect().height / parseFloat(getComputedStyle(e).lineHeight))).toBeLessThan(1.5);
    expect(errors).toEqual([]);
  });

test("relief : les départements s'élèvent et la carte s'incline", async ({ page }) => {
  const errors = await open(page, "/?vue=rivieres&p=no3&echelle=dep");
  const relief = page.getByRole("switch", { name: "Relief" });
  await relief.click();
  await expect(relief).toHaveAttribute("aria-checked", "true");
  await expect.poll(() => vis(page, "terr-dep-relief")).toBe("visible");
  // l'aplat reste pour le survol, mais transparent
  await expect.poll(() => page.evaluate(() => (window.__carte as unknown as { getPaintProperty(l: string, p: string): unknown }).getPaintProperty("terr-dep-fill", "fill-opacity"))).toBe(0);
  await expect.poll(() => page.evaluate(() => window.__carte?.getPitch() ?? 0), { timeout: 20_000 }).toBeGreaterThan(30);
  await relief.click();
  await expect.poll(() => vis(page, "terr-dep-relief")).toBe("none");
  expect(errors).toEqual([]);
});

test("relief de la maille : des colonnes hexagonales", async ({ page }) => {
  const errors = await open(page, "/?vue=eau&p=no3&echelle=hex");
  await page.getByRole("switch", { name: "Relief" }).click();
  await expect.poll(() => vis(page, "hex-relief")).toBe("visible");
  await expect(page.getByRole("complementary", { name: "Ce que montre la carte" })).toContainText("en relief");
  expect(errors).toEqual([]);
});

test("annotations : les valeurs les plus fortes sont nommées sur la carte", async ({ page }) => {
  const errors = await open(page, "/?vue=industrie");
  const annots = page.locator(".pp-annot");
  await expect(annots).toHaveCount(4);
  await expect(annots.first().locator(".pp-annot-val")).toContainText("t");
  // aplats par département : plus d'annotations ponctuelles
  await page.goto("/?vue=eau&p=no3&echelle=dep");
  await expect(page.locator(".pp-annot")).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("cadran du temps : les 24 mois des rivières tournent sur un anneau des mois", async ({ page }) => {
  const errors = await open(page, "/?vue=rivieres&p=no3");
  await page.getByRole("button", { name: /Rejouer les/ }).click();
  const cadran = page.locator("svg.pp-cadran");
  await expect(cadran).toBeVisible();
  await expect(cadran.locator(".pp-cadran-grad")).toHaveCount(12);
  await page.getByRole("button", { name: /Pause/ }).first().click();
  expect(errors).toEqual([]);
});

test("profil en coupe : deux clics tracent une ligne et son profil s'affiche", async ({ page }) => {
  const errors = await open(page, "/?vue=rivieres&p=no3");
  await page.getByRole("button", { name: "Coupe" }).click();
  await page.waitForFunction(() => !!window.__carte);
  const pts = await page.evaluate(() => {
    const m = window.__carte!;
    const r = m.getCanvas().getBoundingClientRect();
    return [[-4.3, 48.3], [7.6, 48.6]].map(([lon, lat]) => {
      const p = m.project([lon, lat]);
      return [p.x + r.left, p.y + r.top];
    });
  });
  await page.mouse.click(pts[0][0], pts[0][1]);
  await page.mouse.click(pts[1][0], pts[1][1]);
  const profil = page.getByRole("region", { name: "Profil en coupe" });
  await expect(profil).toBeVisible();
  await expect(profil).toContainText(/\d+ mesures? à moins de 8 km/);
  await expect.poll(() => vis(page, "coupe-trait")).not.toBe("none");
  // les annotations s'effacent pendant la coupe
  await expect(page.locator(".pp-annot")).toHaveCount(0);
  await profil.getByRole("button", { name: "Fermer le profil" }).click();
  await expect(profil).toBeHidden();
  expect(errors).toEqual([]);
});

test("légende en paliers nommés et compteur cumulé pendant la relecture des mois", async ({ page }) => {
  const errors = await open(page, "/?vue=eau&p=pfas&echelle=points");
  const c = page.getByRole("complementary", { name: "Ce que montre la carte" });
  await expect(c.locator(".pp-palier")).toHaveCount(4);
  await expect(c.locator(".pp-palier-mot").last()).toHaveText("au-dessus");
  await page.goto("/?vue=rivieres&p=no3");
  await page.getByRole("button", { name: /Rejouer les/ }).click();
  await page.getByRole("button", { name: /Pause/ }).first().click();
  await expect(c.locator("[data-compteur]")).toBeVisible();
  await expect(c).toContainText(/dépassements? cumulés?/);
  const lire = async () => Number(((await c.locator("[data-compteur] .pp-cartouche-num").textContent()) ?? "0").replace(/\D/g, ""));
  const avant = await lire();
  await page.getByRole("slider", { name: "Mois affiché" }).press("ArrowRight");
  await expect.poll(lire).toBeGreaterThanOrEqual(avant);
  expect(errors).toEqual([]);
});
