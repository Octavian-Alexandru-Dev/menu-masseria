import { readFileSync, readdirSync } from "node:fs";
import { doc, setDoc, serverTimestamp } from "firebase/firestore";
import { test, expect } from "./helpers/test.js";
import { TEST_ADMIN, TEST_WAITER } from "./test-env";
import { dbAs } from "./helpers/emulatorApp.js";
import { staffLogin } from "./helpers/staffLogin";
import { PHONE, navTo, sheet } from "./helpers/phone";
import { listRemotely, removeRemotely, writeRemotely } from "./helpers/appHealth";
import { installDesktopBridgeMock } from "./helpers/desktopBridge";
import { LISTED, cellOf, controlName, createTally, expiredUsage, usageReport, weekStart } from "../src/core/usage.js";
import { labelsIn } from "../scripts/usage/labels.js";

// «Uso»: quali pulsanti si toccano e quali mai, sommati e senza persone
// (docs/segnalazioni.md).
const clear = async () => {
  for (const d of await listRemotely("usage")) await removeRemotely(`usage/${d.id}`);
  await removeRemotely("config/usage");
};
const saved = async (device) => (await listRemotely("usage")).find((d) => d.id.endsWith(device))?.fields.screens.mapValue.fields || {};

test.describe("Regole", () => {
  const src = new URL("../src/", import.meta.url);
  const words = labelsIn(readdirSync(src, { recursive: true }).filter((f) => f.endsWith(".jsx")).map((f) => readFileSync(new URL(f, src), "utf8")));
  const known = { labels: new Set(words.labels), heads: words.heads };

  test("si scrivono solo nomi che stanno nel codice: mai un cliente, un piatto o un tavolo", () => {
    expect(controlName("Nuovo tavolo", known)).toBe("Nuovo tavolo");
    expect(controlName("Profilo 3", known)).toBe("Profilo");
    expect(controlName("Aumenta quantità di Tagliatelle al ragù", known)).toBe("Aumenta quantità di");
    for (const text of ["Mario Bianchi 20:30 · 4 persone", "Tagliatelle al ragù € 9,00", "333 1234567", ""]) expect(controlName(text, known), text).toBe(LISTED);
  });

  test("il conto: più toccati, mai toccati dopo averli visti abbastanza, tocchi a vuoto, mappa", () => {
    const tally = createTally();
    for (let i = 0; i < 30; i += 1) { tally.seen("waiter", "Guida"); tally.seen("waiter", "Nuovo tavolo"); }
    for (let i = 0; i < 5; i += 1) tally.seen("waiter", "Annulla");
    for (let i = 0; i < 9; i += 1) tally.touch("waiter", "Nuovo tavolo", "c5r9");
    tally.touch("waiter", null, "c0r0");
    const docs = [{ week: "2026-12-28", device: "phone", screens: tally.take() }];
    expect(tally.take()).toBeNull();
    const r = usageReport(docs, { device: "phone", screen: "waiter" });
    expect(r.never).toEqual([{ name: "Guida", seen: 30 }]); // «Annulla» si è visto troppo poco per dirlo
    expect(r.most[0]).toMatchObject({ name: "Nuovo tavolo", count: 9 });
    expect(r.emptyShare).toBeCloseTo(0.1);
    expect(r.grid[9][5]).toBe(1);
    expect(usageReport(docs, { device: "till" }).total).toBe(0);
    expect(cellOf({ x: 392, y: 850, width: 393, height: 851 })).toBe("c5r9");
    expect(weekStart(new Date("2026-12-31T23:30:00"))).toBe("2026-12-28");
    expect(expiredUsage([{ week: "2026-01-05" }, { week: "2026-12-28" }], new Date("2026-12-31T12:00:00"))).toEqual([{ week: "2026-01-05" }]);
  });
});

test.describe("Dal telefono", () => {
  test.use(PHONE);
  test.beforeEach(clear);

  const openUsage = async (page) => {
    await page.goto("/?area=staff");
    await staffLogin(page, TEST_ADMIN);
    await page.getByRole("button", { name: /^Profilo/ }).click();
    await page.getByRole("button", { name: /^Come va l'app/ }).click();
    const health = sheet(page, "Come va l'app");
    await health.getByRole("button", { name: "Uso", exact: true }).click();
    return health;
  };
  // Il telefono manda le somme quando l'app va in secondo piano.
  const putAway = (page) => page.evaluate(() => {
    Object.defineProperty(globalThis.document, "hidden", { configurable: true, get: () => true });
    globalThis.document.dispatchEvent(new Event("visibilitychange"));
  });

  test("spento non conta niente; acceso conta i pulsanti, senza dire chi", async ({ page, browser, baseURL }) => {
    test.slow(); // due persone, due accessi
    const health = await openUsage(page);
    const toggle = health.getByRole("switch", { name: "Conta i tocchi" });
    await expect(toggle).not.toBeChecked();
    await expect(health.getByText("Ancora nessun tocco contato qui.", { exact: false })).toBeVisible();
    expect(await page.evaluate(() => globalThis.document.documentElement.scrollWidth <= globalThis.innerWidth)).toBe(true);
    expect((await toggle.boundingBox()).height).toBeGreaterThanOrEqual(48);
    expect(await listRemotely("usage")).toEqual([]);
    await toggle.click();
    await expect(toggle).toBeChecked();

    const context = await browser.newContext({ ...PHONE, baseURL });
    const waiter = await context.newPage();
    const ready = waiter.waitForResponse(/usageTracking/);
    await waiter.goto("/?area=staff");
    await staffLogin(waiter, TEST_WAITER);
    await ready;
    await expect.poll(async () => {
      await navTo(waiter, "Storico");
      await navTo(waiter, "Tavoli");
      await putAway(waiter);
      return Object.keys((await saved("phone")).waiter?.mapValue.fields.touches?.mapValue.fields || {});
    }, { timeout: 20_000 }).toContain("Storico");
    const [stored] = await listRemotely("usage");
    expect(Object.keys(stored.fields).sort()).toEqual(["device", "screens", "updatedAt", "week"]);
    expect(JSON.stringify(stored)).not.toContain(TEST_WAITER.email); // né altri campi: vedi sopra
    await context.close();
    await expect(health.getByRole("list", { name: "Pulsanti più toccati" })).toContainText("Storico");
    await expect(health.getByRole("img", { name: /^Mappa dello schermo/ })).toBeVisible();
  });

  test("i pulsanti visti e mai toccati sono in cima, per schermata", async ({ page }) => {
    const week = weekStart(new Date());
    await writeRemotely(`usage/${week}_phone`, { week, device: "phone", updatedAt: new Date(), screens: { waiter: { touches: { "Nuovo tavolo": 40 }, seen: { "Nuovo tavolo": 50, Guida: 50 }, cells: { c5r9: 40 }, empty: 10 } } });
    const health = await openUsage(page);
    await expect(health.getByRole("list", { name: "Pulsanti mai toccati" })).toContainText("Guidavisto 50 volte");
    await expect(health.getByText("20%")).toBeVisible();
    await health.getByRole("button", { name: "Storico", exact: true }).click();
    await expect(health.getByText("Ancora nessun tocco contato qui.", { exact: false })).toBeVisible();
  });

  test("regole: spento non si scrive, e un cameriere non legge né accende", async () => {
    const db = await dbAs(TEST_WAITER);
    const week = weekStart(new Date());
    const write = () => setDoc(doc(db, "usage", `${week}_phone`), { week, device: "phone", screens: {}, updatedAt: serverTimestamp() });
    await expect(write()).rejects.toThrow(/permission|PERMISSION/);
    await expect(setDoc(doc(db, "config", "usage"), { enabled: true })).rejects.toThrow(/permission|PERMISSION/);
    await writeRemotely("config/usage", { enabled: true });
    await write();
    await expect(setDoc(doc(db, "usage", `${week}_phone`), { week, device: "phone", screens: {}, updatedAt: serverTimestamp(), uid: "x" })).rejects.toThrow(/permission|PERMISSION/);
  });
});

test("cassa: la stessa pagina, e i suoi tocchi si contano a parte", async ({ page }) => {
  await clear();
  await writeRemotely("config/usage", { enabled: true });
  await installDesktopBridgeMock(page);
  const ready = page.waitForResponse(/usageTracking/);
  await page.goto("/?area=staff");
  await staffLogin(page, TEST_ADMIN);
  await ready;
  await page.getByRole("button", { name: "Segnala", exact: true }).click();
  await page.getByRole("button", { name: /^Come va l'app/ }).click();
  const health = page.getByRole("dialog", { name: "Come va l'app" });
  await health.getByRole("button", { name: "Uso", exact: true }).click();
  await health.getByRole("button", { name: "Cassa", exact: true }).click();
  await page.evaluate(() => {
    Object.defineProperty(globalThis.document, "hidden", { configurable: true, get: () => true });
    globalThis.document.dispatchEvent(new Event("visibilitychange"));
  });
  await expect(health.getByRole("list", { name: "Pulsanti più toccati" })).toContainText("Uso");
  await clear();
});
