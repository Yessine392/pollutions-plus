import { expect, test } from "@playwright/test";
import { expectDrawn, expectRendu, open } from "./helpers";

// Chaque vue de la carte : l'onglet s'active, le bon fichier est chargé et la carte dessine des objets.
const VUES = [
  { onglet: "Air", fichier: null, couches: ["stations"] },
  // les gouttes du robinet sont dessinées en direct (voir gouttes.spec.ts)
  { onglet: "Robinet", fichier: "/data/carte/robinet.json", couches: [] },
  // par défaut, les rivières s'écoulent : les rubans (invisibles) portent les infobulles
  { onglet: "Rivières", fichier: "/data/carte/reseau.json", couches: ["reseau-hit"] },
  { onglet: "Nappes", fichier: "/data/carte/nappes-nno3.json", couches: ["masses-eau"] },
  { onglet: "Industrie", fichier: "/data/industrie.json", couches: ["industrie"] },
  { onglet: "Territoire", fichier: "/data/pesticides.json", rendu: "pesticides" },
] as const;

for (const v of VUES) {
  test(`vue ${v.onglet}`, async ({ page }) => {
    const errors = await open(page, "/");
    const data = v.fichier ? page.waitForResponse((r) => r.url().endsWith(v.fichier!) && r.ok()) : null;
    await page.getByRole("tab", { name: v.onglet, exact: true }).click();
    await expect(page.getByRole("tab", { name: v.onglet, exact: true })).toHaveAttribute("aria-selected", "true");
    await data;
    if ("rendu" in v) await expectRendu(page, v.rendu);
    else if (v.couches.length) await expectDrawn(page, [...v.couches]);
    expect(errors).toEqual([]);
  });
}

// Couches WebGL personnalisées (champ continu, rivières qui s'écoulent, lignes de courant) : elles ne
// se prêtent pas à queryRenderedFeatures, on lit leur état.
async function customState(page: import("@playwright/test").Page, id: string) {
  return page.evaluate((i) => {
    const m = window.__carte as unknown as { style?: { _layers?: Record<string, { implementation?: Record<string, unknown> }> } } | undefined;
    const l = m?.style?._layers?.[i]?.implementation;
    return l ? { visible: l.visible, count: l.count, drawn: l.drawn, state: l.state } : null;
  }, id);
}

test("rendus continus : champ du robinet et des nappes, rivières qui s'écoulent", async ({ page }) => {
  const errors = await open(page, "/?vue=eau&p=no3&echelle=champ");
  await expect(page.getByRole("button", { name: "Champ", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect.poll(async () => (await customState(page, "champ"))?.drawn, { timeout: 30_000 }).toBe(true);
  expect((await customState(page, "champ"))?.count).toBeGreaterThan(1000);
  // « Détail » rend les points et l'adresse le garde
  await page.getByRole("button", { name: "Détail", exact: true }).click();
  await expect.poll(async () => (await customState(page, "champ"))?.visible).toBe(false);
  await expect(page).toHaveURL(/echelle=points/);
  await expectDrawn(page, ["eau-dots"]);
  // rivières : le tracé WebGL reçoit des tronçons
  await page.getByRole("tab", { name: "Rivières", exact: true }).click();
  await expect.poll(async () => (await customState(page, "flux"))?.count, { timeout: 30_000 }).toBeGreaterThan(0);
  expect((await customState(page, "flux"))?.visible).toBe(true);
  expect(errors).toEqual([]);
});

test("Rivières : choisir un cours d'eau par son nom ou sur la carte", async ({ page }) => {
  const errors = await open(page, "/?vue=rivieres&p=no3");
  await expect.poll(async () => (await customState(page, "flux"))?.count, { timeout: 30_000 }).toBeGreaterThan(5000);
  await page.getByPlaceholder("Chercher une rivière").fill("loire");
  await page.getByRole("option").getByRole("button", { name: "Loire", exact: true }).click();
  const fiche = page.getByTestId("cours-fiche");
  await expect(fiche).toContainText("Loire");
  await expect(fiche).toContainText("Principaux affluents");
  await expectDrawn(page, ["cours-sel"]);
  // un affluent, puis retour au fleuve par sa confluence
  await fiche.getByRole("button", { name: "Allier", exact: true }).click();
  await expect(fiche).toContainText("se jette dans Loire");
  await fiche.getByRole("button", { name: "Loire", exact: true }).click();
  await expect(fiche.locator(".pp-display")).toHaveText("Loire");
  // clic sur le tracé au centre de l'écran : la fiche suit le cours d'eau cliqué
  await fiche.getByRole("button", { name: "Fermer" }).click();
  await expect(fiche).toHaveCount(0);
  const pt = await page.evaluate(() => {
    const m = (window as unknown as { __carte: import("maplibre-gl").Map }).__carte;
    const f = m.queryRenderedFeatures({ layers: ["reseau-hit"] }).find((x) => Number(x.properties.w) > 4);
    if (!f) return null;
    const c = (f.geometry as GeoJSON.LineString).coordinates[0];
    const p = m.project(c as [number, number]);
    const r = m.getCanvas().getBoundingClientRect();
    return { x: r.left + p.x, y: r.top + p.y };
  });
  expect(pt).not.toBeNull();
  await page.mouse.click(pt!.x, pt!.y);
  await expect(fiche).toBeVisible();
  expect(errors).toEqual([]);
});

test("Territoire : chaque couche s'affiche", async ({ page }) => {
  const errors = await open(page, "/?vue=territoire&p=pesticides");
  await expectRendu(page, "pesticides");
  for (const [bouton, couches] of [
    ["Friches", ["sis"]],
    ["Radon", ["tc-fill-fr"]],
  ] as const) {
    await page.getByRole("button", { name: bouton, exact: true }).click();
    await expectDrawn(page, [...couches]);
  }
  // de loin, la baignade se lit dans ses perles ; ses points exacts les remplacent de près
  await page.getByRole("button", { name: "Baignade", exact: true }).click();
  await expectRendu(page, "baignade");
  await page.evaluate(() => window.__carte!.jumpTo({ center: [-1.17, 44.66], zoom: 9 }));
  await expectDrawn(page, ["baignade"]);
  expect(errors).toEqual([]);
});

test("Territoire : l'artificialisation et ses trois mesures", async ({ page, request }) => {
  const errors = await open(page, "/?vue=territoire&p=artif");
  const seg = page.getByRole("group", { name: "Mesure de l'artificialisation" });
  await expect(seg).toBeVisible();
  // tant que la première collecte n'a pas tourné, le fichier manque : le panneau l'annonce
  const collecte = (await request.get("/data/artif.json")).ok();
  for (const bouton of ["Consommés", "Artificialisé", "Imperméable"]) {
    await seg.getByRole("button", { name: bouton, exact: true }).click();
    if (collecte && bouton === "Consommés") await expectRendu(page, "artif");
    else if (collecte) await expectDrawn(page, ["tc-fill-fr"]);
    else await expect(page.getByText(/Nouvelle couche/)).toBeVisible();
  }
  expect(errors).toEqual([]);
});

test("Territoire : la pollution lumineuse et ses trois mesures", async ({ page, request }) => {
  const errors = await open(page, "/?vue=territoire&p=lumiere");
  const seg = page.getByRole("group", { name: "Mesure de la pollution lumineuse" });
  await expect(seg).toBeVisible();
  await expect(page.getByRole("button", { name: "Lumière la nuit", exact: true })).toHaveAttribute("aria-pressed", "true");
  const collecte = (await request.get("/data/lumiere.json")).ok();
  for (const bouton of ["Évolution", "Extinctions", "Lumière"]) {
    await seg.getByRole("button", { name: bouton, exact: true }).click();
    if (collecte) await expectDrawn(page, ["tc-fill-fr"]);
    else await expect(page.getByText(/Nouvelle couche/)).toBeVisible();
  }
  await expect(page).toHaveURL(/p=lumiere/);
  expect(errors).toEqual([]);
});

test("le lien partagé rouvre la bonne vue et le bon polluant", async ({ page }) => {
  await open(page, "/?vue=nappes&p=npfas&echelle=points");
  await expect(page.getByRole("tab", { name: "Nappes", exact: true })).toHaveAttribute("aria-selected", "true");
  await expectDrawn(page, ["riv-dots"]);
  // le fichier du polluant demandé est parti avec le HTML (préchargement), sans le champ d'air
  const lus = await page.evaluate(() =>
    (performance.getEntriesByType("resource") as PerformanceResourceTiming[]).map((e) => ({
      path: new URL(e.name).pathname,
      debut: e.startTime,
      fin: e.responseEnd,
    })),
  );
  const nappes = lus.find((e) => e.path === "/data/carte/nappes-npfas.json");
  expect(nappes).toBeTruthy();
  // le champ d'air part 2,5 s après la vue ouverte (sur une machine lente, ce délai peut tomber avant
  // la fin du test) : il ne doit jamais partir avant que le fichier de la vue soit arrivé
  const air = lus.find((e) => e.path === "/api/air");
  if (air) expect(air.debut).toBeGreaterThan(nappes!.fin);
  await expect(page).toHaveURL(/vue=nappes/);
});

test("changer de polluant du robinet charge son fichier", async ({ page }) => {
  await open(page, "/?vue=eau&p=pfas&echelle=points");
  await expectDrawn(page, ["eau-dots"]);
  const nitrates = page.waitForResponse((r) => r.url().endsWith("/data/carte/eau-no3.json") && r.ok());
  await page.getByRole("button", { name: "Nitrates", exact: true }).click();
  await nitrates;
  await expectDrawn(page, ["eau-dots"]);
  await expect(page).toHaveURL(/p=no3/);
});

test("recherche d'une commune : la fiche lieu s'ouvre", async ({ page }) => {
  const errors = await open(page, "/", { air: true });
  await page.getByPlaceholder("Votre adresse, votre commune…").fill("Lyon");
  // la fiche lieu lit le fichier complet des rivières (tous polluants)
  const rivieres = page.waitForResponse((r) => r.url().endsWith("/data/rivieres.json") && r.ok());
  await page.getByRole("option").first().click();
  await expect(page.getByRole("heading", { level: 2, name: /Lyon/ })).toBeVisible();
  await rivieres;
  // l'air de la fiche vient des points voisins du lieu (série factice à 33 µg/m³), pas de la grille lâche de la carte
  await expect(page.getByText("un point tous les 10 km")).toBeAttached();
  await expect(page.getByText(/33 µg\/m³/).first()).toBeAttached();
  // la station donne aussi sa moyenne, seule comparable au guide de l'OMS
  await expect(page.getByText("24 h : 18", { exact: true })).toBeAttached();
  await page.getByRole("button", { name: "Fermer la fiche" }).click();
  await expect(page.getByRole("heading", { level: 2, name: /Lyon/ })).toBeHidden();
  expect(errors).toEqual([]);
});

test("MapLibre ne fait pas partie du JavaScript initial", async ({ page }) => {
  // la bibliothèque de carte (≈ 1 Mo) arrive après l'affichage de la page, jamais dans le HTML
  const res = await page.request.get("/");
  const html = await res.text();
  const scripts = [...html.matchAll(/src="(\/_next\/static\/chunks\/[^"]+\.js)"/g)].map((m) => m[1]);
  expect(scripts.length).toBeGreaterThan(0);
  for (const s of scripts) {
    const js = await (await page.request.get(s)).text();
    expect(js, s).not.toContain("maplibregl-ctrl");
  }
});

test("industrie : la part envoyée en station d'épuration est dite à part du rejet direct", async ({ page }) => {
  const errors = await open(page, "/?vue=industrie&p=metaux");
  await expectDrawn(page, ["industrie"]);
  await expect(page.getByTestId("indus-station")).toContainText("station d'épuration");
  await page.goto("/?vue=industrie&p=co2");
  await expectDrawn(page, ["industrie"]);
  await expect(page.getByTestId("indus-station")).toHaveCount(0);
  expect(errors).toEqual([]);
});
