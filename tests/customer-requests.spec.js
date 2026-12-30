import { test, expect } from "./helpers/test.js";
import { TEST_ADMIN, TEST_WAITER } from "./test-env";
import { deleteTestReservationByName } from "./firestore-cleanup";
import { staffLogin } from "./helpers/staffLogin";
import { PHONE, navTo, sheet } from "./helpers/phone";
import { deleteRequestsByName, inDays, requestByName, savedAssistantConfig, seedRequest } from "./helpers/customerRequests";
import { findReservationByName, seedReservation } from "./helpers/reservations";
import { checkAvailability, closedReason, dayLoad, normalizeBookingRules } from "../src/core/availability.js";
import { describeAnswering, isAnswering, normalizeCustomerAssistant } from "../src/core/customerAssistant.js";
import { phoneDigits, requestProblems, requestReply, reservationsToCancel, sortRequests, whatsappLink } from "../src/core/customerRequests.js";
import { reservationSlots } from "../src/core/orderingOptions.js";

// L'assistente dei clienti (docs/canali-clienti.md): regole dei posti, quando
// risponde, le richieste in Prenotazioni e le sue impostazioni. La
// conversazione vera è provata in Automation-BOT (test/channels.test.js); gli
// strumenti in bot-contract.spec.js. La cassa è in till-sala.spec.js.
test.describe("Regole (logica)", () => {
  const slots = reservationSlots({});
  const now = { day: "2026-12-29", minutes: 10 * 60 };
  const book = (date, time, adults) => ({ date, time, status: "confirmed", covers: { adults, children: 0 } });
  const check = (more) => checkAvailability({ rules: {}, slots, reservations: [], date: "2027-01-02", time: "20:30", party: 4, now, ...more });

  test("c'è posto? limiti di coperti, chiusure, preavviso, gruppi grandi e orari vicini", () => {
    expect(check({}).status).toBe("free");
    expect(check({ party: 9 }).status).toBe("staff");
    const full = check({ rules: { maxCoversPerSlot: 10 }, reservations: [book("2027-01-02", "20:30", 8)] });
    expect(full).toMatchObject({ status: "full", alternatives: ["20:00", "20:15", "20:45"] });
    expect(check({ rules: { maxCoversPerService: 10 }, reservations: [book("2027-01-02", "21:30", 8)] })).toMatchObject({ status: "full" });
    // Pranzo e cena non si sommano; una prenotazione annullata non occupa.
    expect(check({ rules: { maxCoversPerService: 10 }, reservations: [book("2027-01-02", "13:00", 8), { ...book("2027-01-02", "20:30", 8), status: "cancelled" }] }).status).toBe("free");
    expect(check({ rules: { closedWeekdays: [6] } })).toMatchObject({ status: "closed", alternatives: [] });
    expect(check({ rules: { closures: [{ from: "2027-01-01", to: "2027-01-06", reason: "ferie" }] } }).reason).toContain("ferie");
    expect(check({ time: "17:00" })).toMatchObject({ status: "no_service" });
    expect(check({ date: "2026-12-28" }).status).toBe("too_soon");
    expect(check({ date: "2026-12-29", time: "20:30", now: { ...now, minutes: 19 * 60 } })).toMatchObject({ status: "too_soon" });
    expect(check({ date: "2027-06-01" }).status).toBe("too_far");
    expect(dayLoad([book("2027-01-02", "20:30", 3), book("2027-01-02", "21:00", 2)], "2027-01-02", "20:30")).toEqual({ reservations: 2, serviceCovers: 5, slotCovers: 3 });
    expect(closedReason(normalizeBookingRules({ closedWeekdays: [1] }), "2027-01-04")).toBe("giorno di chiusura");
  });

  test("spento finché non lo si accende; di notte passa la mezzanotte; i limiti di spesa non si tolgono", () => {
    const at = (h, m = 0) => ({ day: "2026-12-29", minutes: h * 60 + m });
    expect(isAnswering(normalizeCustomerAssistant(null), "whatsapp", at(22))).toBe(false);
    const on = normalizeCustomerAssistant({ enabled: true, channels: { whatsapp: true }, answer: { when: "off", from: "19:00", to: "10:00" }, limits: { messagesPerDay: 0, messagesPerContact: 9999 } });
    expect([at(22), at(3), at(12), at(10)].map((x) => isAnswering(on, "whatsapp", x))).toEqual([true, true, false, false]);
    expect(isAnswering(on, "phone", at(22))).toBe(false);
    expect(isAnswering({ ...on, rules: normalizeBookingRules({ closedWeekdays: [2] }) }, "whatsapp", at(12))).toBe(true); // martedì, chiusi
    expect(on.limits).toMatchObject({ messagesPerDay: 200, messagesPerContact: 100 });
    expect(describeAnswering(on)).toBe("Risponde su WhatsApp, dalle 19:00 alle 10:00 e nei giorni di chiusura.");
  });

  test("richieste: cosa manca, numeri di telefono, ordine, a quale prenotazione si riferisce una disdetta", () => {
    expect(requestProblems({ kind: "booking", name: "Rossi", phone: "12", date: "domani" })).toEqual(["Manca un numero di telefono valido.", "Manca l'orario.", "Manca quante persone sono.", "Manca il giorno."]);
    expect([phoneDigits("333 123 4567"), phoneDigits("+39 333 1234567"), phoneDigits("0044 20 7946 0000"), phoneDigits("boh")]).toEqual(["393331234567", "393331234567", "442079460000", ""]);
    expect(whatsappLink("333 1234567", "Ciao!")).toBe("https://wa.me/393331234567?text=Ciao!");
    const at = (ms) => ({ toMillis: () => ms });
    const sorted = sortRequests([{ id: "b", status: "new", createdAt: at(2) }, { id: "a", status: "new", createdAt: at(1) }, { id: "c", status: "done", createdAt: at(1) }, { id: "d", status: "accepted", createdAt: at(5) }]);
    expect([sorted.waiting.map((r) => r.id), sorted.handled.map((r) => r.id)]).toEqual([["a", "b"], ["d", "c"]]);
    const day = "2027-01-02";
    const list = [{ id: "1", date: day, time: "20:00", name: "Bianchi", phone: "", status: "confirmed" }, { id: "2", date: day, time: "21:00", name: "Mario Rossi", phone: "3331234567", status: "confirmed" }, { id: "3", date: day, name: "Rossi", status: "cancelled" }];
    expect(reservationsToCancel({ name: "rossi", phone: "+39 333 1234567", date: day }, list).map((x) => [x.reservation.id, x.likely])).toEqual([["2", true], ["1", false]]);
    expect(requestReply({ kind: "booking", status: "accepted", name: "Rossi", date: day, time: "20:30", covers: { adults: 4, children: 0 } }, "Trattoria")).toBe("Buongiorno Rossi, la prenotazione è confermata: sabato 2 gennaio alle 20:30, 4 adulti. Vi aspettiamo! — Trattoria");
    expect(requestReply({ kind: "message", status: "done", name: "Rossi" })).toBe("");
  });
});

test.describe("Dal telefono", () => {
  test.use(PHONE);
  const names = [];
  const newName = (label) => { const n = `${label} ${Date.now()}${Math.floor(Math.random() * 1000)}`; names.push(n); return n; };
  test.afterEach(async () => {
    for (const n of names.splice(0)) { await deleteRequestsByName(n); await deleteTestReservationByName(n); }
  });

  async function openRequests(page, account = TEST_WAITER) {
    await page.goto("/?area=staff");
    await staffLogin(page, account);
    await navTo(page, "Prenotazioni");
    await page.getByRole("button", { name: /^Richieste dei clienti/ }).click();
    await expect(page.getByRole("region", { name: "Richieste dei clienti" })).toBeVisible();
  }

  test("una richiesta: posti di quel giorno, accettata diventa una prenotazione, poi si avvisa il cliente", async ({ page }) => {
    const name = newName("Verdi");
    await seedRequest({ name, notes: "Un seggiolone", covers: { adults: 3, children: 1 } });
    await openRequests(page);
    await page.getByRole("button", { name: new RegExp(`^${name}, chiede un tavolo, Da vedere`) }).click();
    const detail = sheet(page, "Richiesta del cliente");
    await expect(detail).toContainText("Un seggiolone");
    await expect(detail.getByRole("group", { name: "Posti quel giorno" })).toContainText("Cena");
    const accept = detail.getByRole("button", { name: "Accetta la prenotazione" });
    expect((await accept.boundingBox()).height).toBeGreaterThanOrEqual(48);
    expect(await page.evaluate(() => globalThis.document.documentElement.scrollWidth - globalThis.document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    await accept.click();

    await expect(detail.getByText("Accettata", { exact: true })).toBeVisible();
    await expect.poll(() => findReservationByName(name)).toMatchObject({ status: "confirmed", date: inDays(20), time: "20:30", covers: { adults: 3, children: 1 }, notes: "Un seggiolone" });
    const tell = detail.getByRole("group", { name: "Avvisa il cliente" });
    await expect(tell).toContainText("la prenotazione è confermata");
    await expect(tell.getByRole("link", { name: "Scrivi dal mio WhatsApp" })).toHaveAttribute("href", /^https:\/\/wa\.me\/393331234567\?text=/);
    await expect(tell.getByRole("link", { name: "Chiama" })).toHaveAttribute("href", "tel:+393331234567");

    // L'assistente non risponde: si dice come fare lo stesso.
    await page.route("**/api/canali/rispondi", (route) => route.fulfill({ status: 503, json: { ok: false, error: { message: "WhatsApp non è collegato: scrivi dal tuo telefono." } } }));
    await tell.getByRole("button", { name: "Rispondi su WhatsApp" }).click();
    await expect(detail.getByRole("alert")).toContainText("WhatsApp non è collegato");

    await detail.getByRole("button", { name: "Vedi la prenotazione" }).click();
    await expect(sheet(page, "Dettaglio prenotazione")).toContainText(name);
  });

  test("rifiutata dopo la conferma; già decisa da un collega: lo dice e non cambia niente", async ({ page }) => {
    const name = newName("Neri");
    await seedRequest({ name });
    await openRequests(page);
    await page.getByRole("button", { name: new RegExp(`^${name}`) }).click();
    const detail = sheet(page, "Richiesta del cliente");
    await detail.getByRole("button", { name: "Rifiuta" }).click();
    const confirm = page.getByRole("alertdialog");
    await confirm.getByRole("button", { name: "Indietro" }).click();
    expect((await requestByName(name)).status).toBe("new");
    await detail.getByRole("button", { name: "Rifiuta" }).click();
    await confirm.getByRole("button", { name: "Rifiuta" }).click();
    await expect.poll(async () => (await requestByName(name)).status).toBe("refused");
    await expect(detail.getByRole("group", { name: "Avvisa il cliente" })).toContainText("non abbiamo posto");
    expect(await findReservationByName(name)).toBeNull();
    // Tra quelle già viste.
    await detail.getByRole("button", { name: "Richieste", exact: true }).click();
    await page.getByRole("button", { name: /già viste/ }).click();
    await expect(page.getByRole("button", { name: new RegExp(`^${name}, chiede un tavolo, Rifiutata`) })).toBeVisible();
  });

  test("una disdetta propone la prenotazione giusta e la annulla; un messaggio si segna come visto", async ({ page }) => {
    const name = newName("Gialli");
    const writer = newName("Messaggio");
    await seedReservation(name, { date: inDays(20), time: "20:30" });
    await seedRequest({ kind: "cancel", name, time: "" });
    await seedRequest({ kind: "message", name: writer, notes: "Avete perso un ombrello?", date: "", time: "" });
    await openRequests(page);
    await page.getByRole("button", { name: new RegExp(`^${name}, vuole disdire`) }).click();
    const detail = sheet(page, "Richiesta del cliente");
    await expect(detail.getByRole("button", { name: new RegExp(`${name}.*sembra questa`) })).toHaveAttribute("aria-pressed", "true");
    await detail.getByRole("button", { name: "Annulla la prenotazione" }).click();
    await expect.poll(async () => (await findReservationByName(name)).status).toBe("cancelled");
    await expect.poll(async () => (await requestByName(name)).status).toBe("accepted");
    await detail.getByRole("button", { name: "Richieste", exact: true }).click();

    await page.getByRole("button", { name: new RegExp(`^${writer}, ha lasciato un messaggio`) }).click();
    await expect(detail).toContainText("Avete perso un ombrello?");
    await detail.getByRole("button", { name: "Segna come vista" }).click();
    await expect.poll(async () => (await requestByName(writer)).status).toBe("done");
  });

  test("impostazioni: si accende e si salva con le sue regole; i collegamenti mancanti si vedono; la prova risponde", async ({ page }) => {
    await page.route("**/api/canali/stato", (route) => route.fulfill({ json: { ok: true, account: true, modello: false, canali: { whatsapp: false, phone: false } } }));
    let asked = null;
    await page.route("**/api/canali/prova", async (route) => {
      asked = route.request().postDataJSON();
      if (asked.messages.at(-1).content === "rotto") return route.fulfill({ status: 503, json: { ok: false, error: { message: "Riprova tra un minuto." } } });
      return route.fulfill({ json: { ok: true, reply: "Sono l'assistente automatico. Per quante persone?", richieste: 0 } });
    });
    await page.goto("/?area=staff");
    await staffLogin(page, TEST_ADMIN);
    await navTo(page, "Menù");
    await page.getByRole("button", { name: "Impostazioni", exact: true }).click();
    await sheet(page, "Impostazioni del menù").getByRole("button", { name: /^Assistente clienti/ }).click();
    const panel = sheet(page, "Assistente clienti");
    await expect(panel.getByRole("group", { name: "Collegamenti" })).toContainText("WhatsAppDa collegare");
    await expect(panel.getByRole("switch", { name: "Assistente acceso" })).toContainText("Spento: non risponde a nessuno.");
    const save = panel.getByRole("button", { name: "Salva" });
    await expect(save).toBeDisabled();

    await panel.getByRole("switch", { name: "Assistente acceso" }).click();
    await panel.getByRole("switch", { name: "WhatsApp" }).click();
    await expect(panel.getByRole("switch", { name: "Assistente acceso" })).toContainText("Risponde su WhatsApp, dalle 19:00 alle 10:00");
    await panel.getByLabel("Coperti allo stesso orario").fill("20");
    await panel.getByLabel("Cosa può dire ai clienti").fill("C'è il parcheggio.");
    await panel.getByRole("button", { name: "Aggiungi una chiusura" }).click();
    await save.click();
    await expect(panel.getByRole("alert")).toContainText("Una chiusura non ha il giorno");
    await panel.getByLabel("Chiusura 1: dal").fill("2027-08-10");
    await panel.getByLabel("Messaggi al giorno in tutto").fill("");
    await save.click();
    await expect(panel.getByText("Salvato.")).toBeVisible();
    expect(await savedAssistantConfig()).toMatchObject({
      enabled: true, channels: { whatsapp: true, phone: false }, info: "C'è il parcheggio.",
      rules: { maxCoversPerSlot: 20, closures: [{ from: "2027-08-10", to: "2027-08-10", reason: "" }] }, limits: { messagesPerDay: 200 },
    });
    expect(await page.evaluate(() => globalThis.document.documentElement.scrollWidth - globalThis.document.documentElement.clientWidth)).toBeLessThanOrEqual(0);

    await panel.getByRole("button", { name: "Provalo adesso" }).click();
    const chat = sheet(page, "Prova dell'assistente");
    await chat.getByLabel("Messaggio del cliente").fill("Avete posto sabato?");
    await chat.getByRole("button", { name: "Invia" }).click();
    await expect(chat.getByRole("log")).toContainText("Per quante persone?");
    expect(asked.tokens.menu).toBeTruthy();
    await chat.getByLabel("Messaggio del cliente").fill("rotto");
    await chat.getByRole("button", { name: "Invia" }).click();
    await expect(chat.getByRole("alert")).toContainText("Riprova tra un minuto.");
    await expect(chat.getByLabel("Messaggio del cliente")).toHaveValue("rotto"); // non si riscrive
  });
});
