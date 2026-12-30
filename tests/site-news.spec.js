import { test, expect } from "./helpers/test.js";
import { TEST_ADMIN } from "./test-env";
import { staffLogin } from "./helpers/staffLogin";
import { PHONE, navTo, sheet } from "./helpers/phone";
import { findNewsByTitle, deleteNewsByTitlePrefix } from "./helpers/siteNews";
import { normalizeNews, newsStatus, newsOnSite, newsForStaff, addDays } from "../src/core/siteNews.js";

// Novità sul sito (Impostazioni del menù > Novità sul sito): serate, offerte
// e avvisi che la landing mostra in "In evidenza" (landing/tests copre la
// pagina pubblica, Automation-BOT l'assistente e /api/pubblico/menu/novita).
// Regole condivise in src/core/siteNews.js. La cassa è in till-sala.spec.js.

test.describe("Regole delle novità (logica)", () => {
  const today = "2026-12-13";

  test("una serata ha la sua data e resta sul sito fino a quel giorno; titolo obbligatorio; fine dopo inizio", () => {
    expect(normalizeNews({ kind: "event", title: "Cenone", eventDate: "2026-12-31" }).values.showUntil).toBe("2026-12-31");
    expect(normalizeNews({ kind: "event", title: "Cenone" }).errors).toContain("Scegli la data della serata.");
    expect(normalizeNews({ kind: "offer", title: "  " }).errors).toContain("Scrivi un titolo.");
    expect(normalizeNews({ kind: "offer", title: "X", showFrom: "2026-12-10", showUntil: "2026-12-01" }).errors).toContain("La fine viene prima dell'inizio.");
    expect(normalizeNews({ kind: "offer", title: "X", eventDate: "2026-12-31" }).values.eventDate).toBeNull();
    expect(normalizeNews({ kind: "boh", title: "X" }).values.kind).toBe("news");
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
  });

  test("stato rispetto a oggi e ordine sul sito: prima le serate più vicine, al massimo quattro", () => {
    expect(newsStatus({ published: false }, today)).toBe("draft");
    expect(newsStatus({ published: true, showFrom: "2026-12-20" }, today)).toBe("scheduled");
    expect(newsStatus({ published: true, showUntil: "2026-12-12" }, today)).toBe("expired");
    expect(newsStatus({ published: true, showFrom: today, showUntil: today }, today)).toBe("live");
    const items = [
      { id: "o", kind: "offer", title: "Offerta", published: true, showFrom: "2026-12-01" },
      { id: "c", kind: "event", title: "Capodanno", eventDate: "2026-12-31", published: true },
      { id: "n", kind: "event", title: "Natale", eventDate: "2026-12-25", published: true },
      { id: "x", kind: "news", title: "Bozza", published: false },
      { id: "a", kind: "news", title: "Avviso", published: true, showFrom: "2026-12-10" },
      { id: "b", kind: "news", title: "Avviso vecchio", published: true, showFrom: "2026-11-01" },
    ];
    expect(newsOnSite(items, today).map((n) => n.id)).toEqual(["n", "c", "a", "o"]);
    expect(newsForStaff(items, today).at(-1).id).toBe("x");
  });
});

test.describe("Dal telefono", () => {
  test.use(PHONE);
  // Titoli unici per test; ognuno pulisce solo i suoi (le spec girano in parallelo).
  const PREFIX = "Prova novità ";
  const uniqueTitle = (testInfo, label) => `${PREFIX}${label} ${testInfo.workerIndex}-${testInfo.repeatEachIndex}-${Date.now()}`;

  // Le novità di questo test (i test di un worker girano uno alla volta).
  const created = [];
  test.afterEach(async () => {
    while (created.length) await deleteNewsByTitlePrefix(created.pop());
  });

  async function openPanel(page) {
    await page.goto("/?area=staff");
    await staffLogin(page, TEST_ADMIN);
    await navTo(page, "Menù");
    await page.getByRole("button", { name: "Impostazioni", exact: true }).click();
    await sheet(page, "Impostazioni del menù").getByRole("button", { name: /^Novità sul sito/ }).click();
    const panel = sheet(page, "Novità sul sito");
    await expect(panel.getByRole("button", { name: "Nuova novità" })).toBeVisible({ timeout: 10_000 });
    return panel;
  }

  test("serata nuova: data obbligatoria, salvata e «Sul sito ora»; poi tolta dal sito ed eliminata", async ({ page }, testInfo) => {
    const title = uniqueTitle(testInfo, "Capodanno");
    created.push(title);
    const panel = await openPanel(page);
    await panel.getByRole("button", { name: "Nuova novità" }).click();
    const form = sheet(page, "Nuova novità");
    await expect(form.getByRole("group", { name: "Tipo" }).getByRole("button", { name: "Serata" })).toHaveAttribute("aria-pressed", "true");
    await form.getByLabel("Titolo").fill(title);
    await form.getByLabel("Testo").fill("Cinque portate e brindisi a mezzanotte.");
    await form.getByLabel("Prezzo").fill("€ 70 a persona");
    const save = form.getByRole("button", { name: "Salva" });
    expect((await save.boundingBox()).height).toBeGreaterThanOrEqual(48);

    // Senza la data della serata non si salva.
    await save.click();
    await expect(form.getByRole("alert")).toHaveText("Scegli la data della serata.");
    expect(await findNewsByTitle(title)).toBeNull();

    const eventDay = addDays(new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Rome" }), 18);
    await form.getByLabel("Data della serata").fill(eventDay);
    await save.click();
    const list = sheet(page, "Novità sul sito");
    await expect(list.getByRole("status")).toContainText("Salvata");
    const row = list.getByRole("button", { name: `${title}, Sul sito ora` });
    await expect(row).toBeVisible();
    await expect(row).toContainText(`Serata del ${eventDay.split("-").reverse().join("/")}`);
    await expect.poll(() => findNewsByTitle(title)).toMatchObject({ kind: "event", eventDate: eventDay, showUntil: eventDay, price: "€ 70 a persona", published: true });
    const overflow = await page.evaluate(() => globalThis.document.documentElement.scrollWidth - globalThis.document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);

    // Tolta dal sito: resta nell'elenco come "Non pubblicata", con la data di creazione di prima.
    const createdMs = (await findNewsByTitle(title)).createdAt.toMillis();
    await row.click();
    const edit = sheet(page, "Modifica novità");
    await expect(edit.getByLabel("Titolo")).toHaveValue(title);
    await edit.getByRole("switch", { name: "Pubblicata sul sito" }).click();
    await edit.getByRole("button", { name: "Salva" }).click();
    await expect(list.getByRole("button", { name: `${title}, Non pubblicata` })).toBeVisible();
    await expect.poll(async () => (await findNewsByTitle(title))?.published).toBe(false);
    expect((await findNewsByTitle(title)).createdAt.toMillis()).toBe(createdMs);

    // Eliminata, dopo la conferma (annullando resta).
    await list.getByRole("button", { name: `${title}, Non pubblicata` }).click();
    await sheet(page, "Modifica novità").getByRole("button", { name: "Elimina" }).click();
    await page.getByRole("alertdialog", { name: `Eliminare «${title}»?` }).getByRole("button", { name: "Annulla" }).click();
    expect(await findNewsByTitle(title)).not.toBeNull();
    await sheet(page, "Modifica novità").getByRole("button", { name: "Elimina" }).click();
    await page.getByRole("alertdialog", { name: `Eliminare «${title}»?` }).getByRole("button", { name: "Elimina" }).click();
    await expect(list.getByRole("status")).toHaveText("Novità eliminata.");
    await expect(list.getByRole("button", { name: new RegExp(title) })).toHaveCount(0);
    await expect.poll(() => findNewsByTitle(title)).toBeNull();
  });

  test("offerta programmata: «Programmata» finché non arriva il giorno di inizio", async ({ page }, testInfo) => {
    const title = uniqueTitle(testInfo, "Degustazione");
    created.push(title);
    const panel = await openPanel(page);
    await panel.getByRole("button", { name: "Nuova novità" }).click();
    const form = sheet(page, "Nuova novità");
    await form.getByRole("group", { name: "Tipo" }).getByRole("button", { name: "Offerta" }).click();
    await expect(form.getByLabel("Data della serata")).toHaveCount(0);
    await form.getByLabel("Titolo").fill(title);
    const start = addDays(new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Rome" }), 5);
    await form.getByLabel("Visibile dal").fill(start);
    await form.getByRole("button", { name: "Salva" }).click();
    await expect(sheet(page, "Novità sul sito").getByRole("button", { name: `${title}, Programmata` })).toBeVisible();
    await expect.poll(() => findNewsByTitle(title)).toMatchObject({ kind: "offer", showFrom: start, showUntil: null, eventDate: null });
  });
});
