import { test, expect } from "@playwright/test";

// La landing (src/components/Landing.astro): presentazione della Fattoria e
// della Masseria, tutto il percorso porta a prenotare (modulo → WhatsApp).

const LANGS = { "/": "it", "/en.html": "en", "/es.html": "es", "/de.html": "de", "/fr.html": "fr" };

test("cinque lingue, ognuna una pagina statica con canonical e hreflang", async ({ page }) => {
  for (const [path, lang] of Object.entries(LANGS)) {
    await page.goto(path);
    await expect(page.locator("html")).toHaveAttribute("lang", lang);
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", `https://www.masseria-della-piana.it${path}`);
    await expect(page.locator('link[rel="alternate"][hreflang]')).toHaveCount(6);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    const ld = JSON.parse(await page.locator('script[type="application/ld+json"]').textContent());
    expect(ld["@type"]).toBe("Restaurant");
    expect(ld.telephone).toBe("+39 348 100 0710");
  }
});

test("niente lineette lunghe nei testi visibili", async ({ page }) => {
  for (const path of Object.keys(LANGS)) {
    await page.goto(path);
    expect(await page.locator("body").innerText(), path).not.toMatch(/[—–]/);
  }
});

test("il cambio lingua porta alla pagina tradotta", async ({ page }) => {
  await page.goto("/");
  await page.locator(".lang summary").click();
  await page.getByRole("link", { name: "English" }).click();
  await expect(page).toHaveURL(/\/en(\.html)?$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("The cooking of Fattoria della Piana");
});

test("'Prenota un tavolo' porta al modulo", async ({ page, isMobile }) => {
  await page.goto("/");
  const cta = isMobile ? page.locator("[data-book-bar]").getByRole("link", { name: "Prenota un tavolo" }) : page.locator(".hero").getByRole("link", { name: "Prenota un tavolo" });
  await cta.click();
  await expect(page.getByRole("heading", { name: "Prenota un tavolo", level: 2 })).toBeInViewport();
});

test("il modulo segnala i campi mancanti e non apre WhatsApp", async ({ page }) => {
  await page.goto("/#prenota");
  await page.getByRole("button", { name: /Invia richiesta su WhatsApp/ }).click();
  await expect(page.locator("#b-name-error")).not.toBeEmpty();
  await expect(page.locator("#b-name")).toHaveAttribute("aria-invalid", "true");
  await expect(page.locator("#b-name")).toBeFocused();
  await expect(page).toHaveURL(/#prenota$/);
});

test("il modulo compilato apre WhatsApp con la richiesta in italiano", async ({ page }) => {
  await page.goto("/en.html#prenota");
  let target = null;
  await page.route("https://wa.me/**", (route) => { target = route.request().url(); route.fulfill({ status: 200, body: "ok" }); });
  await page.getByLabel("Full name").fill("Mario Rossi");
  await page.getByLabel("Phone number").fill("+39 333 123 4567");
  const d = new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10);
  await page.locator("#b-date").fill(d);
  await page.locator("#b-time").selectOption("13:00");
  await page.locator("#b-people").fill("4");
  await page.getByRole("button", { name: /WhatsApp/ }).last().click();
  await expect.poll(() => target).not.toBeNull();
  const text = new URL(target).searchParams.get("text");
  expect(target).toContain("wa.me/393481000710");
  expect(text).toContain("Richiesta di prenotazione");
  expect(text).toContain("Nome: Mario Rossi");
  expect(text).toContain("Ora: 13:00");
  expect(text).toContain(`Data: ${d.split("-").reverse().join("/")}`);
});

test("su telefono la barra 'Prenota' sparisce quando il modulo è sullo schermo", async ({ page, isMobile }) => {
  test.skip(!isMobile, "solo telefono");
  await page.goto("/");
  const bar = page.locator("[data-book-bar]");
  await expect(bar).toBeInViewport();
  await page.locator("#booking-form").scrollIntoViewIfNeeded();
  await expect(bar).toHaveClass(/hidden/);
});

test("nessuno scorrimento orizzontale e nessun errore in console", async ({ page }) => {
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect(errors).toEqual([]);
});

test("robots.txt e sitemap con le cinque lingue", async ({ request }) => {
  expect(await (await request.get("/robots.txt")).text()).toContain("Sitemap: https://www.masseria-della-piana.it/sitemap.xml");
  const xml = await (await request.get("/sitemap.xml")).text();
  for (const p of Object.keys(LANGS)) expect(xml).toContain(`<loc>https://www.masseria-della-piana.it${p}</loc>`);
});

test("pochi file, tutti nella cartella principale, foto da Cloudinary", async ({ page }) => {
  await page.goto("/");
  const local = await page.evaluate(() => [...document.querySelectorAll("link[rel=stylesheet][href^='/'], script[src^='/'], img[src^='/']")].map((e) => e.getAttribute("href") || e.getAttribute("src")).filter((u) => u.split("/").length > 2));
  expect(local).toEqual([]);
  const photos = await page.locator("main img").evaluateAll((imgs) => imgs.map((i) => i.currentSrc || i.src));
  expect(photos.length).toBeGreaterThan(5);
  for (const src of photos) expect(src).toContain("res.cloudinary.com");
});
