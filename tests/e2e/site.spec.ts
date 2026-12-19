import { expect, test } from "@playwright/test";
import { LAT, LON, openSite as open } from "./site-fixtures";

// Vue satellite d'un site : ouverture au clic sur une usine, frise des dates (années IGN sondées),
// avant / après au séparateur, bâtiment cliquable, photos au sol. Toutes les sources sont simulées.

test("vue satellite d'une usine : dates IGN, avant / après, bâtiment, photo au sol", async ({ page }) => {
  const errors = await open(page, `/?vue=industrie&site=${LAT},${LON}&sn=${encodeURIComponent("Usine de Lacq")}&sk=industrie`);
  const vue = page.getByRole("dialog", { name: "Usine de Lacq" });
  await expect(vue).toBeVisible();
  await expect(vue.getByText("Site industriel déclarant des rejets")).toBeVisible();

  // frise : années sondées (1950-65, 2008, 2018), image récente, Sentinel-2 annuel et du 15 décembre
  const dates = vue.getByRole("listbox", { name: "Dates d'image disponibles" });
  for (const d of ["1950-65", "2008", "2018", "IGN récent", "S2 2024"]) await expect(dates.getByRole("option", { name: d, exact: true })).toBeVisible();
  await expect(dates.getByRole("option", { name: "2012", exact: true })).toHaveCount(0);
  await expect(dates.getByRole("option", { name: /15 déc/ })).toBeVisible();

  // bâtiment du site sélectionné d'office
  await expect(vue.getByText("Usage : industriel")).toBeVisible();
  await expect(vue.getByText("Apparu sur les relevés IGN en 1961")).toBeVisible();
  // emprise de l'usine (BD TOPO) reconnue : le point est dedans
  await expect(vue.getByRole("button", { name: /Emprise du site\s*Usine de Lacq/ })).toBeVisible();

  // avant / après : 1950-65 contre IGN récent, séparateur au clavier
  await vue.getByRole("button", { name: "Avant / après" }).click();
  const slider = vue.getByRole("slider", { name: "Séparateur avant / après" });
  await expect(slider).toHaveAttribute("aria-valuetext", /1950-65 sur 50 %.*IGN récent sur 50 %/);
  await slider.focus();
  await page.keyboard.press("Shift+ArrowRight");
  await expect(slider).toHaveAttribute("aria-valuenow", "55");
  await vue.getByRole("option", { name: "2008", exact: true }).click(); // côté « avant » actif
  await expect(slider).toHaveAttribute("aria-valuetext", /^2008 sur 55 %/);

  // photo au sol
  await vue.getByRole("tab", { name: /Au sol/ }).click();
  await expect(vue.getByText(/13\d m · vers le site/)).toBeVisible();
  await vue.getByText(/13\d m · vers le site/).click();
  await expect(page.getByRole("dialog", { name: /Photo au sol du 8 janvier 2025/ })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog", { name: /Photo au sol/ })).toHaveCount(0);

  // webcams : sans clé Windy, lien vers la carte des webcams
  await vue.getByRole("tab", { name: /Caméras/ }).click();
  await expect(vue.getByRole("link", { name: /webcams autour sur Windy/ })).toBeVisible();

  await page.screenshot({ path: "test-results/site-avant-apres.png" });
  await page.keyboard.press("Escape");
  await expect(vue).toHaveCount(0);
  await expect(page).not.toHaveURL(/site=/);
  expect(errors).toEqual([]);
});

type Pointable = {
  queryRenderedFeatures(o: { layers: string[] } | [number, number]): { geometry: { coordinates: [number, number] }; layer: { id: string } }[];
  project(c: [number, number]): { x: number; y: number };
};

test("clic sur une usine de la vue Industrie : la vue satellite s'ouvre", async ({ page }) => {
  const errors = await open(page, "/?vue=industrie");
  const pt = await expect
    .poll(
      () =>
        page.evaluate(() => {
          const m = window.__carte as unknown as Pointable;
          if (!m) return null;
          // attendre que les sites Seveso (chargés à part) soient dessinés avant de chercher une place libre
          if (!m.queryRenderedFeatures({ layers: ["seveso"] }).length) return null;
          // une usine seule sous le clic : un site Seveso ou un accident posé dessus ouvrirait sa propre fiche
          const libre = (c: Pointable, p: { x: number; y: number }) => c.queryRenderedFeatures([p.x, p.y]).filter((f) => f.layer.id !== "industrie" && /seveso|accident|sols|dc/.test(f.layer.id)).length === 0;
          const f = m.queryRenderedFeatures({ layers: ["industrie"] })
            .map((x) => m.project(x.geometry.coordinates))
            .find((p) => p.x > 420 && p.x < 1200 && p.y > 120 && p.y < 650 && libre(m, p));
          return f ? 1 : null;
        }),
      { timeout: 30_000 },
    )
    .toBe(1);
  void pt;
  const at = await page.evaluate(() => {
    const m = window.__carte as unknown as Pointable;
    const libre = (c: Pointable, p: { x: number; y: number }) => c.queryRenderedFeatures([p.x, p.y]).filter((f) => f.layer.id !== "industrie" && /seveso|accident|sols|dc/.test(f.layer.id)).length === 0;
    // et rien de l'interface (cartouche, boutons, annotations) posé au-dessus de ce point
    const canvas = document.querySelector("canvas.maplibregl-canvas")!;
    const r = canvas.getBoundingClientRect();
    const degage = (p: { x: number; y: number }) => document.elementFromPoint(r.left + p.x, r.top + p.y) === canvas;
    return m.queryRenderedFeatures({ layers: ["industrie"] })
      .map((x) => m.project(x.geometry.coordinates))
      .find((p) => p.x > 420 && p.x < 1200 && p.y > 120 && p.y < 650 && libre(m, p) && degage(p))!;
  });
  await page.locator("canvas.maplibregl-canvas").first().click({ position: { x: at.x, y: at.y } });
  await expect(page.getByRole("dialog").filter({ hasText: "Site industriel déclarant des rejets" })).toBeVisible();
  await expect(page).toHaveURL(/site=.*sk=industrie/);
  expect(errors).toEqual([]);
});
