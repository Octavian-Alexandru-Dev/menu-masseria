import fs from "node:fs";
import { test, expect, webkit, devices } from "./helpers/test.js";
import { TEST_ADMIN, TEST_WAITER } from "./test-env";
import { staffLogin } from "./helpers/staffLogin";
import { PHONE, navTo, sheet } from "./helpers/phone";
import { deleteTestReservationByName } from "./firestore-cleanup";
import { findReservationByName, seedReservation } from "./helpers/reservations";
import { BENCH_ROOM, ROOM, TIGHT_ROOM, savedBenches, deleteOrder, deleteOrdersByName, installRoom, openOrders, ordersByName, removeRoom, savedDay, savedRoom, seedOrder, setMenuFields, today } from "./helpers/roomPlan";
import { doc, updateDoc } from "firebase/firestore";
import { waiterDb } from "./helpers/emulatorApp.js";
import { shiftDay } from "../src/core/service.js";

test.use(PHONE);

const names = [];
const party = (name) => { names.push(name); return name; };
// Senza orario: vale per il turno in corso, a qualunque ora girino i test.
const book = (name, options) => seedReservation(party(name), { time: "", date: today(), ...options });

test.beforeEach(async () => { await installRoom(); });
test.afterEach(async () => {
  for (const name of names.splice(0)) { await deleteOrdersByName(name); await deleteTestReservationByName(name); }
  // Anche le comande senza nome: un test interrotto a metà lascerebbe il tavolo occupato ai successivi.
  const room = ROOM.tables.map((t) => t.number);
  for (const o of await openOrders()) if (room.includes(o.tableNumber)) await deleteOrder(o.id);
  await removeRoom();
});

const table = (page, n) => page.getByRole("button", { name: new RegExp(`^Tavolo ${n},`) });
const panel = (page) => page.getByRole("region", { name: "Dettagli della sala" });
const seatedAt = (name) => expect.poll(async () => (await findReservationByName(name))?.tables);

async function open(page, account = TEST_WAITER) {
  await page.goto("/?area=staff");
  await staffLogin(page, account);
  await expect(table(page, 204)).toBeVisible({ timeout: 10_000 });
  await expect(page.getByTestId("floor-map")).toHaveAttribute("aria-busy", "false"); // prima non si trascina: non si sa ancora chi c'è
}
const tap = (page, n) => table(page, n).tap(); // aspetta che la mappa sia ferma
// Trascina un tavolo con il centro sul punto (x, y) della sala, in centimetri:
// la scala si ricava da due tavoli di posizione nota (204 e 205, 300 cm l'uno dall'altro).
async function drag(page, n, dxCm, dyCm, scale) {
  const box = await table(page, n).boundingBox();
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + (dxCm * scale) / 2, y + (dyCm * scale) / 2, { steps: 4 });
  await page.mouse.move(x + dxCm * scale, y + dyCm * scale, { steps: 4 });
  await page.mouse.up();
}
// Tenere premuto finché il cerchio è pieno: la tendina del tavolo, con il dito ancora giù.
const menu = (page) => page.getByRole("dialog", { name: /^Tavolo \d+$/ });
const ring = (page) => page.getByTestId("hold-ring");
async function hold(page, n) {
  await table(page, n).hover(); // aspetta che la mappa sia ferma
  await page.mouse.down();
  await expect(menu(page)).toBeVisible();
  await page.mouse.up();
}
const choose = async (page, n, name) => { await hold(page, n); await menu(page).getByRole("button", { name, exact: true }).click(); };
async function newTable(page) {
  await page.getByRole("button", { name: "Altro", exact: true }).click();
  await panel(page).getByRole("button", { name: "Nuovo tavolo" }).click();
}
const center = async (locator) => { const box = await locator.boundingBox(); return [box.x + box.width / 2, box.y + box.height / 2]; };
const undo = (page) => page.getByRole("button", { name: "Annulla l'ultima cosa fatta" });
const scaleOf = (page) => page.getByTestId("floor-map").evaluate((map) => {
  const top = (n) => map.querySelector(`[aria-label^="Tavolo ${n},"]`).getBoundingClientRect().top;
  return (top(205) - top(204)) / 300;
});

test("la sala in scala: si legge chi c'è, si passa all'elenco e la scelta resta; niente scorrimento laterale, comandi grandi", async ({ page }) => {
  await book("Sala Greco", { adults: 5, tables: [204] });
  await open(page);
  await expect(table(page, 204)).toHaveAccessibleName(/Sala Greco, 5 persone, In arrivo/);
  await expect(table(page, 206)).toHaveAccessibleName("Tavolo 206, libero, 2 posti");
  // 200×100 contro 100×100: le proporzioni sono quelle vere.
  const big = await table(page, 205).boundingBox();
  const small = await table(page, 206).boundingBox();
  expect(big.width / small.width).toBeGreaterThan(1.8);
  expect(await page.evaluate(() => globalThis.document.documentElement.scrollWidth)).toBeLessThanOrEqual(393);
  for (const name of ["Altro", "Vedi l'elenco dei tavoli"]) {
    expect((await page.getByRole("button", { name, exact: true }).boundingBox()).height).toBeGreaterThanOrEqual(48);
  }
  // La mappa occupa quasi tutto lo schermo; niente pannelli finché non servono.
  expect((await page.getByTestId("floor-map").boundingBox()).height).toBeGreaterThan(0.7 * 851);
  await expect(panel(page)).toHaveCount(0);
  await tap(page, 204);
  await expect(menu(page).getByRole("heading")).toHaveText("Tavolo 204 · Sala Greco");
  await expect(panel(page)).toHaveCount(0);
  await page.getByRole("button", { name: "Vedi l'elenco dei tavoli" }).click();
  await expect(page.getByText(/^Tavoli aperti/)).toBeVisible();
  await page.reload();
  await expect(page.getByText(/^Tavoli aperti/)).toBeVisible({ timeout: 10_000 });
  await page.getByRole("button", { name: "Vedi la piantina" }).click();
  await expect(table(page, 204)).toBeVisible();
});

test("tavoli uniti: uno solo, con il numero più piccolo; si trascina intero, «Separa» lo divide e «Annulla» rimette tutto", async ({ page }) => {
  await book("Sala Bianchi", { adults: 10, tables: [201, 202] });
  await open(page);
  await expect(table(page, 201)).toHaveAccessibleName(/Sala Bianchi, 10 persone.*2 tavoli uniti/);
  await expect(table(page, 202)).toHaveCount(0);
  const [one, both] = [await table(page, 203).boundingBox(), await table(page, 201).boundingBox()];
  expect(both.height / one.height).toBeGreaterThan(1.8); // un riquadro solo, lungo il doppio
  await drag(page, 201, -150, 0, await scaleOf(page));
  await expect.poll(async () => { const { tables } = (await savedDay()) || {}; return [tables?.["201"]?.x, tables?.["202"]?.x]; }).toEqual([650, 650]);
  await seatedAt("Sala Bianchi").toEqual([201, 202]);

  await choose(page, 201, "Separa");
  await seatedAt("Sala Bianchi").toEqual([201]);
  await expect(page.getByRole("alertdialog")).toHaveCount(0);
  await expect(page.getByText(/^Sala Bianchi: tavolo 201\. Posti insufficienti/)).toBeVisible(); // in 10 a un tavolo da 7
  await expect(table(page, 202)).toHaveAccessibleName(/libero/);
  await undo(page).click();
  await seatedAt("Sala Bianchi").toEqual([201, 202]);
  await expect(table(page, 202)).toHaveCount(0);
  await undo(page).click();
  await expect.poll(async () => (await savedDay())?.tables?.["201"]).toBeUndefined();
  await expect(undo(page)).toHaveCount(0);
});

test("chi è senza tavolo aspetta sotto la mappa: un tocco su chi, uno sul tavolo, ed è seduto; si toglie dalla tendina", async ({ page }) => {
  await book("Sala Bianchi", { adults: 5 });
  await open(page);
  const waiting = page.getByRole("button", { name: "Sala Bianchi, 5 persone: scegli il tavolo" });
  expect((await waiting.boundingBox()).height).toBeGreaterThanOrEqual(48);
  await waiting.click();
  await expect(page.getByRole("status", { name: "Tavoli scelti" })).toContainText("Tavolo 201"); // il consiglio
  await tap(page, 205);
  await seatedAt("Sala Bianchi").toEqual([205]);
  await expect(waiting).toHaveCount(0);
  await tap(page, 205);
  await menu(page).getByRole("button", { name: "Togli dal tavolo" }).click();
  await seatedAt("Sala Bianchi").toEqual([]);
  await expect(waiting).toBeVisible();
  // Oppure partendo dal tavolo.
  await tap(page, 204);
  await panel(page).getByRole("button", { name: /^Sala Bianchi/ }).click();
  await seatedAt("Sala Bianchi").toEqual([204]);
});

test("un tocco su un tavolo occupato apre la comanda; da lì «Cambia tavolo»; se i piatti sono già partiti si avvisa la cucina", async ({ page }) => {
  const items = [{ lineId: "a", menuItemId: null, name: "Antipasto", price: "9,00", quantity: 2, notes: "", categoryName: "Antipasti" }];
  await seedOrder(party("Sala Russo"), { tables: [201], adults: 5, items });
  await seedOrder(party("Sala Costa"), { tables: [206], adults: 2 });
  await open(page);
  await tap(page, 201);
  await page.getByRole("button", { name: "Cambia tavolo" }).click();
  // Un tavolo con un'altra comanda aperta non si può prendere.
  await tap(page, 206);
  await expect(panel(page).getByRole("alert")).toContainText("Il 206 è occupato da Sala Costa.");
  await tap(page, 205);
  await expect.poll(async () => (await ordersByName("Sala Russo"))[0].tables).toEqual([205]);
  await expect(page.getByRole("alert")).toContainText("Avvisa la cucina: sulle comande già stampate c'è il tavolo 201, ora è il 205.");
  // Ripensandoci non cambia niente.
  await choose(page, 205, "Cambia tavolo");
  await panel(page).getByRole("button", { name: "Indietro" }).click();
  await expect(panel(page)).toHaveCount(0);
  expect((await ordersByName("Sala Russo"))[0].tables).toEqual([205]);
});

test("attaccare un tavolo libero a un gruppo lo unisce subito; all'arrivo la comanda è una sola per tutti i tavoli", async ({ page }) => {
  await book("Sala Greco", { adults: 9, tables: [204] });
  await open(page);
  const scale = await scaleOf(page);
  await drag(page, 205, 5, -190, scale); // sotto al 204
  await seatedAt("Sala Greco").toEqual([204, 205]);
  await expect(page.getByRole("alertdialog")).toHaveCount(0);
  await expect.poll(async () => (await savedDay())?.tables?.["205"]).toMatchObject({ x: 60, y: 200 });
  expect((await savedRoom()).tables.find((t) => t.number === 205)).toMatchObject({ x: 60, y: 400 }); // la sala standard non cambia
  await expect(table(page, 205)).toHaveCount(0);
  await tap(page, 204);
  await expect(menu(page)).toContainText("2 tavoli uniti");
  await menu(page).getByRole("button", { name: "Sono arrivati" }).click();
  await expect(page.getByText("Tavolo 204").first()).toBeVisible();
  await expect.poll(async () => (await ordersByName("Sala Greco")).map((o) => o.tables)).toEqual([[204, 205]]);
});

test("due tavoli liberi attaccati diventano uno, con il numero più piccolo: si sposta, si apre anche dal modulo con il nome, si separa", async ({ page }) => {
  await open(page);
  const scale = await scaleOf(page);
  await drag(page, 205, 5, -190, scale);
  await expect(page.getByText("Uniti: ora è il tavolo 204.")).toBeVisible();
  await expect(table(page, 204)).toHaveAccessibleName("Tavolo 204, libero, 12 posti, 2 tavoli uniti");
  await expect(table(page, 205)).toHaveCount(0);
  await drag(page, 204, 60, 100, scale);
  await expect.poll(async () => { const { tables } = (await savedDay()) || {}; return [tables?.["204"]?.y - 100, tables?.["205"]?.y - 200]; }).toEqual([100, 100]);

  // Dalla tendina: «Separa» lo divide, e si annulla.
  await hold(page, 204);
  await expect(menu(page).getByRole("heading")).toHaveText("Tavolo 204");
  await expect(menu(page)).toContainText("12 posti");
  await menu(page).getByRole("button", { name: "Separa" }).click();
  await expect(table(page, 205)).toHaveAccessibleName(/libero, 6 posti$/);
  await undo(page).click();
  await expect(table(page, 205)).toHaveCount(0);

  // Con nome e note resta un tavolo solo.
  const name = party("Sala Unita");
  await tap(page, 204);
  await panel(page).getByRole("button", { name: /^Con nome o note/ }).click();
  const form = page.getByRole("dialog", { name: "Nuovo tavolo" });
  await addAdults(form, 9);
  await form.getByPlaceholder(/Famiglia Rossi/).fill(name);
  await form.getByRole("button", { name: "Apri tavolo 204" }).click();
  await expect.poll(async () => (await ordersByName(name)).map((o) => [o.tableNumber, o.tables])).toEqual([[204, [204, 205]]]);
});

test("un tavolo già unito si apre con un tocco sul numero, come uno solo", async ({ page }) => {
  await open(page);
  await drag(page, 205, 5, -190, await scaleOf(page));
  await tap(page, 204);
  await panel(page).getByRole("button", { name: "Aumenta bambini" }).click();
  await panel(page).getByRole("button", { name: "10 adulti" }).click();
  await expect(page.getByRole("tab", { name: "Antipasti" })).toBeVisible(); // già nella comanda
  const order = (await openOrders()).find((o) => o.tables?.join() === "204,205");
  expect(order.covers).toEqual({ adults: 10, children: 1 });
  await deleteOrder(order.id);
});

test("due tocchi girano un tavolo senza aprirlo; due tavoli attaccati girano insieme; sul pavimento ingrandiscono", async ({ page }) => {
  await open(page);
  const scale = await scaleOf(page);
  await page.mouse.dblclick(...await center(table(page, 205)));
  await expect.poll(async () => (await savedDay())?.tables?.["205"]).toMatchObject({ w: 100, h: 200 });
  await expect(panel(page)).toHaveCount(0);
  await page.mouse.dblclick(...await center(table(page, 205)));
  await expect.poll(async () => (await savedDay()).tables["205"]).toMatchObject({ x: 60, y: 400, w: 200, h: 100 });

  await drag(page, 205, 5, -190, scale);
  await expect(table(page, 204)).toHaveAccessibleName(/2 tavoli uniti/);
  await page.mouse.dblclick(...await center(table(page, 204)));
  await expect.poll(async () => (await savedDay()).tables["204"]).toMatchObject({ w: 100, h: 200 });
  await expect.poll(async () => (await savedDay()).tables["205"]).toMatchObject({ w: 100, h: 200 });
  await expect(table(page, 204)).toHaveAccessibleName(/2 tavoli uniti/);

  const width = (await table(page, 206).boundingBox()).width;
  const [x, y] = await center(table(page, 206));
  await page.mouse.dblclick(x, y + 160 * scale); // pavimento
  await expect.poll(async () => (await table(page, 206).boundingBox()).width).toBeGreaterThan(width * 1.8);
  await expect(page.getByRole("button", { name: "Tutta la sala" })).toBeVisible();
  const map = await page.getByTestId("floor-map").boundingBox();
  await page.mouse.dblclick(map.x + map.width / 2, map.y + map.height / 2);
  await expect.poll(async () => Math.round((await table(page, 206).boundingBox()).width)).toBe(Math.round(width));
});

test("tenendo premuto e trascinando si spostano i clienti, non il tavolo; chi aspetta si trascina dalla lista", async ({ page }) => {
  await seedOrder(party("Sala Russo"), { tables: [204], adults: 5 });
  await seedOrder(party("Sala Costa"), { tables: [206], adults: 2 });
  await book("Sala Bianchi", { adults: 4 });
  await open(page);
  const lift = async (from, to) => {
    await page.mouse.move(...await center(table(page, from)));
    await page.mouse.down();
    await page.getByTestId("carry").waitFor(); // appena si alzano, prima che il cerchio sia pieno
    await page.mouse.move(...to, { steps: 5 });
    await page.mouse.up();
    await expect(page.getByTestId("carry")).toHaveCount(0);
  };
  await lift(204, await center(table(page, 206))); // occupato
  await expect(page.getByRole("alert")).toContainText("Il 206 è occupato da Sala Costa.");
  await lift(204, await center(table(page, 205)));
  await expect.poll(async () => (await ordersByName("Sala Russo"))[0].tables).toEqual([205]);
  expect(await savedDay()).toBeNull(); // i tavoli non si sono mossi
  await undo(page).click();
  await expect.poll(async () => (await ordersByName("Sala Russo"))[0].tables).toEqual([204]);

  const waiting = page.getByRole("button", { name: /^Sala Bianchi, 4 persone/ });
  await page.mouse.move(...await center(waiting));
  await page.mouse.down();
  await page.mouse.move(...await center(table(page, 202)), { steps: 6 });
  await expect(page.getByTestId("carry")).toContainText("Sala Bianchi");
  await page.mouse.up();
  await seatedAt("Sala Bianchi").toEqual([202]);
  await expect(waiting).toHaveCount(0);
});

test("un tavolo libero si apre con due tocchi: il tavolo e quante persone", async ({ page }) => {
  await open(page);
  await tap(page, 204);
  for (const name of ["1 adulto", "20 adulti", "Aumenta bambini"]) expect((await panel(page).getByRole("button", { name }).boundingBox()).height).toBeGreaterThanOrEqual(48);
  await panel(page).getByRole("button", { name: "4 adulti", exact: true }).click();
  await expect(page.getByRole("tab", { name: "Antipasti" })).toBeVisible(); // già nella comanda
  const order = (await openOrders()).find((o) => o.tableNumber === 204);
  expect(order).toMatchObject({ tables: [204], covers: { adults: 4, children: 0 } });
  await deleteOrder(order.id);
});

test("aprendo un tavolo dalla piantina la scheda non cambia pulsanti sotto il dito, nemmeno per un attimo", async ({ page }) => {
  await page.addInitScript(() => {
    globalThis.__otherButtonsShown = false;
    globalThis.document.addEventListener("click", () => { globalThis.__tapped = Date.now(); }, true);
    new globalThis.MutationObserver(() => {
      const soon = Date.now() - globalThis.__tapped < 1000; // dopo, con il server lento, è giusto che compaia
      if (soon && /Apri la comanda/.test(globalThis.document.body?.textContent || "")) globalThis.__otherButtonsShown = true;
    }).observe(globalThis.document, { subtree: true, childList: true, characterData: true });
  });
  await open(page);
  await tap(page, 204);
  await panel(page).getByRole("button", { name: "4 adulti", exact: true }).click();
  await expect(page.getByRole("tab", { name: "Antipasti" }).or(page.getByRole("button", { name: "Apri la comanda", exact: true }))).toBeVisible({ timeout: 20_000 });
  expect(await page.evaluate(() => globalThis.__otherButtonsShown)).toBe(false);
});

test("senza rete un tavolo si apre lo stesso: dopo poco c'è «Apri la comanda», e al ritorno della rete è salvata una volta sola", async ({ page, context }) => {
  await open(page);
  await tap(page, 204);
  await context.setOffline(true);
  await panel(page).getByRole("button", { name: "4 adulti", exact: true }).click();
  await page.getByRole("button", { name: "Apri la comanda", exact: true }).click();
  await expect(page.getByRole("tab", { name: "Antipasti" })).toBeVisible();
  await context.setOffline(false);
  const saved = async () => (await openOrders()).filter((o) => o.tableNumber === 204).map((o) => o.covers.adults);
  await expect.poll(saved, { timeout: 25_000 }).toEqual([4]);
});

test("modificando la prenotazione i tavoli uniti restano; scrivendo un altro numero ne resta uno solo", async ({ page }) => {
  await book("Sala Greco", { adults: 9, tables: [204, 205] });
  await open(page);
  await navTo(page, "Prenotazioni");
  await page.getByRole("button", { name: /^Sala Greco/ }).click();
  await expect(sheet(page)).toContainText("Tavolo 204");
  await sheet(page).getByRole("button", { name: "Modifica" }).click();
  await expect(sheet(page).getByRole("note")).toContainText("Sono 2 tavoli uniti");
  await sheet(page).getByRole("button", { name: "Aumenta adulti" }).click();
  await sheet(page).getByRole("button", { name: "Salva modifiche" }).click();
  await expect.poll(async () => (await findReservationByName("Sala Greco")).covers.adults).toBe(10);
  await seatedAt("Sala Greco").toEqual([204, 205]);
  await sheet(page).getByRole("button", { name: "Modifica" }).click();
  await sheet(page).getByRole("button", { name: "Aumenta tavolo" }).click();
  await expect(sheet(page).getByRole("note")).toContainText("resta solo al tavolo 205");
  await sheet(page).getByRole("button", { name: "Salva modifiche" }).click();
  await seatedAt("Sala Greco").toEqual([205]);
});

// Il tavolo lo sceglie l'app (core/tablePlanner.js). In ROOM: per due c'è il 206,
// per diciotto serve la fila 201 + 202 + 203.
const withKitchen = { ...ROOM, furniture: [...ROOM.furniture, { id: "cucina", kind: "kitchen", name: "Cucina", x: 750, y: 1010, w: 200, h: 80 }] };
const tomorrow = () => shiftDay(today(), 1);
async function newBooking(page, { name, adults, time = "20:00" }) {
  await navTo(page, "Prenotazioni");
  await page.getByRole("button", { name: "Nuova prenotazione" }).click();
  const form = sheet(page, "Nuova prenotazione");
  await form.getByLabel("Scegli la data").fill(tomorrow());
  await form.getByRole("textbox", { name: "Nome *" }).fill(party(name));
  for (let i = 2; i < adults; i += 1) await form.getByRole("button", { name: "Aumenta adulti" }).click();
  if (time) await form.getByLabel("Altro orario").fill(time);
  return form;
}

test("prenotando, il tavolo lo sceglie l'app e dice perché; con + lo sceglie la persona, e un tocco torna alla scelta dell'app", async ({ page }) => {
  await installRoom(withKitchen);
  await open(page);
  const form = await newBooking(page, { name: "Sala Neri", adults: 2, time: "" });
  const choice = form.getByRole("group", { name: "Scelta del tavolo" });
  await expect(choice).toContainText("Scegli l'orario: il tavolo arriva da solo");
  await form.getByLabel("Altro orario").fill("20:00");
  await expect(choice.getByLabel("Tavolo", { exact: true })).toHaveText("206");
  await expect(choice).toContainText("Scelto dall'app. 2 posti per 2: nessuno sprecato; a circa 8 metri dalla cucina");
  await choice.getByRole("button", { name: "Diminuisci tavolo" }).click();
  await expect(choice.getByLabel("Tavolo", { exact: true })).toHaveText("205");
  await expect(choice).not.toContainText("Scelto dall'app");
  const best = choice.getByRole("button", { name: "Scegli il tavolo migliore" });
  expect((await best.boundingBox()).height).toBeGreaterThanOrEqual(48);
  await best.click();
  await expect(choice.getByLabel("Tavolo", { exact: true })).toHaveText("206");
  expect(await page.evaluate(() => globalThis.document.documentElement.scrollWidth <= globalThis.innerWidth)).toBe(true);
  await form.getByRole("button", { name: "Salva prenotazione" }).click();
  await expect(sheet(page, "Dettaglio prenotazione")).toContainText("nessuno sprecato", { timeout: 10_000 });
  expect(await findReservationByName("Sala Neri")).toMatchObject({ tables: [206], tablesAuto: true });

  // Diventano sette: il tavolo si risceglie da solo. Poi una persona ne sceglie un altro: resta quello.
  await sheet(page).getByRole("button", { name: "Modifica" }).click();
  const edit = sheet(page, "Modifica prenotazione");
  await expect(edit.getByLabel("Tavolo", { exact: true })).toHaveText("206");
  for (let i = 0; i < 4; i += 1) await edit.getByRole("button", { name: "Aumenta adulti" }).click();
  await expect(edit.getByLabel("Tavolo", { exact: true })).toHaveText("203");
  await edit.getByRole("button", { name: "Aumenta tavolo" }).click();
  await edit.getByRole("button", { name: "Salva modifiche" }).click();
  await seatedAt("Sala Neri").toEqual([204]);
  expect((await findReservationByName("Sala Neri")).tablesAuto).toBe(false);
});

test("per fare posto a un gruppo grande sposta chi aveva messo l'app, e lo dice; se non c'è posto resta da assegnare", async ({ page }) => {
  await installRoom(withKitchen);
  await book("Sala Greco", { adults: 2, tables: [202], date: tomorrow(), time: "20:00", tablesAuto: true });
  await open(page);
  const form = await newBooking(page, { name: "Sala Conti", adults: 18 });
  await expect(form.getByLabel("Tavolo", { exact: true })).toHaveText("201");
  await expect(form.getByRole("group", { name: "Scelta del tavolo" })).toContainText("3 tavoli uniti");
  await expect(form.getByRole("group", { name: "Scelta del tavolo" })).toContainText("Per fare posto cambia: Sala Greco dal 202 al 204.");
  await expect(form.getByRole("img", { name: "Disegno della sala: tavolo 201 in evidenza" })).toBeVisible();
  await form.getByRole("button", { name: "Salva prenotazione" }).click();
  // Numeri in fila: 201 (tre tavoli), 202, 203, 204; quelli nascosti nel 201 prendono gli ultimi.
  await seatedAt("Sala Conti").toEqual([201, 205, 206]);
  await seatedAt("Sala Greco").toEqual([204]);
  await sheet(page).getByRole("button", { name: "Prenotazioni", exact: true }).click();
  const more = await newBooking(page, { name: "Sala Riva", adults: 18 });
  await expect(more.getByRole("group", { name: "Scelta del tavolo" })).toContainText("Nessun tavolo libero basta per tutti");
  await more.getByRole("button", { name: "Salva prenotazione" }).click();
  await expect.poll(async () => (await findReservationByName("Sala Riva"))?.tables).toEqual([]);
});

test("la risposta del server si perde ma la prenotazione è salvata: niente «riprova», e non se ne creano due", async ({ page }) => {
  await installRoom(withKitchen);
  await book("Sala Greco", { adults: 2, tables: [202], date: tomorrow(), time: "20:00", tablesAuto: true });
  await open(page);
  const form = await newBooking(page, { name: "Sala Conti", adults: 18 });
  await expect(form.getByLabel("Tavolo", { exact: true })).toHaveText("201");
  let lost = 0;
  await page.route(/documents:commit/, async (route) => {
    if (lost > 0) { await route.continue(); return; }
    lost += 1;
    await route.fetch(); // arriva al server…
    await route.abort(); // …ma il telefono non lo sa
  });
  await form.getByRole("button", { name: "Salva prenotazione" }).click();
  await expect(sheet(page, "Dettaglio prenotazione")).toContainText("Sala Conti", { timeout: 15_000 });
  expect(lost).toBe(1);
  await seatedAt("Sala Conti").toEqual([201, 205, 206]);
  await seatedAt("Sala Greco").toEqual([204]);
});

test("«Disponi i tavoli»: dà un posto a tutti in un tocco, si vede prima di usarla e si annulla", async ({ page }) => {
  await installRoom(withKitchen);
  await book("Sala Conti", { adults: 12, tables: [], time: "" });
  await book("Sala Greco", { adults: 2, tables: [], time: "" });
  await book("Sala Riva", { adults: 5, tables: [204], time: "" }); // scelto da una persona: non si tocca
  await open(page);
  const start = page.getByRole("button", { name: "Disponi i tavoli da solo" });
  expect((await start.boundingBox()).height).toBeGreaterThanOrEqual(48);
  await start.click();
  const panel = page.getByRole("region", { name: "Dettagli della sala" });
  const rows = panel.getByRole("list", { name: "Chi va dove" }).getByRole("listitem");
  await expect(rows).toHaveCount(2);
  await expect(rows.filter({ hasText: "Sala Conti" })).toContainText("2 tavoli uniti");
  await expect(table(page, 202)).toHaveAccessibleName(/Sala Conti, 12 persone/); // sulla mappa si vede già
  await seatedAt("Sala Conti").toEqual([]); // ma non è ancora cambiato niente
  expect(await page.evaluate(() => globalThis.document.documentElement.scrollWidth <= globalThis.innerWidth)).toBe(true);
  await panel.getByRole("button", { name: "Lascia così" }).click();
  await start.click();
  await panel.getByRole("button", { name: "Usa questa" }).click();
  await expect(page.getByText("Tavoli disposti.")).toBeVisible();
  await seatedAt("Sala Conti").toEqual([202, 206]);
  await seatedAt("Sala Riva").toEqual([203]); // stesso tavolo, un numero in meno
  await seatedAt("Sala Greco").toEqual([205]);
  expect((await findReservationByName("Sala Riva")).tablesAuto).toBeFalsy();
  await page.getByRole("button", { name: "Annulla l'ultima cosa fatta" }).click();
  await seatedAt("Sala Conti").toEqual([]);
  await seatedAt("Sala Riva").toEqual([204]);
  await expect.poll(savedDay).toBeNull();
});

test("«Scegli il tavolo da solo» si spegne dalle impostazioni: resta solo il numero a mano", async ({ page }) => {
  const restore = await setMenuFields({ tablePlanning: { auto: true, courses: 3 } });
  try {
    await open(page, TEST_ADMIN);
    await navTo(page, "Menù");
    await page.getByRole("button", { name: /impostazioni/i }).first().click();
    await page.getByRole("button", { name: /^Ordini e prenotazioni/ }).click();
    const options = page.getByRole("dialog", { name: "Ordini e prenotazioni" });
    await options.getByRole("button", { name: "Aumenta portate servite di solito" }).click();
    await options.getByRole("button", { name: /^salva$/i }).click();
    await expect.poll(async () => (await restore.read()).tablePlanning).toEqual({ auto: true, courses: 4, numbers: true });
    await options.getByRole("switch", { name: "Scegli il tavolo da solo" }).click();
    await options.getByRole("button", { name: /^salva$/i }).click();
    await expect.poll(async () => (await restore.read()).tablePlanning).toEqual({ auto: false, courses: 4, numbers: true });
    await page.goto("/prenotazioni");
    await page.getByRole("button", { name: "Nuova prenotazione" }).click();
    const form = sheet(page, "Nuova prenotazione");
    await form.getByLabel("Altro orario").fill("20:00");
    await expect(form.getByLabel("Tavolo", { exact: true })).toHaveText("—");
    await expect(form.getByRole("group", { name: "Scelta del tavolo" })).not.toContainText("app");
  } finally { await restore(); }
});

test("due gruppi diversi accostati restano due, con un avviso", async ({ page }) => {
  await book("Sala Greco", { adults: 5, tables: [204] });
  await book("Sala Conti", { adults: 2, tables: [206] });
  await open(page);
  await drag(page, 206, -240, -100, await scaleOf(page)); // accanto al 204
  await expect(page.getByText(/hanno due conti diversi: i tavoli restano solo vicini/)).toBeVisible();
  await seatedAt("Sala Greco").toEqual([204]);
  await seatedAt("Sala Conti").toEqual([206]);
});

test("spostare è sempre attivo: sopra un altro tavolo ci si mette accanto, su un arredo no; si gira, si annulla e si torna alla sala standard", async ({ page }) => {
  await book("Sala Greco", { adults: 9, tables: [204, 205] });
  await open(page);
  const scale = await scaleOf(page);
  await drag(page, 206, 50, 400, scale); // sull'albero
  await expect(page.getByRole("alert")).toContainText("Qui non ci sta");
  expect(await savedDay()).toBeNull();
  await drag(page, 206, 240, 60, scale); // sul 201: gli si mette accanto
  await expect.poll(async () => (await savedDay())?.tables?.["206"]?.x).toBe(700);
  await undo(page).click();
  await expect.poll(async () => (await savedDay())?.tables?.["206"]).toBeUndefined();
  await drag(page, 205, 200, 0, scale);
  await expect.poll(async () => (await savedDay())?.tables?.["205"]?.x).toBeGreaterThan(200);
  await choose(page, 205, "Gira");
  await expect.poll(async () => (await savedDay()).tables["205"]).toMatchObject({ w: 100, h: 200 });
  await page.getByRole("button", { name: "Altro", exact: true }).click();
  await panel(page).getByRole("button", { name: "Sala standard" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Rimetti a posto" }).click();
  await expect.poll(savedDay).toBeNull();
  await seatedAt("Sala Greco").toEqual([204, 205]);
});

test("mentre si assegna, un collega annulla la prenotazione: si esce con un avviso e non si scrive nulla", async ({ page }) => {
  await book("Sala Ferrari", { adults: 4 });
  await open(page);
  await page.getByRole("button", { name: /^Sala Ferrari/ }).click();
  await expect(page.getByRole("status", { name: "Tavoli scelti" })).toContainText("Tavolo 201");
  const r = await findReservationByName("Sala Ferrari");
  await updateDoc(doc(await waiterDb(), "reservations", r.id), { status: "cancelled" });
  await expect(page.getByRole("alert")).toContainText("Nel frattempo è cambiato qualcosa");
  expect((await findReservationByName("Sala Ferrari")).tableNumber).toBeNull();
});

test("«Avvia» premuto insieme su due telefoni apre una comanda sola; se il tavolo è occupato si sceglie un altro sulla piantina", async ({ page, browser }) => {
  test.setTimeout(60_000);
  await book("Sala Greco", { adults: 5, tables: [204] });
  const other = await (await browser.newContext(PHONE)).newPage();
  await Promise.all([open(page), open(other)]);
  await Promise.all([tap(page, 204), tap(other, 204)]);
  await Promise.all([page, other].map((p) => menu(p).getByRole("button", { name: "Sono arrivati" }).click()));
  for (const p of [page, other]) await expect(p.getByRole("button", { name: "Tavoli" }).first()).toBeVisible();
  await expect.poll(async () => (await findReservationByName("Sala Greco")).status).toBe("started");
  expect(await ordersByName("Sala Greco")).toHaveLength(1);
  await other.context().close();

  await book("Sala Conti", { adults: 4, tables: [204] });
  await page.goto("/?area=staff");
  await expect(table(page, 204)).toBeVisible();
  await expect(page.getByTestId("floor-map")).toHaveAttribute("aria-busy", "false"); // come open(): prima non si sa ancora chi c'è
  await hold(page, 204);
  await expect(menu(page)).toContainText("Poi: Sala Conti");
  await menu(page).getByRole("button", { name: "Chiudi" }).click();
  await page.getByRole("button", { name: "Vedi l'elenco dei tavoli" }).click();
  await page.getByRole("button", { name: "Avvia prenotazione di Sala Conti" }).click();
  await tap(page, 204);
  await expect(panel(page).getByRole("alert")).toContainText("Il 204 è occupato da Sala Greco.");
  await tap(page, 205);
  await expect.poll(async () => (await ordersByName("Sala Conti")).map((o) => o.tables)).toEqual([[205]]);
});

const addAdults = async (scope, n) => { for (let i = 0; i < n; i += 1) await scope.getByRole("button", { name: "Aumenta adulti" }).click(); };

test("nuovo tavolo per 15: piantina con i tavoli consigliati, si cambiano e si spostano; confermando si accostano, si salva e poi si ordina", async ({ page }) => {
  const name = party("Sala Quindici");
  await open(page);
  await newTable(page);
  await panel(page).getByRole("button", { name: /^Con nome o note/ }).click();
  const form = page.getByRole("dialog", { name: "Nuovo tavolo" });
  await form.getByRole("spinbutton", { name: "Numero tavolo" }).fill("204");
  await addAdults(form, 15);
  await form.getByPlaceholder(/Famiglia Rossi/).fill(name);
  await expect(form.getByText("Sono 15 persone e al 204 ce ne stanno al massimo 7: aggiungi altri tavoli.")).toBeVisible();
  await form.getByRole("button", { name: "Scegli i tavoli" }).click();

  await expect(panel(page).getByRole("heading")).toHaveText(name);
  const chosen = page.getByRole("status", { name: "Tavoli scelti" });
  await expect(chosen).toContainText(/Tavoli 204 \+ 205/);
  // «Indietro» non fa perdere quello che si è scritto.
  await panel(page).getByRole("button", { name: "Indietro" }).click();
  await expect(form.getByPlaceholder(/Famiglia Rossi/)).toHaveValue(name);
  await form.getByRole("button", { name: "Scegli i tavoli" }).click();
  await expect(chosen).toContainText(/204 \+ 205/);

  // Come preferisce chi serve: via tutti, dentro altri, anche lontani.
  for (const n of (await chosen.textContent()).match(/\d{3}/g).map(Number)) await tap(page, n);
  await expect(chosen).toHaveText("Tocca un tavolo");
  await expect(panel(page).getByRole("button", { name: "Conferma" })).toBeDisabled();
  await tap(page, 202);
  await tap(page, 203);
  await expect(chosen).toContainText("aggiungine un altro: 14 posti");
  // Un tavolo trascinato accanto a quelli scelti è scelto anche lui.
  await drag(page, 206, 200, 250, await scaleOf(page));
  await expect(chosen).toContainText("Tavoli 202 + 203 + 206");
  expect(await ordersByName(name)).toHaveLength(0); // niente salvato prima di confermare
  await panel(page).getByRole("button", { name: "Conferma" }).click();
  await expect(page.getByText("Tavolo 202: salvato.")).toBeVisible();
  const [order] = await ordersByName(name);
  expect(order).toMatchObject({ tableNumber: 202, tables: [202, 203, 206], covers: { adults: 15, children: 0 }, status: "open" });
  await page.getByRole("button", { name: "Apri la comanda" }).click();
  await expect(page.getByRole("tab", { name: "Antipasti" })).toBeVisible();
});

test("dal tavolo toccato, 12 persone: consiglia anche il vicino e confermando li accosta da solo", async ({ page }) => {
  await open(page);
  await tap(page, 204);
  await panel(page).getByRole("button", { name: "12 adulti" }).click();
  await expect(page.getByRole("status", { name: "Tavoli scelti" })).toContainText("Tavoli 204 + 205");
  await panel(page).getByRole("button", { name: "Conferma" }).click();
  await expect(page.getByText("Tavolo 204: salvato.")).toBeVisible();
  await expect.poll(async () => Object.keys((await savedDay())?.tables || {}).length).toBe(1); // ne basta spostare uno
  await expect(table(page, 204)).not.toHaveAccessibleName(/da controllare/); // non sono più lontani
  const order = (await openOrders()).find((o) => o.tables?.join() === "204,205");
  await deleteOrder(order.id);
});

test("nuovo tavolo: chi preferisce l'elenco vede la piantina solo per scegliere; «lo stesso» apre un tavolo solo", async ({ page }) => {
  const [big, tight] = [party("Sala Elenco"), party("Sala Stretta")];
  await open(page);
  await page.getByRole("button", { name: "Vedi l'elenco dei tavoli" }).click();
  await page.getByRole("button", { name: "Nuovo tavolo" }).click();
  const form = page.getByRole("dialog", { name: "Nuovo tavolo" });
  await addAdults(form, 10); // senza numero
  await form.getByPlaceholder(/Famiglia Rossi/).fill(big);
  await expect(form.getByText(/serve più di un tavolo/)).toBeVisible();
  await form.getByRole("button", { name: "Scegli i tavoli" }).click();
  await expect(page.getByRole("status", { name: "Tavoli scelti" })).toContainText("201 + 202");
  await panel(page).getByRole("button", { name: "Conferma" }).click();
  await expect.poll(async () => (await ordersByName(big))[0]?.tables).toEqual([201, 202]);
  await page.reload();
  await expect(page.getByText(/^Tavoli aperti/)).toBeVisible({ timeout: 10_000 }); // la preferenza resta l'elenco

  await page.getByRole("button", { name: "Nuovo tavolo" }).click();
  await form.getByRole("spinbutton", { name: "Numero tavolo" }).fill("206");
  await addAdults(form, 3);
  await form.getByPlaceholder(/Famiglia Rossi/).fill(tight);
  await form.getByRole("button", { name: "Apri solo il 206 lo stesso" }).click();
  await expect.poll(async () => (await ordersByName(tight))[0]?.tables).toEqual([206]);
});

test("«Avvia» di una prenotazione grande senza tavolo: si sceglie sulla piantina e parte una comanda sola", async ({ page }) => {
  await book("Sala Comunione", { adults: 12, tables: [] });
  await open(page);
  await page.getByRole("button", { name: "Vedi l'elenco dei tavoli" }).click();
  await page.getByRole("button", { name: /^Avvia/ }).click();
  // «Indietro» riporta all'elenco, senza avviare niente.
  await panel(page).getByRole("button", { name: "Indietro" }).click();
  await expect(page.getByText(/^Tavoli aperti/)).toBeVisible();
  await page.getByRole("button", { name: /^Avvia/ }).click();
  await expect(panel(page).getByRole("heading")).toHaveText("Sala Comunione");
  await panel(page).getByRole("button", { name: "Conferma" }).click();
  await expect(page.getByRole("button", { name: "Apri la comanda" })).toBeVisible();
  const orders = await ordersByName("Sala Comunione");
  expect(orders.map((o) => o.tables)).toEqual([[201, 202]]);
  expect((await findReservationByName("Sala Comunione")).status).toBe("started");
});

test("l'altro turno: si vedono solo i suoi clienti, e chi è seduto adesso non occupa il tavolo", async ({ page }) => {
  await seedOrder(party("Sala Russo"), { tables: [204], adults: 6 });
  await open(page);
  await expect(table(page, 204)).toHaveAccessibleName(/Sala Russo/);
  await page.getByRole("group", { name: "Turno" }).getByRole("button", { pressed: false }).click();
  await expect(table(page, 204)).toHaveAccessibleName(/libero/);
  await page.getByRole("button", { name: "Altro", exact: true }).click();
  await expect(panel(page).getByRole("button", { name: "Prospetto" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Nuovo tavolo" })).toHaveCount(0);
  await page.getByRole("button", { name: "Giorno dopo" }).click();
  await expect(page.getByLabel("Giorno della piantina")).not.toHaveText("Oggi");
});

test("prospetto: totali delle persone incluse, chi è senza tavolo, e un gruppo tolto non si conta", async ({ page }) => {
  const restore = await setMenuFields({ preparations: [{ id: "r", name: "Ricottina", adults: 1, children: 0, every: 1 }, { id: "t", name: "Tagliere", adults: 1, children: 1, every: 4 }] });
  try {
    await book("Sala Greco", { adults: 5, tables: [204], notes: "1 celiaco" });
    await book("Sala Ferrari", { adults: 3, children: 1 });
    await open(page);
    await page.getByRole("button", { name: "Altro", exact: true }).click();
    await page.getByRole("button", { name: "Prospetto" }).click();
    const summary = sheet(page, "Prospetto");
    await summary.getByRole("button", { name: "Togli tutti" }).click();
    await expect(summary.getByRole("button", { name: "Stampa alla cassa" })).toBeDisabled();
    await summary.getByRole("checkbox", { name: /Sala Greco/ }).click();
    await summary.getByRole("region", { name: "Senza tavolo" }).getByRole("checkbox", { name: /Sala Ferrari/ }).click();
    const totals = summary.getByRole("group", { name: "Totali" });
    await expect(totals).toContainText("9 persone");
    await expect(totals).toContainText("Ricottina8");
    await expect(totals).toContainText("Tagliere3"); // 5 → 2, 4 → 1
    await expect(summary.getByRole("region", { name: "Fila finestre" })).toContainText("1 celiaco");
    await summary.getByRole("checkbox", { name: /Sala Ferrari/ }).click();
    await expect(totals).toContainText("5 persone");
  } finally { await restore(); }
});

test("tenendo premuto il cerchio si riempie e si apre la tendina, dentro lo schermo; alzare il dito non sceglie niente, lasciare prima nemmeno", async ({ page }) => {
  await seedOrder(party("Sala Russo"), { tables: [201], adults: 5 });
  await open(page);
  await table(page, 201).hover(); // in alto a destra: la tendina deve starci
  await page.mouse.down();
  await ring(page).waitFor();
  await page.mouse.up();
  await expect(ring(page)).toHaveCount(0);
  await expect(menu(page)).toHaveCount(0);
  await expect(table(page, 201)).toBeVisible(); // non è un tocco: la comanda non si è aperta

  await hold(page, 201);
  await expect(ring(page)).toHaveCount(0);
  await expect(menu(page).getByRole("heading")).toHaveText("Tavolo 201 · Sala Russo");
  const [box, map] = [await menu(page).boundingBox(), await page.getByTestId("floor-map").boundingBox()];
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(393);
  expect(box.y).toBeGreaterThanOrEqual(map.y);
  expect(box.y + box.height).toBeLessThanOrEqual(map.y + map.height);
  const labels = ["Apri la comanda", "Cambia tavolo", "Persone e sedie", "Gira", "Cambia numero", "Unisci al 202", "Cancella il tavolo"];
  await expect(menu(page).getByRole("button")).toHaveText(["", ...labels]); // la prima è la «x»
  for (const name of labels) expect((await menu(page).getByRole("button", { name }).boundingBox()).height).toBeGreaterThanOrEqual(48);
  expect(await page.evaluate(() => globalThis.document.documentElement.scrollWidth)).toBeLessThanOrEqual(393);
  await page.getByTestId("menu-backdrop").click({ position: { x: 5, y: map.height - 10 } }); // toccando fuori si chiude
  await expect(menu(page)).toHaveCount(0);
  await choose(page, 201, "Apri la comanda");
  await expect(page.getByRole("tab", { name: "Antipasti" })).toBeVisible();
});

// Un dito vero (il mouse sta fermo, un dito no): trema di `wobble` px attorno al punto.
async function holdWithFinger(page, n, wobble) {
  await table(page, n).hover(); // aspetta che la mappa sia ferma
  const box = await table(page, n).boundingBox();
  const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
  const cdp = await page.context().newCDPSession(page);
  const touch = (type, dx = 0) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x: x + dx, y: y + dx / 2 }] });
  await touch("touchStart");
  for (let i = 1; await menu(page).count() === 0 && i < 60; i += 1) { await touch("touchMove", wobble * Math.sin(i / 2)); await page.waitForTimeout(40); }
  await expect(menu(page)).toBeVisible();
  await touch("touchEnd");
}

test("con il dito che trema un po' la tendina si apre lo stesso, su un tavolo libero e su uno occupato, e nessun tavolo si sposta", async ({ page }) => {
  await seedOrder(party("Sala Dito"), { tables: [201], adults: 5 });
  await open(page);
  for (const n of [204, 201]) {
    await holdWithFinger(page, n, 10);
    await expect(menu(page)).toBeVisible(); // alzando il dito resta aperta
    await page.keyboard.press("Escape");
    await expect(menu(page)).toHaveCount(0);
  }
  expect((await savedDay())?.tables || {}).toEqual({});
});

test("se il telefono perde la fine di un tocco, il tocco dopo funziona", async ({ page }) => {
  await open(page);
  await page.getByTestId("floor-map").evaluate((map) => { // un dito appoggiato di cui non arriva mai il rilascio
    map.setPointerCapture = () => {};
    map.dispatchEvent(new globalThis.PointerEvent("pointerdown", { bubbles: true, pointerId: 99, pointerType: "touch", isPrimary: true, clientX: 5, clientY: 300 }));
    delete map.setPointerCapture;
  });
  await holdWithFinger(page, 204, 0);
});

// Più volte, in due prove: il motore di Safari tratteneva le risposte del server non sempre, ma quasi.
for (const turn of ["prima", "seconda"]) test(`su iPhone (Safari) la sala è pronta subito e la tendina si apre, senza che Safari selezioni il testo (${turn} prova)`, async ({ baseURL }) => {
  test.skip(!fs.existsSync(webkit.executablePath()), "Motore di Safari non installato: npx playwright install webkit");
  const browser = await webkit.launch();
  try {
    for (let i = 0; i < 2; i += 1) {
      const context = await browser.newContext({ ...devices["iPhone 15"], baseURL });
      const page = await context.newPage();
      await open(page);
      const box = await table(page, 204).boundingBox();
      const kept = await page.getByTestId("floor-map").evaluate((map, [x, y]) => {
        map.setPointerCapture = () => {}; // Playwright non sa tenere premuto un dito in Safari: gli eventi si imitano
        const at = globalThis.document.elementFromPoint(x, y);
        at.dispatchEvent(new globalThis.PointerEvent("pointerdown", { bubbles: true, pointerId: 7, pointerType: "touch", isPrimary: true, clientX: x, clientY: y }));
        return !at.dispatchEvent(new globalThis.Event("touchstart", { bubbles: true, cancelable: true }));
      }, [box.x + box.width / 2, box.y + box.height / 2]);
      expect(kept, "il tocco lungo resta alla piantina").toBe(true);
      await expect(menu(page)).toBeVisible();
      await context.close();
    }
  } finally { await browser.close(); }
});

test("«Cancella il tavolo»: vuoto sparisce subito e «Annulla» lo rimette; la prenotazione da cui veniva torna in attesa", async ({ page }) => {
  await book("Sala Greco", { adults: 5, tables: [204] });
  await open(page);
  await tap(page, 204);
  await menu(page).getByRole("button", { name: "Sono arrivati" }).click();
  await expect(page.getByRole("tab", { name: "Antipasti" })).toBeVisible();
  const [{ id }] = await ordersByName("Sala Greco");
  await page.getByRole("button", { name: "Tavoli" }).first().click();
  await choose(page, 204, "Cancella il tavolo");
  await expect(page.getByText("Tavolo 204 cancellato. Sala Greco torna in attesa.")).toBeVisible({ timeout: 15_000 });
  await expect(page.getByRole("alertdialog")).toHaveCount(0);
  expect(await ordersByName("Sala Greco")).toHaveLength(0);
  expect(await findReservationByName("Sala Greco")).toMatchObject({ status: "confirmed", orderId: null, tables: [204] });
  await expect(table(page, 204)).toHaveAccessibleName(/In arrivo/);
  await undo(page).click();
  await expect.poll(async () => (await ordersByName("Sala Greco")).map((o) => [o.id, o.status, o.tables])).toEqual([[id, "open", [204]]]);
  expect(await findReservationByName("Sala Greco")).toMatchObject({ status: "started", orderId: id });
});

test("«Cancella il tavolo» con dei piatti chiede conferma; se intanto un collega ne aggiunge uno, non si cancella", async ({ page }) => {
  const dish = (lineId) => ({ lineId, menuItemId: null, name: "Antipasto", price: "9,00", quantity: 2, notes: "", categoryName: "Antipasti" });
  const id = await seedOrder(party("Sala Russo"), { tables: [204], adults: 5, items: [dish("a")] });
  await open(page);
  const confirm = page.getByRole("alertdialog");
  await choose(page, 204, "Cancella il tavolo");
  await expect(confirm).toContainText("Cancellare il tavolo 204?");
  await expect(confirm).toContainText("Ha già 2 piatti in comanda");
  await confirm.getByRole("button", { name: "No, lascialo" }).click();
  await expect(confirm).toHaveCount(0);
  expect(await ordersByName("Sala Russo")).toHaveLength(1);

  await choose(page, 204, "Cancella il tavolo");
  await expect(confirm).toBeVisible();
  await updateDoc(doc(await waiterDb(), "orders", id), { items: [dish("a"), dish("b")] });
  await confirm.getByRole("button", { name: "Cancella il tavolo" }).click();
  await expect(page.getByRole("alert")).toContainText("Nel frattempo la comanda è cambiata");
  expect(await ordersByName("Sala Russo")).toHaveLength(1);

  await choose(page, 204, "Cancella il tavolo");
  await expect(confirm).toContainText("Ha già 4 piatti in comanda");
  await confirm.getByRole("button", { name: "Cancella il tavolo" }).click();
  await expect(page.getByText("Tavolo 204 cancellato. Avvisa la cucina.")).toBeVisible();
  await expect(table(page, 204)).toHaveAccessibleName(/libero/);
  expect(await ordersByName("Sala Russo")).toHaveLength(0);
});

test("«Cambia numero» dalla tendina: il tavolo e chi ci siede prendono il numero nuovo, solo per oggi; si annulla, e la sala standard rimette tutto", async ({ page }) => {
  const items = [{ lineId: "a", menuItemId: null, name: "Antipasto", price: "9,00", quantity: 2, notes: "", categoryName: "Antipasti" }];
  await seedOrder(party("Sala Russo"), { tables: [202], adults: 5, items });
  await open(page);
  const before = await table(page, 202).boundingBox();
  await choose(page, 202, "Cambia numero");
  const save = menu(page).getByRole("button", { name: "Salva" });
  await expect(save).toBeDisabled();
  const type = async (n) => { for (const d of String(n)) await menu(page).getByRole("button", { name: `Cifra ${d}` }).click(); };
  await type(202);
  await expect(menu(page).getByRole("alert")).toHaveText("È già il 202.");
  await menu(page).getByRole("button", { name: "Cancella numero" }).click();
  await type(30);
  expect((await save.boundingBox()).height).toBeGreaterThanOrEqual(48);
  await expect(save).toBeInViewport({ ratio: 1 });
  await save.click();
  await expect(table(page, 30)).toHaveAccessibleName(/^Tavolo 30, Sala Russo, 5 persone/);
  await expect(table(page, 202)).toHaveCount(0);
  await expect(page.getByRole("alert")).toContainText("Avvisa la cucina: sulle comande già stampate c'è il tavolo 202, ora è il 30.");
  await expect.poll(async () => (await ordersByName("Sala Russo"))[0].tables).toEqual([30]);
  const after = await table(page, 30).boundingBox();
  expect([Math.round(after.x), Math.round(after.y)]).toEqual([Math.round(before.x), Math.round(before.y)]);
  await expect(table(page, 201)).not.toHaveAccessibleName(/unito/); // la fila di sempre resta di tavoli separati
  expect((await savedRoom()).tables.map((t) => t.number)).not.toContain(30);

  await undo(page).click();
  await expect(table(page, 202)).toHaveAccessibleName(/Sala Russo/);
  await expect(table(page, 30)).toHaveCount(0);
  await expect.poll(async () => (await ordersByName("Sala Russo"))[0].tables).toEqual([202]);

  await choose(page, 202, "Cambia numero");
  await type(30);
  await save.click();
  await expect.poll(async () => (await ordersByName("Sala Russo"))[0].tables).toEqual([30]);
  await page.reload();
  await expect(table(page, 30)).toHaveAccessibleName(/Sala Russo/, { timeout: 10_000 });
  await page.getByRole("button", { name: "Altro", exact: true }).click();
  await expect(panel(page).getByText(/^Tolti per/)).toHaveCount(0); // il 202 ha cambiato numero, non è stato tolto
  await panel(page).getByRole("button", { name: "Sala standard" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Rimetti a posto" }).click();
  await expect(table(page, 202)).toHaveAccessibleName(/Sala Russo/);
  expect((await ordersByName("Sala Russo"))[0].tables).toEqual([202]);
});

test("«Togli dalla sala»: un tavolo libero sparisce solo per oggi, si annulla o si rimette da «Altro»", async ({ page }) => {
  await open(page);
  await choose(page, 206, "Togli dalla sala");
  await expect(table(page, 206)).toHaveCount(0);
  await expect(page.getByText("Tavolo 206 tolto dalla sala, solo per oggi.")).toBeVisible();
  await expect.poll(async () => (await savedDay())?.tables?.["206"]?.removed).toBe(true);
  expect((await savedRoom()).tables).toHaveLength(6); // la sala di ogni giorno non cambia
  await undo(page).click();
  await expect(table(page, 206)).toBeVisible();
  await choose(page, 206, "Togli dalla sala");
  await expect(table(page, 206)).toHaveCount(0);
  await page.reload();
  await expect(table(page, 204)).toBeVisible({ timeout: 10_000 });
  await expect(page.getByTestId("floor-map")).toHaveAttribute("aria-busy", "false");
  await expect(table(page, 206)).toHaveCount(0);
  await page.getByRole("button", { name: "Altro", exact: true }).click();
  await panel(page).getByRole("button", { name: /^Tavolo 206/ }).click();
  await expect(table(page, 206)).toBeVisible();
  await expect.poll(async () => (await savedDay())?.tables?.["206"]).toMatchObject({ x: 500, y: 200, removed: false });
});

const people = (page) => page.getByRole("button", { name: /^Persona\b/ });
// La persona numero `i` portata al lato corto di destra del tavolo (i tavoli di prova sono orizzontali).
async function toTheHead(page, i, n) {
  const box = await table(page, n).boundingBox();
  await page.mouse.move(...await center(people(page).nth(i)));
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2, box.y - 10, { steps: 4 });
  await page.mouse.move(box.x + box.width + 16, box.y + box.height / 2, { steps: 4 });
  await page.mouse.up();
}

test("le persone si trascinano dove siedono davvero: «Persone e sedie» ingrandisce il tavolo, una va a capotavola e resta lì; «Annulla» e «Come di solito»", async ({ page }) => {
  await book("Sala Moretti", { adults: 4, tables: [204] });
  await open(page);
  await tap(page, 204);
  const button = menu(page).getByRole("button", { name: "Persone e sedie" });
  expect((await button.boundingBox()).height).toBeGreaterThanOrEqual(48);
  await button.click();
  await expect(people(page)).toHaveCount(4);
  await expect.poll(async () => (await people(page).first().boundingBox()).width).toBeGreaterThan(34); // si prendono con un dito
  expect(await page.evaluate(() => globalThis.document.documentElement.scrollWidth)).toBeLessThanOrEqual(393);

  await toTheHead(page, 0, 204);
  await expect.poll(async () => (await savedDay())?.tables?.["204"]?.places).toContainEqual({ x: 224, y: 50 });
  const { x, y, places } = (await savedDay()).tables["204"];
  expect([x, y, places.length]).toEqual([60, 100, 4]); // il tavolo non si è mosso, le altre tre sono salvate dov'erano
  await seatedAt("Sala Moretti").toEqual([204]);
  // Il tavolo ingrandito non si sposta per sbaglio.
  await drag(page, 204, 100, 0, 1);
  expect((await savedDay()).tables["204"].x).toBe(60);

  await panel(page).getByRole("button", { name: "Annulla" }).click();
  await expect.poll(async () => (await savedDay())?.tables?.["204"]).toBeUndefined();
  await expect(panel(page).getByRole("button", { name: "Come di solito" })).toHaveCount(0);
  await toTheHead(page, 1, 204);
  await expect.poll(async () => (await savedDay())?.tables?.["204"]?.places?.length).toBe(4);
  // Resta anche riaprendo l'app, e da vicino si trascina direttamente.
  await panel(page).getByRole("button", { name: "Fine" }).click();
  await expect(people(page)).toHaveCount(0);
  await page.reload();
  await tap(page, 204);
  await menu(page).getByRole("button", { name: "Persone e sedie" }).click();
  await expect(people(page)).toHaveCount(4);
  await panel(page).getByRole("button", { name: "Come di solito" }).click();
  await expect.poll(async () => (await savedDay())?.tables?.["204"]?.places).toEqual([]);
  expect((await savedRoom()).tables.find((t) => t.number === 204).places).toEqual([]); // la sala di ogni giorno non cambia
});

// Un tocco su una sedia: il disegno non riceve i clic, li prende la mappa sotto.
const touch = async (page, locator) => page.touchscreen.tap(...await center(locator));
const chair = (page) => page.getByRole("button", { name: "Sedia vuota", exact: true });
const marksIn = (name) => expect.poll(async () => [...((await findReservationByName(name))?.guestMarks || [])].sort());

test("persone e sedie: si tocca una persona e si dice chi è (anche due cose insieme); «Annulla»; il segno passa alla comanda e resta", async ({ page }) => {
  await book("Sala Lombardi", { adults: 4, tables: [204] });
  await open(page);
  await choose(page, 204, "Persone e sedie");
  await expect(people(page)).toHaveCount(4);
  await touch(page, people(page).first());
  const who = panel(page).getByRole("group", { name: "Chi è" });
  const highchair = who.getByRole("button", { name: "Seggiolone" });
  expect((await highchair.boundingBox()).height).toBeGreaterThanOrEqual(48);
  expect(await page.evaluate(() => globalThis.document.documentElement.scrollWidth)).toBeLessThanOrEqual(393);
  await highchair.click();
  await expect(highchair).toHaveAttribute("aria-pressed", "true");
  await marksIn("Sala Lombardi").toEqual(["highchair"]);
  await who.getByRole("button", { name: "Vegetariano" }).click();
  await expect(page.getByRole("button", { name: "Persona, Seggiolone, Vegetariano" })).toHaveCount(1);
  await marksIn("Sala Lombardi").toEqual(["highchair+vegetarian"]);
  await panel(page).getByRole("button", { name: "Annulla" }).click();
  await marksIn("Sala Lombardi").toEqual(["highchair"]);
  await expect(page.getByRole("button", { name: "Persona, Seggiolone", exact: true })).toHaveCount(1);
  await panel(page).getByRole("button", { name: "Fine" }).click();
  // Il riassunto: nella tendina del tavolo e in «Altro».
  await tap(page, 204);
  await expect(menu(page)).toContainText("Seggiolone");
  await menu(page).getByRole("button", { name: "Chiudi" }).click();
  await page.getByRole("button", { name: "Altro", exact: true }).click();
  await expect(panel(page).getByRole("list", { name: "Tipi di ospite" })).toContainText(/1 Seggiolone\s*T204/);
  // Arrivano: la comanda aperta ha lo stesso segno, anche dopo un ricaricamento.
  await page.reload();
  await tap(page, 204);
  await menu(page).getByRole("button", { name: /^Sono arrivati/ }).click();
  await expect.poll(async () => (await ordersByName("Sala Lombardi"))[0]?.guestMarks).toEqual(["highchair"]);
});

test("persone e sedie: anche a un tavolo libero le sedie vuote si trascinano, si tolgono e si aggiungono, solo per oggi", async ({ page }) => {
  await installRoom(ROOM, { firstOfDay: true }); // il documento del giorno nasce qui
  await open(page);
  await choose(page, 204, "Persone e sedie");
  await expect(chair(page)).toHaveCount(6);
  await expect(people(page)).toHaveCount(0);
  const [from, box] = [await center(chair(page).first()), await table(page, 204).boundingBox()];
  await page.mouse.move(...from);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2, box.y - 10, { steps: 4 });
  await page.mouse.move(box.x + box.width + 16, box.y + box.height / 2, { steps: 4 });
  await page.mouse.up();
  const saved = async () => (await savedDay())?.tables?.["204"];
  await expect.poll(async () => (await saved())?.places).toContainEqual({ x: 224, y: 50, empty: true });
  expect((await saved()).fixed).toBe(true);
  await expect(chair(page)).toHaveCount(6);
  await touch(page, chair(page).first());
  await panel(page).getByRole("button", { name: "Togli questa sedia" }).click();
  await expect(chair(page)).toHaveCount(5);
  await expect.poll(async () => (await saved())?.places?.length).toBe(5);
  await panel(page).getByRole("button", { name: "Aggiungi una sedia" }).click();
  await expect(chair(page)).toHaveCount(6);
  await panel(page).getByRole("button", { name: "Annulla" }).click();
  await expect(chair(page)).toHaveCount(5);
  await panel(page).getByRole("button", { name: "Come di solito" }).click();
  await expect(chair(page)).toHaveCount(6);
  await expect.poll(async () => (await saved())?.fixed).toBe(false);
  expect((await savedRoom()).tables.find((t) => t.number === 204).places).toEqual([]); // la sala di ogni giorno non cambia
});

test("sposta le persone: se nel frattempo il gruppo se ne va si torna alla sala; un tavolo libero ha solo sedie vuote", async ({ page }) => {
  await book("Sala Fontana", { adults: 2, tables: [204] });
  await open(page);
  await hold(page, 205);
  await expect(menu(page).getByRole("button", { name: "Gira" })).toBeVisible();
  await menu(page).getByRole("button", { name: "Persone e sedie" }).click();
  await expect(chair(page)).toHaveCount(6);
  await expect(people(page)).toHaveCount(0);
  await panel(page).getByRole("button", { name: "Fine" }).click();
  await tap(page, 204);
  await menu(page).getByRole("button", { name: "Persone e sedie" }).click();
  await expect(people(page)).toHaveCount(2);
  await deleteTestReservationByName("Sala Fontana");
  await expect(people(page)).toHaveCount(0);
  // Un cameriere non cambia gli arredi, che valgono per ogni giorno.
  await page.getByRole("button", { name: "Altro", exact: true }).click();
  await expect(panel(page).getByRole("button", { name: "Aggiungi un arredo" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Bancone, arredo" })).toHaveCount(0);
});

const furniture = (page, name) => page.getByRole("button", { name: `${name}, arredo` });
const savedItem = async (name) => (await savedRoom()).furniture.find((f) => f.name === name);
async function dragItem(page, name, dxCm, dyCm, scale) {
  await furniture(page, name).hover(); // aspetta che la mappa sia ferma
  const box = await furniture(page, name).boundingBox();
  const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + (dxCm * scale) / 2, y + (dyCm * scale) / 2, { steps: 4 });
  await page.mouse.move(x + dxCm * scale, y + dyCm * scale, { steps: 4 });
  await page.mouse.up();
}

test("sul tavolo si legge tutto in un colpo d'occhio: numero, quante persone, nome, orario, bambini e celiaci", async ({ page }) => {
  await book("Sala Colpo Docchio", { adults: 13, children: 4, time: "13:00", tables: [201, 202, 203], guestMarks: ["celiac", "child", "celiac"] });
  await open(page);
  await page.getByRole("button", { name: "Pranzo", exact: true }).click();
  const map = page.getByTestId("floor-map");
  await expect(table(page, 201)).toHaveAccessibleName(/17 persone.*alle 13:00.*Bambino ×4, Celiaco ×2$/);
  for (const text of ["201", "17", "13:00", "4", "2"]) await expect(map.getByText(text, { exact: true })).toBeVisible();
  for (const [n, count] of [[201, 6], [202, 6], [203, 5]]) await expect(map.getByTestId(`people-at-${n}`)).toHaveText(String(count));
  await expect(map.getByText(/^Sala Colpo/)).toBeVisible();
  // Un tavolo basso e largo: numero e persone restano anche da lontano.
  expect(await page.evaluate(() => globalThis.document.documentElement.scrollWidth)).toBeLessThanOrEqual(393);
});

test("arredi dalla piantina (amministratore): l'albero si tocca, si sposta e si toglie; anche il bancone si muove e si gira", async ({ page }) => {
  await open(page, TEST_ADMIN);
  const scale = await scaleOf(page);
  // Per sbaglio non si muove: prima si tocca.
  await dragItem(page, "Albero", -100, 0, scale);
  expect((await savedItem("Albero")).x).toBe(500);
  await furniture(page, "Albero").tap();
  await expect(panel(page).getByRole("heading")).toHaveText("Albero");
  await expect(panel(page)).toContainText("140 × 140 cm");
  await dragItem(page, "Albero", -200, 0, scale);
  await expect.poll(async () => (await savedItem("Albero")).x).toBeLessThan(400);
  // Sopra un tavolo non ci va.
  const before = await savedItem("Albero");
  await dragItem(page, "Albero", 800 - before.x, 0, scale);
  await expect(panel(page).getByRole("alert")).toContainText("È rimasto dov'era");
  expect(await savedItem("Albero")).toEqual(before);

  await panel(page).getByRole("button", { name: "Togli" }).click();
  const confirm = page.getByRole("alertdialog");
  await expect(confirm).toContainText("ogni giorno");
  await confirm.getByRole("button", { name: "Annulla" }).click();
  await expect(furniture(page, "Albero")).toBeVisible();
  await panel(page).getByRole("button", { name: "Togli" }).click();
  await confirm.getByRole("button", { name: "Togli" }).click();
  await expect(furniture(page, "Albero")).toHaveCount(0);
  await expect.poll(() => savedItem("Albero")).toBeUndefined();
  await undo(page).click();
  await expect(furniture(page, "Albero")).toBeVisible();

  await furniture(page, "Bancone").tap();
  await dragItem(page, "Bancone", 100, 0, scale);
  await expect.poll(async () => (await savedItem("Bancone")).x).toBeGreaterThan(50);
  await panel(page).getByRole("button", { name: "Gira" }).click();
  await expect(panel(page).getByRole("alert")).toContainText("esce dalla sala"); // 300 cm in piedi, in fondo alla sala
  await dragItem(page, "Bancone", 100, -100, scale);
  await panel(page).getByRole("button", { name: "Gira" }).click();
  await expect.poll(() => savedItem("Bancone")).toMatchObject({ w: 140, h: 300 });
  // Scelto, si gira anche con due tocchi.
  await page.mouse.dblclick(...await center(furniture(page, "Bancone")));
  await expect.poll(() => savedItem("Bancone")).toMatchObject({ w: 300, h: 140 });
  expect((await savedRoom()).tables).toHaveLength(6); // i tavoli non si toccano
  expect(await savedDay()).toBeNull();
});

test("un mobile nuovo con le sue misure vere: niente si salva prima di «Aggiungi»; poi si modifica e resta dopo un ricaricamento", async ({ page }) => {
  await open(page, TEST_ADMIN);
  await page.getByRole("button", { name: "Altro", exact: true }).click();
  await panel(page).getByRole("button", { name: "Aggiungi un arredo" }).click();
  // «Aggiungi» si raggiunge senza scorrere.
  await expect(panel(page).getByRole("button", { name: "Aggiungi", exact: true })).toBeInViewport({ ratio: 1 });
  await panel(page).getByRole("textbox", { name: "Nome dell'arredo" }).fill("Credenza");
  await panel(page).getByRole("spinbutton", { name: "Larghezza (cm)" }).fill("160");
  await panel(page).getByRole("spinbutton", { name: "Profondità (cm)" }).fill("50");
  await panel(page).getByRole("spinbutton", { name: "Profondità (cm)" }).press("Enter");
  await expect(furniture(page, "Credenza")).toBeVisible(); // già sulla piantina, in scala
  expect(await savedItem("Credenza")).toBeUndefined();
  expect(await page.evaluate(() => globalThis.document.documentElement.scrollWidth)).toBeLessThanOrEqual(393);
  await panel(page).getByRole("button", { name: "Aggiungi", exact: true }).click();
  await expect.poll(() => savedItem("Credenza")).toMatchObject({ kind: "furniture", w: 160, h: 50 });

  await panel(page).getByRole("button", { name: "Modifica" }).click();
  await panel(page).getByRole("spinbutton", { name: "Larghezza (cm)" }).fill("5000");
  await panel(page).getByRole("button", { name: "Salva", exact: true }).click();
  await expect(panel(page).getByRole("alert")).toContainText("esce dalla sala");
  await panel(page).getByRole("spinbutton", { name: "Larghezza (cm)" }).fill("120");
  await panel(page).getByRole("button", { name: "Salva", exact: true }).click();
  await expect.poll(() => savedItem("Credenza")).toMatchObject({ w: 120, h: 50 });
  await page.reload();
  await expect(furniture(page, "Credenza")).toBeVisible({ timeout: 10_000 });
});

test("Impostazioni › Sala e tavoli: l'amministratore aggiunge un tavolo, ne cambia i posti e salva; senza salvare non cambia nulla", async ({ page }) => {
  await open(page, TEST_ADMIN);
  await navTo(page, "Menù");
  await page.getByRole("button", { name: /impostazioni/i }).first().click();
  await page.getByRole("button", { name: /^Sala e tavoli/ }).click();
  const editor = sheet(page, "Sala e tavoli");
  await editor.getByRole("button", { name: "Tavolo", exact: true }).click();
  await expect(editor.getByRole("button", { name: /^Tavolo 1,/ })).toBeVisible();
  await editor.getByRole("spinbutton", { name: "Numero del tavolo" }).fill("204");
  await editor.getByRole("spinbutton", { name: "Numero del tavolo" }).press("Enter");
  await expect(editor.getByRole("alert")).toContainText("Il tavolo 204 c'è già.");
  await editor.getByRole("button", { name: "Aumenta posti", exact: true }).click();
  expect((await savedRoom()).tables).toHaveLength(6);
  await editor.getByRole("button", { name: "Salva la sala" }).click();
  await expect(editor.getByText("Sala salvata.")).toBeVisible();
  expect((await savedRoom()).tables.find((t) => t.number === 1)).toMatchObject({ seats: 7, max: 8, w: 200, h: 100 });
  // Anche qui due tocchi girano, se c'è posto (il tavolo 1 è nell'angolo, contro il 204).
  const onMap = (n) => editor.getByRole("button", { name: new RegExp(`^Tavolo ${n},`) });
  await onMap(1).scrollIntoViewIfNeeded(); // la mappa sta sopra i campi, la pagina è scorsa in basso
  await page.mouse.dblclick(...await center(onMap(1)));
  await expect(editor.getByRole("alert")).toContainText("Girato non ci sta");
  await page.mouse.dblclick(...await center(onMap(205)));
  await editor.getByRole("button", { name: "Salva la sala" }).click();
  await expect.poll(async () => (await savedRoom()).tables.find((t) => t.number === 205)).toMatchObject({ w: 100, h: 200 });
  await onMap(1).click();
  await editor.getByRole("button", { name: "Togli il tavolo" }).click();
  await editor.getByRole("button", { name: "Impostazioni" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Esci" }).click();
  expect((await savedRoom()).tables).toHaveLength(7);
  expect(await page.evaluate(() => globalThis.document.documentElement.scrollWidth)).toBeLessThanOrEqual(393);
});

test("Impostazioni › Preparazioni: si aggiunge con un nome, si salva nel menù", async ({ page }) => {
  const restore = await setMenuFields({ preparations: [] });
  try {
    await open(page, TEST_ADMIN);
    await navTo(page, "Menù");
    await page.getByRole("button", { name: /impostazioni/i }).first().click();
    await page.getByRole("button", { name: /^Preparazioni/ }).click();
    const form = sheet(page, "Preparazioni");
    await form.getByRole("button", { name: "Aggiungi preparazione" }).click();
    await form.getByRole("button", { name: "Salva", exact: true }).click();
    await expect(form.getByRole("alert")).toContainText("deve avere un nome");
    await form.getByRole("textbox", { name: "Nome della preparazione" }).fill("Tagliere");
    for (let i = 0; i < 3; i += 1) await form.getByRole("button", { name: "Aumenta ogni quante persone" }).click();
    await expect(form.getByText("1 ogni 4 persone")).toBeVisible();
    await form.getByRole("button", { name: "Salva", exact: true }).click();
    await expect(form.getByText("Salvato.")).toBeVisible();
    await expect.poll(restore.read).toMatchObject({ preparations: [{ name: "Tagliere", adults: 1, children: 1, every: 4 }] });
  } finally { await restore(); }
});

test("Impostazioni › Tipi di ospite: un tipo nuovo con colore e disegno si salva e si usa sulla piantina", async ({ page }) => {
  const restore = await setMenuFields({ seatKinds: [{ id: "child", name: "Bambino", color: "blue", icon: "child" }] });
  try {
    await book("Sala Sposi", { adults: 2, tables: [204] });
    await open(page, TEST_ADMIN);
    await navTo(page, "Menù");
    await page.getByRole("button", { name: /impostazioni/i }).first().click();
    await page.getByRole("button", { name: /^Tipi di ospite/ }).click();
    const form = sheet(page, "Tipi di ospite");
    await form.getByRole("button", { name: "Aggiungi un tipo" }).click();
    await form.getByRole("button", { name: "Salva", exact: true }).click();
    await expect(form.getByRole("alert")).toContainText("deve avere un nome");
    const added = form.getByRole("group", { name: "Nuovo tipo" });
    await added.getByRole("button", { name: "Rosa" }).click();
    await added.getByRole("button", { name: "Cuore" }).click();
    expect((await added.getByRole("button", { name: "Cuore" }).boundingBox()).width).toBeGreaterThanOrEqual(48);
    await added.getByRole("textbox", { name: "Nome del tipo" }).fill("Sposi");
    expect(await page.evaluate(() => globalThis.document.documentElement.scrollWidth)).toBeLessThanOrEqual(393);
    await form.getByRole("button", { name: "Salva", exact: true }).click();
    await expect(form.getByText("Salvato.")).toBeVisible();
    await expect.poll(restore.read).toMatchObject({ seatKinds: [{ id: "child" }, { name: "Sposi", color: "pink", icon: "heart" }] });
    await page.goto("/?area=staff");
    await expect(page.getByTestId("floor-map")).toHaveAttribute("aria-busy", "false");
    await choose(page, 204, "Persone e sedie");
    await touch(page, people(page).first());
    await expect(panel(page).getByRole("group", { name: "Chi è" }).getByRole("button")).toHaveText(["Bambino", "Sposi"]);
  } finally { await restore(); }
});

test("Impostazioni › Tipi di ospite: quanti seggioloni ci sono; in «Altro» si legge quanti ne servono su quanti", async ({ page }) => {
  const restore = await setMenuFields({ seatKinds: [{ id: "highchair", name: "Seggiolone", color: "orange", icon: "highchair" }, { id: "celiac", name: "Celiaco", color: "yellow", icon: "celiac" }] });
  try {
    await book("Sala Seggioloni", { adults: 2, children: 2, tables: [204], guestMarks: ["highchair", "highchair"] });
    await open(page, TEST_ADMIN);
    await navTo(page, "Menù");
    await page.getByRole("button", { name: /impostazioni/i }).first().click();
    await page.getByRole("button", { name: /^Tipi di ospite/ }).click();
    const form = sheet(page, "Tipi di ospite");
    const more = form.getByRole("button", { name: /^Aumenta quanti ne avete/ });
    await expect(more).toHaveCount(1); // solo i seggioloni: i celiaci non si contano
    await more.click();
    await form.getByRole("button", { name: "Salva", exact: true }).click();
    await expect(form.getByText("Salvato.")).toBeVisible();
    await expect.poll(restore.read).toMatchObject({ seatKinds: [{ id: "highchair", stock: 1 }, { id: "celiac" }] });
    await page.goto("/?area=staff");
    await expect(page.getByTestId("floor-map")).toHaveAttribute("aria-busy", "false");
    await page.getByRole("button", { name: "Altro", exact: true }).click();
    await expect(panel(page).getByRole("list", { name: "Tipi di ospite" })).toContainText("2 di 1 Seggiolone");
    await expect(panel(page)).toContainText("Seggiolone: ne servono 2, ne avete 1.");
  } finally { await restore(); }
});

test("otto adulti a un tavolo stretto: «Unisci al» prende anche il vicino, e su ogni tavolo si legge quanti sono; «Annulla» lo ridà", async ({ page }) => {
  await installRoom(TIGHT_ROOM);
  await book("Sala Otto", { adults: 8, tables: [201] });
  await open(page);
  await expect(page.getByTestId("people-at-201")).toHaveCount(0); // un tavolo solo: il numero c'è già
  await hold(page, 201);
  const join = menu(page).getByRole("button", { name: "Unisci al 202" });
  expect((await join.boundingBox()).height).toBeGreaterThanOrEqual(48);
  await join.click();
  await seatedAt("Sala Otto").toEqual([201, 202]);
  await expect(page.getByTestId("people-at-201")).toHaveText("6"); // come le persone disegnate
  await expect(page.getByTestId("people-at-202")).toHaveText("2");
  await expect(table(page, 201)).toHaveAccessibleName(/Sala Otto, 8 persone.*2 tavoli uniti/);
  expect(await page.evaluate(() => globalThis.document.documentElement.scrollWidth)).toBeLessThanOrEqual(393);
  await undo(page).click();
  await seatedAt("Sala Otto").toEqual([201]);
  await expect(page.getByTestId("people-at-201")).toHaveCount(0);
});

test("tavolo torta: si segna dalla tendina, resta dopo un ricaricamento, non si apre ai clienti, e si toglie", async ({ page }) => {
  await open(page);
  await choose(page, 206, "Tavolo torta");
  await expect(table(page, 206)).toHaveAccessibleName("Tavolo 206, tavolo torta");
  await expect.poll(async () => (await savedDay())?.tables?.["206"]?.use).toBe("cake");
  await page.reload();
  await expect(table(page, 206)).toHaveAccessibleName("Tavolo 206, tavolo torta");
  await tap(page, 206); // un tocco non apre un tavolo: apre la sua tendina
  await expect(menu(page)).toContainText("Tavolo torta");
  await expect(menu(page).getByRole("button", { name: "Apri il tavolo" })).toHaveCount(0);
  await menu(page).getByRole("button", { name: "Non è più il tavolo torta" }).click();
  await expect(table(page, 206)).toHaveAccessibleName("Tavolo 206, libero, 2 posti");
  expect((await savedRoom()).tables.find((t) => t.number === 206).use).toBeUndefined(); // solo per quel giorno
});

const bench = (page, n) => page.getByRole("button", { name: n ? `Panca al tavolo ${n}` : "Panca staccata", exact: true });

test("panche: «Persone e sedie» le stacca, le aggancia e le mette da parte; «Altro» dice se le sedie bastano", async ({ page }) => {
  await installRoom(BENCH_ROOM);
  await book("Sala Panche", { adults: 6, tables: [204] });
  await book("Sala Sedie", { adults: 2, tables: [206] });
  await open(page);
  await page.getByRole("button", { name: "Altro", exact: true }).click();
  const needs = panel(page).getByRole("group", { name: "Sedie e panche" });
  await expect(needs).toHaveText("5 di 4 sedie per i clienti · 1 di 3 panche ai tavoli");
  await expect(panel(page)).toContainText("Manca 1 sedia: metti altre panche ai tavoli.");
  await page.reload();
  await choose(page, 204, "Persone e sedie");
  await expect(bench(page, 204)).toHaveCount(1);
  const add = panel(page).getByRole("button", { name: "Aggiungi una panca" });
  expect((await add.boundingBox()).height).toBeGreaterThanOrEqual(48);
  expect(await page.evaluate(() => globalThis.document.documentElement.scrollWidth)).toBeLessThanOrEqual(393);
  await add.click(); // quella da parte, dal lato dove ci sono solo sedie
  await expect(bench(page, 204)).toHaveCount(2);
  await expect.poll(async () => (await savedBenches()).p3).toMatchObject({ table: 204, y: 106, aside: false });
  await panel(page).getByRole("button", { name: "Metti da parte la panca" }).click();
  await expect(bench(page, 204)).toHaveCount(1);
  await expect.poll(async () => (await savedBenches()).p3).toMatchObject({ table: null, aside: true });
  await panel(page).getByRole("button", { name: "Annulla" }).click();
  await expect(bench(page, 204)).toHaveCount(2);
  await panel(page).getByRole("button", { name: "Fine" }).click();
  await page.getByRole("button", { name: "Altro", exact: true }).click();
  await expect(needs).toHaveText("2 di 4 sedie per i clienti · 2 di 3 panche ai tavoli");
  await expect(panel(page)).not.toContainText("Manca");
  expect((await savedRoom()).benches.find((b) => b.id === "p3").aside).toBe(true); // la sala di ogni giorno non cambia
});

test("panche: una staccata si trascina accanto a un tavolo e si aggancia; il tavolo spostato se la porta dietro", async ({ page }) => {
  await installRoom(BENCH_ROOM);
  await open(page);
  const scale = await scaleOf(page);
  const [x, y] = await center(bench(page));
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 100 * scale, y - 150 * scale, { steps: 4 });
  await page.mouse.move(x + (762 - 358) * scale, y + (500 - 590) * scale, { steps: 6 }); // a sinistra del 202
  await page.mouse.up();
  await expect.poll(async () => (await savedBenches()).p2).toMatchObject({ table: 202, x: -42, w: 36, h: 180 });
  const gap = async () => { const [b, t] = [await page.getByTestId("bench").nth(1).boundingBox(), await table(page, 202).boundingBox()]; return Math.round(t.x - b.x); };
  const before = await gap();
  await drag(page, 202, -150, 0, scale);
  await expect.poll(async () => (await savedDay())?.tables?.["202"]?.x).toBe(650);
  await expect.poll(async () => Math.abs((await gap()) - before)).toBeLessThanOrEqual(1);
});

test("Impostazioni › Sala e tavoli: si mettono le panche e si dice quante sedie ci sono", async ({ page }) => {
  await open(page, TEST_ADMIN);
  await navTo(page, "Menù");
  await page.getByRole("button", { name: /impostazioni/i }).first().click();
  await page.getByRole("button", { name: /^Sala e tavoli/ }).click();
  const editor = sheet(page, "Sala e tavoli");
  await editor.getByRole("spinbutton", { name: /^Sedie che avete/ }).fill("60");
  await editor.getByRole("spinbutton", { name: /^Sedie che avete/ }).press("Enter");
  const add = editor.getByRole("button", { name: "Panca", exact: true });
  await add.click();
  await expect(bench(editor)).toHaveCount(1);
  await editor.getByRole("button", { name: "Togli la panca" }).click();
  await expect(bench(editor)).toHaveCount(0);
  await editor.getByRole("button", { name: /^Tavolo 204,/ }).click();
  await expect(editor.getByRole("button", { name: /^Tavolo 204,/ })).toHaveAttribute("aria-pressed", "true"); // un attimo dopo: potrebbe essere un doppio tocco
  await add.click(); // con un tavolo scelto va lì
  await expect(bench(editor, 204)).toHaveCount(1);
  await editor.getByRole("button", { name: "Salva la sala" }).click();
  await expect(editor.getByText("Sala salvata.")).toBeVisible();
  const saved = await savedRoom();
  expect(saved.chairs).toBe(60);
  expect(saved.benches).toMatchObject([{ table: 204, w: 180, h: 36 }]);
});

test.describe("tablet in verticale", () => {
  test.use({ viewport: { width: 800, height: 1180 } });

  test("la mappa arriva fino alla barra in basso, con i dettagli a destra", async ({ page }) => {
    await open(page);
    const nav = await page.getByRole("navigation", { name: "Sezioni" }).boundingBox();
    const map = await page.getByTestId("floor-map").boundingBox();
    const panel = await page.getByRole("region", { name: "Dettagli della sala" }).boundingBox();
    expect(Math.abs(map.y + map.height - nav.y)).toBeLessThanOrEqual(2);
    expect(Math.abs(panel.y + panel.height - nav.y)).toBeLessThanOrEqual(2);
    expect(panel.x).toBeGreaterThanOrEqual(map.x + map.width - 1);
  });
});
