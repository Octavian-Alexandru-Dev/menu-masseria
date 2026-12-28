import { test, expect } from "@playwright/test";
import { TEST_ADMIN, TEST_WAITER } from "./test-env";
import { staffLogin } from "./helpers/staffLogin";
import { PHONE, navTo, sheet } from "./helpers/phone";
import { deleteTestReservationByName } from "./firestore-cleanup";
import { findReservationByName, seedReservation } from "./helpers/reservations";
import { deleteOrdersByName, installRoom, ordersByName, removeRoom, savedDay, savedRoom, seedOrder, setMenuFields, today } from "./helpers/roomPlan";
import { doc, updateDoc } from "firebase/firestore";
import { waiterDb } from "./helpers/emulatorApp.js";

// Tavoli › Piantina (FloorScreen.jsx), Sala e tavoli (RoomEditor.jsx),
// Preparazioni. Finché la sala è configurata ogni dispositivo mostra la
// piantina: per questo la spec ha una fase propria (tests/stages.js). Le regole
// in dettaglio sono in seating.spec.js, la cassa in till-sala.spec.js.
test.describe.configure({ mode: "default" }); // una alla volta: la sala è una sola per tutti
test.use(PHONE);

const names = [];
const party = (name) => { names.push(name); return name; };
// Senza orario: vale per il turno in corso, a qualunque ora girino i test.
const book = (name, options) => seedReservation(party(name), { time: "", date: today(), ...options });

test.beforeEach(async () => { await installRoom(); });
test.afterEach(async () => {
  for (const name of names.splice(0)) { await deleteOrdersByName(name); await deleteTestReservationByName(name); }
  await removeRoom();
});

const table = (page, n) => page.getByRole("button", { name: new RegExp(`^Tavolo ${n},`) });
const panel = (page) => page.getByRole("region", { name: "Dettagli della sala" });
const seatedAt = (name) => expect.poll(async () => (await findReservationByName(name))?.tables);

async function open(page, account = TEST_WAITER) {
  await page.goto("/?area=staff");
  await staffLogin(page, account);
  await expect(table(page, 204)).toBeVisible({ timeout: 10_000 });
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
  for (const name of ["Sposta", "Prospetto", "Nuovo tavolo", "Vedi l'elenco dei tavoli", "Ingrandisci la piantina"]) {
    expect((await page.getByRole("button", { name }).boundingBox()).height).toBeGreaterThanOrEqual(48);
  }
  await tap(page, 204);
  await expect(panel(page).getByRole("heading")).toHaveText("Tavolo 204 · Sala Greco");
  await page.getByRole("button", { name: "Vedi l'elenco dei tavoli" }).click();
  await expect(page.getByText(/^Tavoli aperti/)).toBeVisible();
  await page.reload();
  await expect(page.getByText(/^Tavoli aperti/)).toBeVisible({ timeout: 10_000 });
  await page.getByRole("button", { name: "Vedi la piantina" }).click();
  await expect(table(page, 204)).toBeVisible();
});

test("separare i tavoli di una prenotazione che non ci sta più: torna da assegnare e i tavoli si liberano; poi si riassegna con il consiglio", async ({ page }) => {
  await book("Sala Bianchi", { adults: 15, children: 2, tables: [201, 202, 203] });
  await open(page);
  await tap(page, 202);
  await expect(panel(page).getByRole("heading")).toHaveText("Tavoli 201 + 202 + 203 · Sala Bianchi");
  await panel(page).getByRole("button", { name: "Separa" }).click();
  await panel(page).getByRole("button", { name: /^Togli solo il 202/ }).click();
  const confirm = page.getByRole("alertdialog");
  await expect(confirm).toContainText("torna da assegnare");
  await confirm.getByRole("button", { name: "Annulla" }).click();
  await seatedAt("Sala Bianchi").toEqual([201, 202, 203]); // ripensarci non cambia nulla
  await panel(page).getByRole("button", { name: /^Togli solo il 202/ }).click();
  await confirm.getByRole("button", { name: "Separa" }).click();
  await expect(panel(page)).toContainText("Sala Bianchi è da assegnare.");
  await seatedAt("Sala Bianchi").toEqual([]);
  for (const n of [201, 202, 203]) await expect(table(page, n)).toHaveAccessibleName(/libero/);
  // Anche in Prenotazioni risulta senza tavolo.
  await navTo(page, "Prenotazioni");
  await page.getByRole("button", { name: /^Sala Bianchi/ }).click();
  await expect(sheet(page)).toContainText("da assegnare");
  await sheet(page).getByRole("button", { name: "Prenotazioni" }).click();
  await navTo(page, "Tavoli");

  await panel(page).getByRole("button", { name: /da (assegnare|sistemare)$/ }).click();
  await panel(page).getByRole("button", { name: /^Sala Bianchi/ }).click();
  await expect(page.getByRole("status", { name: "Tavoli scelti" })).toContainText("Tavoli 201 + 202 + 203");
  await panel(page).getByRole("button", { name: "Conferma", exact: true }).click();
  await seatedAt("Sala Bianchi").toEqual([201, 202, 203]);
});

test("se i posti che restano bastano, il gruppo resta e si libera solo il tavolo tolto", async ({ page }) => {
  await book("Sala Greco", { adults: 5, tables: [204, 205] });
  await open(page);
  await tap(page, 205);
  await expect(panel(page)).toContainText("sono lontani tra loro");
  await panel(page).getByRole("button", { name: "Separa" }).click();
  await panel(page).getByRole("button", { name: /^Togli solo il 205/ }).click();
  await seatedAt("Sala Greco").toEqual([204]);
  await expect(table(page, 205)).toHaveAccessibleName(/libero/);
});

test("chi è già seduto non resta mai senza tavolo; se cambia tavolo dopo l'invio si avvisa la cucina", async ({ page }) => {
  const items = [{ lineId: "a", menuItemId: null, name: "Antipasto", price: "9,00", quantity: 2, notes: "", categoryName: "Antipasti" }];
  await seedOrder(party("Sala Russo"), { tables: [201, 202], adults: 10, items });
  await open(page);
  await tap(page, 201);
  await panel(page).getByRole("button", { name: "Separa" }).click();
  await expect(panel(page).getByRole("button", { name: /da assegnare/ })).toHaveCount(0);
  await panel(page).getByRole("button", { name: /^Togli solo il 201/ }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Separa" }).click();
  await expect.poll(async () => (await ordersByName("Sala Russo"))[0].tables).toEqual([202]);
  await expect(panel(page)).toContainText("Avvisa la cucina");
  await expect(panel(page)).toContainText("Posti insufficienti: 10 persone, al massimo 7.");
  // Un tavolo con un'altra comanda aperta non si può prendere.
  await seedOrder(party("Sala Costa"), { tables: [206], adults: 2 });
  await expect(table(page, 206)).toHaveAccessibleName(/Sala Costa/);
  await panel(page).getByRole("button", { name: "Cambia tavolo" }).click();
  await tap(page, 206);
  await expect(panel(page)).toContainText("Il 206 è occupato da Sala Costa.");
  await expect(panel(page).getByRole("button", { name: /^Conferma/ })).toBeDisabled();
});

test("accostare un tavolo libero a un gruppo: si chiede se unirlo; avviando, la comanda è una sola per tutti i tavoli", async ({ page }) => {
  await book("Sala Greco", { adults: 9, tables: [204] });
  await open(page);
  const scale = await scaleOf(page);
  await page.getByRole("button", { name: "Sposta" }).click();
  await drag(page, 205, 5, -190, scale); // sotto al 204
  const ask = page.getByRole("alertdialog");
  await expect(ask).toContainText("Unire i tavoli 204 + 205?");
  await ask.getByRole("button", { name: "Unisci" }).click();
  await seatedAt("Sala Greco").toEqual([204, 205]);
  await expect.poll(async () => (await savedDay())?.tables?.["205"]).toMatchObject({ x: 60, y: 200 });
  expect((await savedRoom()).tables.find((t) => t.number === 205)).toMatchObject({ x: 60, y: 400 }); // la sala standard non cambia
  await panel(page).getByRole("button", { name: "Fine" }).click();
  await tap(page, 205);
  await panel(page).getByRole("button", { name: /^Avvia/ }).click();
  await expect(page.getByRole("heading", { name: "Tavoli 204 + 205" }).or(page.getByText("Tavoli 204 + 205").first())).toBeVisible();
  await expect.poll(async () => (await ordersByName("Sala Greco")).map((o) => o.tables)).toEqual([[204, 205]]);
});

test("modificando la prenotazione i tavoli uniti restano; scrivendo un altro numero ne resta uno solo", async ({ page }) => {
  await book("Sala Greco", { adults: 9, tables: [204, 205] });
  await open(page);
  await navTo(page, "Prenotazioni");
  await page.getByRole("button", { name: /^Sala Greco/ }).click();
  await expect(sheet(page)).toContainText("Tavoli 204 + 205");
  await sheet(page).getByRole("button", { name: "Modifica" }).click();
  await expect(sheet(page).getByRole("note")).toContainText("Tavoli uniti: 204 + 205");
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

test("«Solo vicini» e due gruppi diversi: nessuno viene unito", async ({ page }) => {
  await book("Sala Greco", { adults: 5, tables: [204] });
  await book("Sala Conti", { adults: 2, tables: [206] });
  await open(page);
  const scale = await scaleOf(page);
  await page.getByRole("button", { name: "Sposta" }).click();
  await drag(page, 205, 5, -190, scale);
  await page.getByRole("alertdialog").getByRole("button", { name: "Solo vicini" }).click();
  await drag(page, 206, -240, -100, scale); // accanto al 204
  await expect(panel(page)).toContainText("sono due gruppi diversi: i tavoli restano solo vicini");
  await expect(page.getByRole("alertdialog")).toHaveCount(0);
  await seatedAt("Sala Greco").toEqual([204]);
  await seatedAt("Sala Conti").toEqual([206]);
});

test("spostare: sopra un altro tavolo non si può; si annulla; la sala standard torna com'era senza toccare chi è assegnato", async ({ page }) => {
  await book("Sala Greco", { adults: 9, tables: [204, 205] });
  await open(page);
  const scale = await scaleOf(page);
  // Senza «Sposta» un dito muove la vista, mai i tavoli.
  await drag(page, 206, 0, 100, scale);
  expect(await savedDay()).toBeNull();
  await page.getByRole("button", { name: "Tutta la sala" }).or(page.getByRole("button", { name: "Sposta" })).first().click();
  if (await page.getByRole("button", { name: "Sposta" }).isVisible()) await page.getByRole("button", { name: "Sposta" }).click();
  await drag(page, 206, 340, 60, scale); // sul 201
  await expect(panel(page)).toContainText("Qui non ci sta");
  expect(await savedDay()).toBeNull();
  await drag(page, 206, 0, 150, scale);
  await expect.poll(async () => (await savedDay())?.tables?.["206"]?.y).toBeGreaterThan(300);
  await panel(page).getByRole("button", { name: "Annulla" }).click();
  await expect.poll(async () => (await savedDay())?.tables?.["206"]).toBeUndefined();
  await drag(page, 206, 0, 150, scale);
  await expect.poll(async () => (await savedDay())?.tables?.["206"]?.y).toBeGreaterThan(300);
  await panel(page).getByRole("button", { name: "Fine" }).click();
  await panel(page).getByRole("button", { name: "Sposta" }).click();
  await panel(page).getByRole("button", { name: "Sala standard" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Rimetti a posto" }).click();
  await expect.poll(savedDay).toBeNull();
  await seatedAt("Sala Greco").toEqual([204, 205]);
});

test("mentre si assegna, un collega annulla la prenotazione: si esce con un avviso e non si scrive nulla", async ({ page }) => {
  await book("Sala Ferrari", { adults: 4 });
  await open(page);
  await tap(page, 204);
  await panel(page).getByRole("button", { name: /^Sala Ferrari/ }).click();
  await expect(page.getByRole("status", { name: "Tavoli scelti" })).toContainText("Tavolo 204");
  const r = await findReservationByName("Sala Ferrari");
  await updateDoc(doc(await waiterDb(), "reservations", r.id), { status: "cancelled" });
  await expect(panel(page)).toContainText("Nel frattempo è cambiato qualcosa");
  expect((await findReservationByName("Sala Ferrari")).tableNumber).toBeNull();
});

test("«Avvia» premuto insieme su due telefoni apre una comanda sola; se il tavolo è occupato si sceglie un altro numero", async ({ page, browser }) => {
  test.setTimeout(60_000);
  await book("Sala Greco", { adults: 5, tables: [204] });
  const other = await (await browser.newContext(PHONE)).newPage();
  await Promise.all([open(page), open(other)]);
  await Promise.all([tap(page, 204), tap(other, 204)]);
  await Promise.all([page, other].map((p) => panel(p).getByRole("button", { name: /^Avvia/ }).click()));
  for (const p of [page, other]) await expect(p.getByRole("button", { name: "Tavoli" }).first()).toBeVisible();
  await expect.poll(async () => (await findReservationByName("Sala Greco")).status).toBe("started");
  expect(await ordersByName("Sala Greco")).toHaveLength(1);
  await other.context().close();

  await book("Sala Conti", { adults: 4, tables: [204] });
  await page.goto("/?area=staff");
  await tap(page, 204);
  await expect(panel(page)).toContainText("Poi: Sala Conti");
  await page.getByRole("button", { name: "Vedi l'elenco dei tavoli" }).click();
  await page.getByRole("button", { name: "Avvia prenotazione di Sala Conti" }).click();
  await expect(sheet(page).getByRole("alert")).toContainText("Il tavolo 204 è già aperto.");
  await expect(sheet(page).getByRole("button", { name: "Apri comanda" })).toBeDisabled();
  await sheet(page).getByRole("spinbutton", { name: "Numero tavolo" }).fill("205");
  await sheet(page).getByRole("button", { name: "Apri comanda" }).click();
  await expect.poll(async () => (await ordersByName("Sala Conti")).map((o) => o.tables)).toEqual([[205]]);
});

const addAdults = async (scope, n) => { for (let i = 0; i < n; i += 1) await scope.getByRole("button", { name: "Aumenta adulti" }).click(); };

test("nuovo tavolo per 15: dal numero si passa alla piantina con i tavoli consigliati, si cambiano e si spostano, confermando si salva e poi si ordina", async ({ page }) => {
  const name = party("Sala Quindici");
  await open(page);
  await page.getByRole("button", { name: "Nuovo tavolo" }).click();
  const form = page.getByRole("dialog", { name: "Nuovo tavolo" });
  await form.getByRole("spinbutton", { name: "Numero tavolo" }).fill("204");
  await addAdults(form, 7);
  await expect(form.getByRole("button", { name: "Apri tavolo 204" })).toBeVisible(); // in 7 ci stanno
  await addAdults(form, 8);
  await form.getByPlaceholder(/Famiglia Rossi/).fill(name);
  await expect(form.getByText("Sono 15 persone e al 204 ce ne stanno al massimo 7: aggiungi altri tavoli.")).toBeVisible();
  await form.getByRole("button", { name: "Scegli i tavoli" }).click();

  await expect(panel(page).getByRole("heading")).toHaveText(`Dove siede ${name}?`);
  const chosen = page.getByRole("status", { name: "Tavoli scelti" });
  await expect(chosen).toContainText(/Tavoli 204 \+ 205/);
  await page.screenshot({ path: test.info().outputPath("scelta.png") });
  // «Indietro» non fa perdere quello che si è scritto.
  await panel(page).getByRole("button", { name: "Indietro" }).click();
  await expect(form.getByPlaceholder(/Famiglia Rossi/)).toHaveValue(name);
  await expect(form.getByText(/Sono 15 persone/)).toBeVisible();
  await form.getByRole("button", { name: "Scegli i tavoli" }).click();
  await expect(chosen).toContainText(/204 \+ 205/);

  // Come preferisce chi serve: via tutti, dentro i tre della fila di destra.
  const [suggested] = [(await chosen.textContent()).match(/\d{3}/g).map(Number)];
  for (const n of suggested) await tap(page, n);
  await expect(chosen).toHaveText("Nessun tavolo scelto");
  await expect(panel(page).getByRole("button", { name: /^Conferma/ })).toBeDisabled();
  await tap(page, 201);
  await tap(page, 202);
  await expect(panel(page).getByRole("alert")).toContainText("al massimo 14");
  await tap(page, 203);
  // Spostare un tavolo e tornare: la scelta resta.
  await panel(page).getByRole("button", { name: "Sposta i tavoli" }).click();
  await tap(page, 206);
  await panel(page).getByRole("button", { name: "Gira" }).click();
  await panel(page).getByRole("button", { name: "Fine" }).click();
  await expect(chosen).toContainText("Tavoli 201 + 202 + 203");
  expect(await ordersByName(name)).toHaveLength(0); // niente salvato prima di confermare
  await panel(page).getByRole("button", { name: "Conferma", exact: true }).click();

  await expect(panel(page).getByRole("heading")).toHaveText(`Tavoli 201 + 202 + 203 · ${name}`);
  await expect(panel(page)).toContainText("salvato");
  const [order] = await ordersByName(name);
  expect(order).toMatchObject({ tableNumber: 201, tables: [201, 202, 203], covers: { adults: 15, children: 0 }, status: "open" });
  await panel(page).getByRole("button", { name: "Apri la comanda" }).click();
  await expect(page.getByRole("tab", { name: "Antipasti" })).toBeVisible();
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
  await panel(page).getByRole("button", { name: "Conferma", exact: true }).click();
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
  await page.getByRole("dialog", { name: /Avvia Sala Comunione/ }).getByRole("button", { name: "Scegli i tavoli" }).click();
  await expect(panel(page).getByRole("heading")).toHaveText("Dove siede Sala Comunione?");
  await panel(page).getByRole("button", { name: "Conferma", exact: true }).click();
  await expect(panel(page).getByRole("button", { name: "Apri la comanda" })).toBeVisible();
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
  await expect(panel(page).getByRole("button", { name: "Nuovo tavolo" })).toHaveCount(0);
  await page.getByRole("button", { name: "Giorno dopo" }).click();
  await expect(page.getByLabel("Giorno della piantina")).not.toHaveText("Oggi");
});

test("prospetto: totali delle persone incluse, chi è senza tavolo, e un gruppo tolto non si conta", async ({ page }) => {
  const restore = await setMenuFields({ preparations: [{ id: "r", name: "Ricottina", adults: 1, children: 0, every: 1 }, { id: "t", name: "Tagliere", adults: 1, children: 1, every: 4 }] });
  try {
    await book("Sala Greco", { adults: 5, tables: [204], notes: "1 celiaco" });
    await book("Sala Ferrari", { adults: 3, children: 1 });
    await open(page);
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

test("panche o sedie dalla piantina: per un tavolo e per tutti, solo per quel giorno; si annulla", async ({ page }) => {
  await open(page);
  await page.getByRole("button", { name: "Sposta" }).click();
  await tap(page, 204);
  const one = panel(page).getByRole("group", { name: "Sedute", exact: true });
  await expect(one.getByRole("button", { name: "Panche" })).toHaveAttribute("aria-pressed", "true");
  expect((await one.getByRole("button", { name: "Sedie" }).boundingBox()).height).toBeGreaterThanOrEqual(48);
  await one.getByRole("button", { name: "Sedie" }).click();
  await expect(one.getByRole("button", { name: "Sedie" })).toHaveAttribute("aria-pressed", "true");
  await expect.poll(async () => (await savedDay())?.tables?.["204"]?.sides).toBe("cc");
  await panel(page).getByRole("button", { name: "Annulla" }).click();
  await expect.poll(async () => (await savedDay())?.tables?.["204"]).toBeUndefined();
  await expect(panel(page).getByRole("switch")).toHaveCount(0); // le panche non si staccano più dal tavolo

  await panel(page).getByRole("button", { name: "Fine" }).click();
  await page.getByRole("button", { name: "Sposta" }).click();
  const all = panel(page).getByRole("group", { name: "Sedute di tutti i tavoli" });
  await all.getByRole("button", { name: "Sedie" }).click();
  await expect.poll(async () => Object.values((await savedDay())?.tables || {}).map((x) => x.sides)).toEqual(["cc", "cc", "cc", "cc", "cc"]); // il 206 le aveva già
  await all.getByRole("button", { name: "Miste" }).click();
  await expect.poll(async () => (await savedDay()).tables["205"].sides).toBe("bc");
  expect((await savedRoom()).tables.find((x) => x.number === 204).sides).toBe("bb");
  // Un cameriere non cambia gli arredi, che valgono per ogni giorno.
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

test("arredi dalla piantina (amministratore): l'albero si tocca, si sposta e si toglie; anche il bancone si muove e si gira", async ({ page }) => {
  await open(page, TEST_ADMIN);
  const scale = await scaleOf(page);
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
  await panel(page).getByRole("button", { name: "Annulla" }).click();
  await expect(furniture(page, "Albero")).toBeVisible();

  await furniture(page, "Bancone").tap();
  await dragItem(page, "Bancone", 100, 0, scale);
  await expect.poll(async () => (await savedItem("Bancone")).x).toBeGreaterThan(50);
  await panel(page).getByRole("button", { name: "Gira" }).click();
  await expect(panel(page).getByRole("alert")).toContainText("esce dalla sala"); // 300 cm in piedi, in fondo alla sala
  await dragItem(page, "Bancone", 100, -100, scale);
  await panel(page).getByRole("button", { name: "Gira" }).click();
  await expect.poll(() => savedItem("Bancone")).toMatchObject({ w: 140, h: 300 });
  expect((await savedRoom()).tables).toHaveLength(6); // i tavoli non si toccano
  expect(await savedDay()).toBeNull();
});

test("un mobile nuovo con le sue misure vere: niente si salva prima di «Aggiungi»; poi si modifica e resta dopo un ricaricamento", async ({ page }) => {
  await open(page, TEST_ADMIN);
  await page.getByRole("button", { name: "Sposta" }).click();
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
