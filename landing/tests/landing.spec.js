import { test, expect } from "@playwright/test";

// La landing (src/components/Landing.astro): presentazione della Fattoria e
// della Masseria, tutto il percorso porta a prenotare (modulo → WhatsApp).
// Dati del ristorante in src/data/restaurant.js.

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
  expect(text).toContain("Lingua del cliente: inglese");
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

// Cambiato: prima stile e script stavano dentro ogni pagina perché Tophost non
// accettava sottocartelle; ora le accetta, quindi stile e caratteri stanno in
// /_astro/ (condivisi tra le lingue). Resta il vincolo: nessun'altra cartella.
test("file locali solo nella cartella principale o in /_astro/, foto da Cloudinary", async ({ page }) => {
  await page.goto("/");
  const local = await page.evaluate(() => [...document.querySelectorAll("link[rel=stylesheet][href^='/'], script[src^='/'], img[src^='/']")].map((e) => e.getAttribute("href") || e.getAttribute("src")));
  for (const u of local) expect(u.split("/").length === 2 || u.startsWith("/_astro/"), u).toBe(true);
  const photos = await page.locator("main img").evaluateAll((imgs) => imgs.map((i) => i.currentSrc || i.src));
  expect(photos.length).toBeGreaterThan(5);
  for (const src of photos) expect(src).toContain("res.cloudinary.com");
});

test("carattere Roboto dal sito stesso, nessuna richiesta a Google prima del consenso", async ({ page }) => {
  const google = [];
  page.on("request", (r) => { if (/google(apis)?\.com|gstatic\.com/.test(r.url())) google.push(r.url()); });
  await page.goto("/");
  await page.locator(".map").scrollIntoViewIfNeeded();
  await page.waitForLoadState("networkidle");
  expect(google).toEqual([]);
  expect(await page.evaluate(async () => { await document.fonts.ready; return document.fonts.check("700 16px Roboto"); })).toBe(true);
});

test("la mappa di Google si carica solo dopo il clic", async ({ page }) => {
  await page.goto("/");
  const map = page.locator(".map");
  await map.scrollIntoViewIfNeeded();
  await expect(map.locator("iframe")).toHaveCount(0);
  await expect(map.getByRole("link", { name: /Indicazioni stradali/ })).toHaveAttribute("href", /google\.com\/maps/);
  await page.route("https://www.google.com/maps/embed**", (route) => route.fulfill({ status: 200, body: "mappa" }));
  await map.getByRole("button", { name: "Mostra la mappa" }).click();
  await expect(map.locator("iframe")).toHaveAttribute("src", /google\.com\/maps\/embed/);
  await expect(map.locator("iframe")).toHaveAttribute("title", /Masseria della Piana/);
});

test.describe("senza JavaScript", () => {
  test.use({ javaScriptEnabled: false });
  test("tutti i blocchi sono visibili", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("heading", { name: "Dove siamo" }).scrollIntoViewIfNeeded();
    const hidden = await page.locator(".reveal").evaluateAll((els) => els.filter((e) => getComputedStyle(e).opacity !== "1").length);
    expect(hidden).toBe(0);
  });
});

test("in stampa tutti i blocchi sono visibili anche senza scorrere", async ({ page }) => {
  await page.goto("/");
  await page.emulateMedia({ media: "print" });
  const hidden = await page.locator(".reveal").evaluateAll((els) => els.filter((e) => getComputedStyle(e).opacity !== "1").length);
  expect(hidden).toBe(0);
  await expect(page.locator(".nav")).toBeHidden();
});

test("dati per Google: solo il pranzo come orario fisso, la cena è su prenotazione", async ({ page }) => {
  await page.goto("/");
  const ld = JSON.parse(await page.locator('script[type="application/ld+json"]').textContent());
  expect(ld.openingHoursSpecification).toHaveLength(1);
  expect(ld.openingHoursSpecification[0]).toMatchObject({ opens: "12:30", closes: "15:00" });
  await expect(page.locator(".hours dd").first()).toHaveText("12:30 - 15:00");
  expect(await page.locator("#b-time option[value]:not([value=''])").first().getAttribute("value")).toBe("12:30");
});

test("per oggi gli orari già passati non si possono scegliere", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-12-01T14:00:00"));
  await page.goto("/#prenota");
  await page.locator("#b-date").fill("2026-12-02");
  await page.locator("#b-time").selectOption("13:00");
  await page.locator("#b-date").fill("2026-12-01");
  await page.locator("#b-date").dispatchEvent("change");
  await expect(page.locator("#b-time")).toHaveValue("");
  await expect(page.locator("#b-time option[value='14:15']")).toBeDisabled();
  await expect(page.locator("#b-time option[value='14:30']")).toBeEnabled();
  await expect(page.locator("#b-time option[value='20:00']")).toBeEnabled();
});

test("scelta rapida del numero di persone", async ({ page }) => {
  await page.goto("/#prenota");
  const group = page.getByRole("group", { name: "Scelta rapida del numero di persone" });
  await group.getByRole("button", { name: "4" }).click();
  await expect(page.locator("#b-people")).toHaveValue("4");
  await expect(group.getByRole("button", { name: "4" })).toHaveAttribute("aria-pressed", "true");
  await page.locator("#b-people").fill("9");
  await expect(group.getByRole("button", { name: "4" })).toHaveAttribute("aria-pressed", "false");
});

test("il link WhatsApp veloce saluta nella lingua della pagina", async ({ page }) => {
  await page.goto("/en.html");
  const href = await page.locator("[data-wa-quick]").getAttribute("href");
  expect(new URL(href).searchParams.get("text")).toBe("Hello! I would like some information about booking a table.");
});

test("l'anno nel piè di pagina è quello corrente", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2031-03-01T10:00:00"));
  await page.goto("/");
  await expect(page.locator("#year")).toHaveText("2031");
});

test("ragione sociale e P.IVA nel piè di pagina e nei dati per Google", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("footer")).toContainText("Cooperativa Fattoria della Piana Società Agricola · P.IVA 01425780804");
  const ld = JSON.parse(await page.locator('script[type="application/ld+json"]').textContent());
  expect(ld.parentOrganization.vatID).toBe("01425780804");
});

// ---- In evidenza (src/scripts/news.js): le novità pubblicate dallo staff,
// lette dal Worker dell'assistente (qui simulato), filtrate per data.
const NEWS_API = "**/api/pubblico/menu/novita";
const romeDay = (offset) => new Date(Date.now() + offset * 86400000).toLocaleDateString("sv-SE", { timeZone: "Europe/Rome" });
const newsItem = (over) => ({ id: "n1", kind: "event", title: "Cenone di Capodanno", text: "Musica dal vivo e brindisi a mezzanotte.", eventDate: romeDay(10), price: "€ 70 a persona", showFrom: romeDay(-1), showUntil: romeDay(10), published: true, ...over });
const serveNews = (page, novita, status = 200) => page.route(NEWS_API, (route) => route.fulfill({
  status, contentType: "application/json", headers: { "access-control-allow-origin": "*" },
  body: JSON.stringify(status === 200 ? { ok: true, data: { oggi: romeDay(0), novita } } : { ok: false }),
}));

test("in evidenza: senza novità (o se il servizio non risponde) la sezione non c'è", async ({ page }) => {
  await serveNews(page, []);
  let answered = page.waitForResponse(/api\/pubblico\/menu\/novita/);
  await page.goto("/");
  await answered;
  await expect(page.locator("#novita")).toBeHidden();
  await page.unroute(NEWS_API);
  await serveNews(page, null, 503);
  answered = page.waitForResponse(/api\/pubblico\/menu\/novita/);
  await page.reload();
  await answered;
  await expect(page.locator("#novita")).toBeHidden();
});

test("in evidenza: serate e offerte in corso, prima la serata più vicina; quelle finite o future no", async ({ page }) => {
  await serveNews(page, [
    newsItem({ id: "o1", kind: "offer", title: "Menù degustazione per due", eventDate: null, price: "€ 50", showUntil: null }),
    newsItem({ id: "e2", title: "Pranzo di Natale", eventDate: romeDay(3), showUntil: romeDay(3) }),
    newsItem(),
    newsItem({ id: "x1", kind: "news", title: "Avviso già finito", showFrom: romeDay(-10), showUntil: romeDay(-1) }),
    newsItem({ id: "x2", kind: "offer", title: "Offerta di domani", showFrom: romeDay(1), showUntil: null }),
  ]);
  await page.goto("/");
  const section = page.locator("#novita");
  await expect(section.getByRole("heading", { name: "In evidenza", level: 2 })).toBeVisible();
  await expect(section.getByRole("article")).toHaveCount(3);
  await expect(section.getByRole("heading", { level: 3 })).toHaveText(["Pranzo di Natale", "Cenone di Capodanno", "Menù degustazione per due"]);
  const cenone = section.getByRole("article", { name: "Cenone di Capodanno" });
  await expect(cenone).toContainText("Serata");
  await expect(cenone).toContainText("€ 70 a persona");
  await expect(cenone).toContainText("Musica dal vivo");
  await expect(section.getByRole("article", { name: "Menù degustazione per due" })).toContainText("Offerta");
  await expect(section).not.toContainText("Avviso già finito");
  await expect(section).not.toContainText("Offerta di domani");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test("in evidenza: 'Prenota per questa data' compila il modulo con la data e la serata", async ({ page }) => {
  await serveNews(page, [newsItem()]);
  await page.goto("/");
  const cenone = page.getByRole("article", { name: "Cenone di Capodanno" });
  await cenone.getByRole("link", { name: "Prenota per questa data" }).click();
  await expect(page.getByRole("heading", { name: "Prenota un tavolo", level: 2 })).toBeInViewport();
  await expect(page.locator("#b-date")).toHaveValue(romeDay(10));
  await expect(page.locator("#b-notes")).toHaveValue("Per: Cenone di Capodanno");
  // Una seconda volta non ripete la nota.
  await cenone.getByRole("link", { name: "Prenota per questa data" }).click();
  await expect(page.locator("#b-notes")).toHaveValue("Per: Cenone di Capodanno");
});

test("in evidenza: nelle altre lingue titoli tradotti e testo dello staff segnato in italiano", async ({ page }) => {
  await serveNews(page, [newsItem(), newsItem({ id: "a1", kind: "news", title: "Chiusi il 24 a pranzo", eventDate: null, price: "", showUntil: null })]);
  await page.goto("/en.html");
  const section = page.locator("#novita");
  await expect(section.getByRole("heading", { name: "What's on", level: 2 })).toBeVisible();
  await expect(section).toContainText("Details in Italian.");
  await expect(section.getByRole("heading", { name: "Cenone di Capodanno" })).toHaveAttribute("lang", "it");
  await expect(section.getByRole("article", { name: "Cenone di Capodanno" }).getByRole("link", { name: "Book for this date" })).toBeVisible();
  // Un avviso non ha il pulsante per prenotare.
  await expect(section.getByRole("article", { name: "Chiusi il 24 a pranzo" }).getByRole("link")).toHaveCount(0);
});

test("SEO e ricerca AI: llms.txt, robots.txt, JSON-LD arricchito, tour e FAQPage", async ({ page, request }) => {
  const robots = await (await request.get("/robots.txt")).text();
  for (const bot of ["OAI-SearchBot", "GPTBot", "PerplexityBot", "ClaudeBot", "Google-Extended"]) {
    expect(robots).toContain(`User-agent: ${bot}`);
  }
  const llms = await (await request.get("/llms.txt")).text();
  expect(llms).toContain("Masseria della Piana");
  expect(llms).toContain("Calabria");
  expect(llms).toContain("+39 348 100 0710");
  const llmsFull = await (await request.get("/llms-full.txt")).text();
  expect(llmsFull).toContain("Tour");
  expect(llmsFull).toContain("English");

  await page.goto("/");
  const ld = JSON.parse(await page.locator('script[type="application/ld+json"]').textContent());
  expect(ld.priceRange).toBe("€€");
  expect(ld.areaServed).toContain("Calabria");
  expect(ld.makesOffer).toHaveLength(2);
  expect(ld.image.length).toBeGreaterThanOrEqual(5);
  expect(ld.amenityFeature.length).toBeGreaterThanOrEqual(4);

  await expect(page.locator(".visit-cta")).toHaveAttribute("href", "tel:+393481000710");
  const faq = page.locator('#faq[itemtype="https://schema.org/FAQPage"]');
  await expect(faq).toBeVisible();
  await expect(faq.locator('[itemtype="https://schema.org/Question"]')).toHaveCount(5);
  await faq.locator("summary").nth(2).click();
  await expect(faq.locator(".faq-item").nth(2)).toHaveAttribute("open", "");
});
