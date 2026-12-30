import { test, expect } from "./helpers/test.js";
import { PROJECT_ID } from "./helpers/emulatorPorts.js";
import { initializeApp } from "firebase/app";
import { deleteDoc, collection, connectFirestoreEmulator, doc, getDoc, getDocs, getFirestore, setDoc } from "firebase/firestore";
import { TEST_ADMIN, TEST_WAITER } from "./test-env";
import { deleteTestOrderByTableNumber } from "./firestore-cleanup";
import { installDesktopBridgeMock } from "./helpers/desktopBridge";
import { waiterDb } from "./helpers/emulatorApp";
import { FIRESTORE_PORT } from "./helpers/emulatorPorts";
import { deletePrintJobsByTableLabel } from "./helpers/printJobs";
import { getMenu, setMenuFieldsRemotely } from "./helpers/menuDoc";
import { resetMenus, savedMenu, savedPlan, saveMenu, setPlan } from "./helpers/menus";
import { PHONE, navTo, sheet } from "./helpers/phone";
import { openPhoneTable } from "./helpers/phoneTable";
import { openOrders } from "./helpers/roomPlan";
import { staffLogin } from "./helpers/staffLogin";
import {
  asMenu, buildMenu, daysText, firstQuantity, forgetMenu, menuIdFor, menuIdFromPath, menuLink, menuStatus, menusWithDish, orderMenuId, parseFixedPrice, sameDays, setMenuDays, showMenu, shownMenu,
} from "../src/core/menus.js";
import { chargedCovers, copertoTotalCents } from "../src/core/orderTotals.js";
import { buildOrderLine } from "../src/core/orderLine.js";
import { withDishes } from "../src/orderDrafts.js";
import { serviceNow } from "../src/core/service.js";
import { buildPrintPayload } from "../src/menuPrint.js";


const DISHES = [{ id: "cat-antipasti", name: "Antipasti", visible: true, items: [
  { id: "item-bruschetta", name: "Bruschetta", price: "0,00", visible: true, staffOnly: false },
  { id: "dom-agnello", name: "Agnello della domenica", price: "4,00", visible: true, staffOnly: false },
] }];
const SUNDAY = { name: "Domenica", fixedPrice: "30,00", included: "antipasto, primo, secondo", categories: DISHES };
const tables = [];
test.beforeEach(resetMenus);
test.afterEach(async () => {
  await resetMenus();
  await Promise.all(tables.splice(0).flatMap((n) => [deleteTestOrderByTableNumber(n), deletePrintJobsByTableLabel(`Tavolo ${n}`)]));
});

/* ---------------------------------- regole ---------------------------------- */

const SAT = { day: "2026-11-28", service: "dinner" };
const SUN = { day: "2026-11-29", service: "lunch" };

test("quale menù si vede: quello scelto a mano, poi quello del giorno, poi il principale", () => {
  const onSunday = setMenuDays("domenica", { days: [0], services: ["lunch"] })({});
  expect(shownMenu({}, SUN)).toMatchObject({ id: "main", why: "usual" });
  expect(shownMenu(onSunday, SUN)).toMatchObject({ id: "domenica", why: "days" });
  expect(shownMenu(onSunday, { ...SUN, service: "dinner" }).id).toBe("main");
  const byHand = showMenu("operai", SAT.day)(onSunday);
  expect(shownMenu(byHand, SAT)).toMatchObject({ id: "operai", why: "hand" });
  expect(shownMenu(byHand, SUN).id).toBe("domenica"); // «fino a stasera» è finito
  expect(shownMenu(showMenu("operai")(onSunday), SUN).id).toBe("operai");
  expect(shownMenu(showMenu("main", SUN.day)(onSunday), SUN).id).toBe("main"); // il principale anche di domenica
  expect(forgetMenu("operai")(byHand).menuPlan).toEqual({ now: null, days: onSunday.menuPlan.days });
  expect(sameDays(onSunday, "operai", { days: [0, 1], services: ["lunch"] })).toBe("domenica");
  expect(sameDays(onSunday, "operai", { days: [0], services: ["dinner"] })).toBeNull();
  expect(daysText({ days: [0, 6], services: ["lunch", "dinner"] })).toBe("ogni sabato e domenica");
  expect(menuStatus(onSunday, "domenica", SUN)).toEqual({ live: true, text: "I clienti vedono questo: ogni domenica a pranzo" });
});

test("una copia tiene gli stessi piatti; a prezzo fisso le portate sono comprese, le bevande no", () => {
  const from = { restaurantName: "Locale", categories: [
    { id: "p", name: "Primi", items: [{ id: "a", name: "Orecchiette", price: "10,00" }, { id: "s", name: "Astice", price: "SU RICHIESTA" }] },
    { id: "b", name: "Bevande", items: [{ id: "v", name: "Vino della casa", price: "12,00" }] },
  ], translations: { en: { tagline: "Hi", categories: { p: { name: "First courses" } } } } };
  const prices = (m) => m.categories.flatMap((c) => c.items.map((i) => i.price));
  const copy = buildMenu({ name: " Operai ", from });
  expect(copy).toMatchObject({ name: "Operai", fixedPrice: "", translations: from.translations });
  expect(prices(copy)).toEqual(["10,00", "SU RICHIESTA", "12,00"]);
  expect(copy).not.toHaveProperty("restaurantName");
  const fixed = { ...buildMenu({ name: "Domenica", from, fixedPrice: "25,00" }), id: "domenica" };
  expect(prices(fixed)).toEqual(["0,00", "SU RICHIESTA", "12,00"]);
  expect(prices(from)).toEqual(["10,00", "SU RICHIESTA", "12,00"]);
  expect(menusWithDish("a", from, [fixed], "domenica")).toEqual([{ id: "main", name: "Menù principale" }]);

  // Per la comanda c'è anche il prezzo fisso: al primo tocco uno per ogni adulto, poi uno alla volta.
  const [first] = asMenu(from, fixed, { order: true }).categories;
  expect(first.items[0]).toMatchObject({ name: "Domenica", price: "25,00", kitchenTicket: false });
  expect(asMenu(from, fixed).categories).toHaveLength(2);
  expect(asMenu(from, fixed).translations.en).toMatchObject({ tagline: "Hi", categories: { p: { name: "First courses" } } });
  const order = { covers: { adults: 4 }, items: [] };
  expect(firstQuantity(first.items[0], order)).toBe(4);
  expect(firstQuantity(first.items[0], order, [{ menuItemId: first.items[0].id }])).toBe(1);
  expect(firstQuantity({ id: "a" }, order)).toBe(1);

  const printed = buildPrintPayload(asMenu(from, fixed), {});
  expect(printed.variant).toMatchObject({ name: "Domenica", fixedPrice: "25,00" });
  expect(printed.categories[0].items[0].included).toBe(true);
});

test("coperto compreso: ogni prezzo fisso ne toglie uno, prima agli adulti; gli altri lo pagano", () => {
  const main = { coperto: { adults: "2,00", children: "1,00" }, categories: [] };
  const fixedLine = (menu, quantity) => {
    const [category] = asMenu(main, { ...menu, id: "domenica" }, { order: true }).categories;
    const [draft] = withDishes([], [{ item: category.items[0], category, quantity }], { newId: () => "l1" });
    return buildOrderLine(draft, null);
  };
  const order = (items, covers = { adults: 4, children: 2 }) => ({ covers, coperto: main.coperto, items });
  const sunday = { ...SUNDAY, coversIncluded: true };
  expect(copertoTotalCents(order([]))).toBe(1000);
  expect(copertoTotalCents(order([fixedLine(SUNDAY, 4)]))).toBe(1000); // non compreso: come sempre
  expect(copertoTotalCents(order([fixedLine(sunday, 3)]))).toBe(400);
  expect(chargedCovers(order([fixedLine(sunday, 5)]))).toEqual({ adults: 0, children: 1 });
  expect(chargedCovers(order([fixedLine(sunday, 9)]))).toEqual({ adults: 0, children: 0 });
  expect(chargedCovers({})).toEqual({ adults: 0, children: 0 });
  expect(buildMenu({ name: "A piatti", coversIncluded: true }).coversIncluded).toBe(false); // senza prezzo fisso non vuol dire niente
  expect(asMenu(main, { ...sunday, id: "x", fixedPrice: "" }).variant.coversIncluded).toBe(false);
});

test("indirizzi e prezzi scritti a mano", () => {
  expect(menuIdFor("Menù della Domenica!")).toBe("menu-della-domenica");
  expect(menuIdFor("Operai", ["operai", "operai-2"])).toBe("operai-3");
  expect(menuIdFor("***")).toBe("menu");
  expect(menuIdFor("Main")).toBe("main-2");
  expect(menuIdFromPath("/m/operai/")).toBe("operai");
  for (const path of ["/", "/m/", "/m/main", "/m/a/b", "/m/-x"]) expect(menuIdFromPath(path)).toBeNull();
  expect(menuLink("https://menu.example.it/", "operai")).toBe("https://menu.example.it/m/operai");
  expect(menuLink("https://menu.example.it/", "main")).toBe("https://menu.example.it/");
  expect(["25", "25.5", "€ 12,50", "", "gratis", "-3", "0"].map(parseFixedPrice)).toEqual(["25,00", "25,50", "12,50", "", null, null, null]);
});

test("il menù di una comanda: quello scelto per il tavolo, o quello del turno in cui è stato aperto", () => {
  const main = setMenuDays("operai", { days: [6], services: ["lunch"] })({});
  const opened = (h) => ({ openedAt: { toDate: () => new Date(2026, 10, 28, h, 30) } });
  expect(orderMenuId(opened(13), main, SAT)).toBe("operai"); // sono già le sei di sera, ma sono a pranzo da mezzogiorno
  expect(orderMenuId(opened(20), main, SAT)).toBe("main");
  expect(orderMenuId({ ...opened(20), menuId: "operai" }, main, SAT)).toBe("operai");
  expect(orderMenuId({ openedAt: null }, main, { ...SAT, service: "lunch" })).toBe("operai");
});

test("regole: un cliente apre un menù dal suo indirizzo ma non ne vede l'elenco; un cameriere legge, non cambia", async () => {
  await saveMenu("domenica", SUNDAY);
  const guest = getFirestore(initializeApp({ apiKey: "demo-key", projectId: PROJECT_ID }, `menus-guest-${Date.now()}`));
  connectFirestoreEmulator(guest, "localhost", FIRESTORE_PORT);
  expect((await getDoc(doc(guest, "menus", "domenica"))).data().name).toBe("Domenica");
  await expect(getDocs(collection(guest, "menus"))).rejects.toMatchObject({ code: "permission-denied" });
  const waiter = await waiterDb();
  expect((await getDocs(collection(waiter, "menus"))).size).toBe(1);
  await expect(setDoc(doc(waiter, "menus", "x"), SUNDAY)).rejects.toMatchObject({ code: "permission-denied" });
  await expect(deleteDoc(doc(waiter, "menus", "domenica"))).rejects.toMatchObject({ code: "permission-denied" });
});

/* ------------------------------- telefono ------------------------------- */

test.describe("Dal telefono", () => {
  test.use(PHONE);
  const menusBar = (page) => page.getByRole("group", { name: "I menù" });
  async function openMenus(page) {
    await page.goto("/?area=staff");
    await staffLogin(page, TEST_ADMIN);
    await navTo(page, "Menù");
    await expect(menusBar(page)).toBeVisible();
  }

  test("un menù nuovo da una copia, a prezzo fisso; si mostra ai clienti e poi si torna a quello di sempre", async ({ page, context }) => {
    await openMenus(page);
    await menusBar(page).getByRole("button", { name: "Nuovo menù" }).click();
    const form = sheet(page, "Nuovo menù");
    await form.getByRole("button", { name: "Crea il menù" }).click();
    await expect(form.getByText("Scrivi il nome del menù.")).toBeVisible();
    await form.getByRole("textbox", { name: "Nome del menù" }).fill("Domenica");
    await form.getByRole("textbox", { name: "Prezzo fisso a persona" }).fill("tanto");
    await form.getByRole("button", { name: "Crea il menù" }).click();
    await expect(form.getByText(/Il prezzo a persona è un numero/)).toBeVisible();
    await form.getByRole("textbox", { name: "Prezzo fisso a persona" }).fill("30");
    await form.getByRole("textbox", { name: "Cosa comprende" }).fill("antipasto, primo e secondo");
    await form.getByRole("button", { name: "Crea il menù" }).click();

    const panel = sheet(page, "Quando si vede e QR");
    await expect(panel.getByText("Si vede solo dal suo link")).toBeVisible();
    await expect(panel.getByRole("img", { name: "Codice QR del menù" })).toBeVisible();
    await expect(panel.getByRole("link", { name: /\/m\/domenica/ })).toBeVisible();
    expect(await page.evaluate(() => globalThis.document.documentElement.scrollWidth <= globalThis.innerWidth)).toBe(true);
    const main = await getMenu();
    const saved = await savedMenu("domenica");
    expect(saved).toMatchObject({ name: "Domenica", fixedPrice: "30,00", included: "antipasto, primo e secondo" });
    expect(saved.categories.map((c) => c.id)).toEqual(main.categories.map((c) => c.id));

    const guest = await context.newPage();
    await guest.goto("/");
    await expect(guest.getByText("Bruschetta").first()).toBeVisible();
    await expect(guest.getByRole("heading", { name: "Domenica" })).toHaveCount(0);

    // Fino a stasera: a chi ha già la pagina aperta cambia da solo.
    const show = panel.getByRole("button", { name: "Mostralo ai clienti adesso" });
    expect((await show.boundingBox()).height).toBeGreaterThanOrEqual(48);
    await show.click();
    await expect(panel.getByText("I clienti vedono questo, fino a stasera")).toBeVisible();
    expect(await savedPlan()).toMatchObject({ now: { id: "domenica", until: serviceNow().day } });
    await expect(guest.getByRole("heading", { name: "Domenica" })).toBeVisible();
    await expect(guest.getByText("€ 30,00 a persona")).toBeVisible();
    await expect(guest.getByText("antipasto, primo e secondo")).toBeVisible();
    await expect(guest.getByText("Incluso").first()).toBeVisible();
    await expect(guest.getByText("€ 6,00")).toHaveCount(0); // la bruschetta è compresa…
    await expect(guest.getByText("€ 12,00")).toBeVisible(); // …il vino no

    await panel.getByRole("button", { name: "Torna a quello previsto" }).click();
    await expect(panel.getByText("Si vede solo dal suo link")).toBeVisible();
    await expect(guest.getByRole("heading", { name: "Domenica" })).toHaveCount(0);
    await expect(guest.getByText("€ 6,00")).toBeVisible();
    await panel.getByRole("button", { name: "Piatti", exact: true }).click();
    await expect(menusBar(page).getByRole("button", { name: "Domenica" })).toHaveAttribute("aria-pressed", "true");
  });

  test("il link mostra sempre quel menù; se è stato eliminato, quello del momento", async ({ page }) => {
    await saveMenu("operai", { name: "Operai", categories: [{ id: "x", name: "Piatto del giorno", visible: true, items: [{ id: "x1", name: "Pasta e fagioli", price: "8,00", visible: true }] }] });
    await page.goto("/m/operai");
    await expect(page.getByRole("heading", { name: "Operai" })).toBeVisible();
    await expect(page.getByText("Pasta e fagioli")).toBeVisible();
    await expect(page.getByText("Bruschetta")).toHaveCount(0);
    await page.goto("/m/non-esiste");
    await expect(page.getByText("Bruschetta").first()).toBeVisible();
  });

  test("si cambiano i piatti di un solo menù; «Fai lo stesso anche in» li cambia anche negli altri", async ({ page }) => {
    const original = await getMenu();
    await saveMenu("domenica", SUNDAY);
    try {
      await openMenus(page);
      await menusBar(page).getByRole("button", { name: "Domenica" }).click();
      await expect(page.getByRole("button", { name: "Modifica Bruschetta" })).toContainText("Compreso");
      await page.getByRole("button", { name: "Modifica Bruschetta" }).click();
      const dish = sheet(page, "Modifica piatto");
      await dish.getByRole("textbox", { name: "Descrizione" }).fill("Solo la domenica");
      await dish.getByRole("button", { name: "Salva" }).click();
      await expect(dish.getByText("Salvato.")).toBeVisible();
      const bruschetta = (menu) => menu.categories.flatMap((c) => c.items).find((i) => i.id === "item-bruschetta");
      expect(bruschetta(await savedMenu("domenica")).description).toBe("Solo la domenica");
      expect(bruschetta(await getMenu()).description).toBe("Pomodoro e basilico");

      await dish.getByRole("switch", { name: "Disponibile" }).click();
      await dish.getByRole("group", { name: "Fai lo stesso anche in" }).getByRole("button", { name: "Menù principale" }).click();
      await dish.getByRole("button", { name: "Salva" }).click();
      await expect.poll(async () => bruschetta(await getMenu()).visible).toBe(false);
      expect(bruschetta(await savedMenu("domenica")).visible).toBe(false);
      expect(bruschetta(await getMenu())).toMatchObject({ price: "6,00", description: "Pomodoro e basilico" });
    } finally {
      await setMenuFieldsRemotely({ categories: original.categories });
    }
  });

  test("da solo ogni settimana, nome e prezzo con «Salva», eliminare chiede conferma e toglie il programma", async ({ page }) => {
    await saveMenu("domenica", SUNDAY);
    await saveMenu("operai", { name: "Operai", categories: DISHES });
    await setPlan({ now: null, days: { operai: { days: [0], services: ["lunch"] } } });
    await openMenus(page);
    await menusBar(page).getByRole("button", { name: "Domenica" }).click();
    await menusBar(page).getByRole("button", { name: "Quando si vede e QR" }).click();
    const panel = sheet(page, "Quando si vede e QR");
    await panel.getByRole("group", { name: "Giorni in cui si vede da solo" }).getByRole("button", { name: "Dom" }).click();
    await expect(panel.getByText(/negli stessi giorni c'è anche «Operai»/)).toBeVisible();
    await panel.getByRole("group", { name: "A pranzo o a cena" }).getByRole("button", { name: "Pranzo" }).click();
    await expect.poll(async () => (await savedPlan()).days.domenica).toEqual({ days: [0], services: ["dinner"] });

    await panel.getByRole("textbox", { name: "Nome del menù" }).fill("Domenica in famiglia");
    await panel.getByRole("button", { name: "Salva" }).click();
    await expect(panel.getByText("Salvato.")).toBeVisible();
    expect(await savedMenu("domenica")).toMatchObject({ name: "Domenica in famiglia", fixedPrice: "30,00" }); // l'indirizzo resta quello

    await panel.getByRole("button", { name: "Elimina il menù" }).click();
    const confirm = page.getByRole("alertdialog");
    await expect(confirm).toContainText("Domenica in famiglia");
    await confirm.getByRole("button", { name: "Elimina il menù" }).click();
    await expect(menusBar(page).getByRole("button", { name: /Domenica/ })).toHaveCount(0);
    await expect.poll(() => savedMenu("domenica")).toBeUndefined();
    expect(Object.keys((await savedPlan()).days)).toEqual(["operai"]);
  });

  test("in comanda si ordina dal menù del momento, con il prezzo fisso per tutti gli adulti; a un tavolo se ne può usare un altro", async ({ page }) => {
    await saveMenu("domenica", SUNDAY);
    await setPlan({ now: { id: "domenica", until: "" }, days: {} });
    const n = 12600 + Math.floor(Math.random() * 300);
    tables.push(n);
    await page.goto("/cameriere");
    await staffLogin(page, TEST_WAITER);
    await openPhoneTable(page, n);
    const choice = page.getByRole("group", { name: "Menù di questo tavolo" });
    await expect(choice.getByRole("button", { name: "Domenica" })).toHaveAttribute("aria-pressed", "true");
    await page.getByRole("button", { name: /^aggiungi bruschetta/i }).click();
    const more = page.getByRole("button", { name: "Aumenta adulti" });
    for (const adults of [1, 2, 3]) {
      await more.click();
      await expect.poll(async () => (await openOrders()).find((o) => o.tableNumber === n).covers.adults).toBe(adults);
    }
    await page.getByRole("button", { name: /^aggiungi domenica/i }).click();
    await choice.getByRole("button", { name: "Menù principale" }).click();
    await page.getByRole("button", { name: /^aggiungi caprese/i }).click();
    await page.getByRole("button", { name: "Invia comanda (5)" }).click();
    await expect.poll(async () => (await openOrders()).find((o) => o.tableNumber === n).items.map((l) => [l.name, l.price, l.quantity]))
      .toEqual([["Bruschetta", "0,00", 1], ["Domenica", "30,00", 3], ["Caprese", "7,00", 1]]);
    const order = (await openOrders()).find((o) => o.tableNumber === n);
    expect(order.menuId).toBe("main");
    expect(order.items[1].kitchenTicket).toBe(false); // niente scontrino in cucina per il prezzo fisso, anche cambiando menù
  });
});

test.describe("Coperto compreso, dal telefono", () => {
  test.use(PHONE);
  test("si accende nel menù a prezzo fisso; in comanda paga il coperto solo chi non l'ha preso", async ({ page }) => {
    await saveMenu("domenica", SUNDAY);
    await setPlan({ now: { id: "domenica", until: "" }, days: {} });
    await page.goto("/?area=staff");
    await staffLogin(page, TEST_ADMIN);
    await navTo(page, "Menù");
    await page.getByRole("group", { name: "I menù" }).getByRole("button", { name: "Domenica" }).click();
    await page.getByRole("group", { name: "I menù" }).getByRole("button", { name: "Quando si vede e QR" }).click();
    const panel = sheet(page, "Quando si vede e QR");
    const included = panel.getByRole("switch", { name: "Coperto compreso" });
    await expect(included).toHaveAttribute("aria-checked", "false");
    await panel.getByRole("textbox", { name: "Prezzo fisso a persona" }).fill("");
    await expect(included).toHaveCount(0); // solo con un prezzo fisso
    await panel.getByRole("textbox", { name: "Prezzo fisso a persona" }).fill("30");
    expect((await included.boundingBox()).height).toBeGreaterThanOrEqual(48);
    await included.click();
    await panel.getByRole("button", { name: "Salva" }).click();
    await expect(panel.getByText("Salvato.")).toBeVisible();
    expect(await savedMenu("domenica")).toMatchObject({ fixedPrice: "30,00", coversIncluded: true });

    const n = 12900 + Math.floor(Math.random() * 90);
    tables.push(n);
    await page.goto("/cameriere");
    await openPhoneTable(page, n);
    await expect(page.getByRole("button", { name: /^aggiungi domenica/i })).toBeVisible(); // il modulo «Nuovo tavolo» ha gli stessi pulsanti
    const more = page.getByRole("button", { name: "Aumenta adulti" });
    for (const adults of [1, 2]) {
      await more.click();
      await expect.poll(async () => (await openOrders()).find((o) => o.tableNumber === n)?.covers.adults).toBe(adults);
    }
    const total = page.getByTestId("phone-order-total");
    await page.getByRole("button", { name: /^aggiungi domenica/i }).click();
    await page.getByRole("button", { name: "Invia comanda (2)" }).click();
    await expect.poll(async () => (await openOrders()).find((o) => o.tableNumber === n)?.items.map((l) => [l.quantity, l.coversIncluded])).toEqual([[2, true]]);
    await more.click(); // arriva un terzo, che ordina dalla carta
    await expect.poll(async () => (await openOrders()).find((o) => o.tableNumber === n)?.covers.adults).toBe(3);
    await page.getByRole("button", { name: "Apri la comanda del tavolo" }).click();
    await expect(total).toHaveText("€ 62,00");
    await expect(page.getByText("di cui coperto € 2,00")).toBeVisible();
  });
});

/* --------------------------------- cassa --------------------------------- */

test("alla cassa: con il coperto compreso il totale non lo aggiunge, neanche prima di inviare, e il preconto stampato torna", async ({ page }) => {
  await saveMenu("domenica", { ...SUNDAY, coversIncluded: true });
  await setPlan({ now: { id: "domenica", until: "" }, days: {} });
  await installDesktopBridgeMock(page, { savedLogin: TEST_ADMIN });
  await page.goto("/cameriere");
  const n = 7900 + Math.floor(Math.random() * 40);
  tables.push(n);
  await page.getByRole("button", { name: "Nuovo tavolo" }).click();
  const dialog = page.getByRole("dialog", { name: "Nuovo tavolo" });
  for (const digit of String(n)) await dialog.getByRole("button", { name: `Cifra ${digit}` }).click();
  await dialog.getByRole("button", { name: "Aumenta adulti" }).click();
  await dialog.getByRole("button", { name: `Apri tavolo ${n}` }).click();
  await expect(page.getByTestId("till-order-total")).toHaveText("€ 2,00");
  await page.getByRole("button", { name: /^Aggiungi Domenica/ }).click();
  await expect(page.getByTestId("till-order-total")).toHaveText("€ 30,00");
  await expect(page.getByText(/di cui coperto/)).toHaveCount(0);
});

test("alla cassa: stessa scelta del menù nella comanda e in Gestione menù", async ({ page }) => {
  await saveMenu("domenica", SUNDAY);
  await installDesktopBridgeMock(page, { savedLogin: TEST_ADMIN });
  await page.goto("/cameriere");
  const n = 7950 + Math.floor(Math.random() * 40);
  tables.push(n);
  await page.getByRole("button", { name: "Nuovo tavolo" }).click();
  const dialog = page.getByRole("dialog", { name: "Nuovo tavolo" });
  for (const digit of String(n)) await dialog.getByRole("button", { name: `Cifra ${digit}` }).click();
  await dialog.getByRole("button", { name: "Aumenta adulti" }).click();
  await dialog.getByRole("button", { name: `Apri tavolo ${n}` }).click();
  await page.getByRole("group", { name: "Menù di questo tavolo" }).getByRole("button", { name: "Domenica" }).click();
  await page.getByRole("tab", { name: "Antipasti" }).click();
  await expect(page.getByRole("button", { name: /^Aggiungi Agnello della domenica/ })).toBeVisible();
  await expect(page.getByRole("button", { name: /^Aggiungi Caprese/ })).toHaveCount(0);

  await page.getByRole("button", { name: "Tavoli", exact: true }).first().click();
  await page.getByRole("navigation", { name: "Sezioni della sala" }).getByRole("button", { name: "Menù", exact: true }).click();
  const bar = page.getByRole("group", { name: "I menù" });
  await bar.getByRole("button", { name: "Domenica" }).click();
  await expect(page.getByRole("button", { name: "Modifica Agnello della domenica" })).toBeVisible();
  await bar.getByRole("button", { name: "Quando si vede e QR" }).click();
  const panel = page.getByRole("region", { name: "Quando si vede e QR" });
  await panel.getByRole("button", { name: "Finché non lo cambio" }).click();
  await panel.getByRole("button", { name: "Mostralo ai clienti adesso" }).click();
  await expect(panel.getByText("I clienti vedono questo, finché non lo cambi")).toBeVisible();
  expect((await savedPlan()).now).toEqual({ id: "domenica", until: "" });
});
