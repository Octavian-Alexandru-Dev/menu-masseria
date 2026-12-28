import { test, expect } from "@playwright/test";
import { TEST_ADMIN } from "./test-env";
import { staffLogin } from "./helpers/staffLogin";
import { PHONE, navTo, sheet } from "./helpers/phone";
import { clearAutoPrints, getPrintSchedules, getPrinters, printJobsOfType } from "./helpers/printJobs";
import { daysText, nextRun, runDue } from "../src/core/printTimes.js";
import { newSchedule, normalizeSchedules, parseSchedule, parseTasks, scheduleText } from "../src/core/printSchedules.js";
import { isLocalAddress, normalizePrinters, parsePrinter, printerFor, printsAtTill, withPrinter } from "../src/core/printers.js";
import { REPORTS, reportByKey } from "../src/core/dailyReports.js";
import { buildMonthPayload, drawMonth, monthRange } from "../src/core/monthPrint.js";
import { normalizePlan } from "../src/core/floorPlan.js";
import { buildReportTickets, RECEIPT_COLUMNS } from "../src/escpos.js";
import { ROOM } from "./helpers/roomPlan";

// Stampe automatiche e stampanti (docs/stampa-scontrini.md §2.3): quando
// partono, cosa c'è sui fogli, dove escono, e le due pagine delle impostazioni
// dal telefono. La stampa vera dalla cassa è in till-sala.spec.js.
const at = (d, h, m = 0) => new Date(2026, 11, d, h, m); // dicembre 2026; 28 = lunedì

test.describe("Quando partono", () => {
  const every = { enabled: true, days: [0, 1, 2, 3, 4, 5, 6], time: "10:00" };

  test("all'ora scelta o appena la cassa si accende; un'ora già passata quando la si sceglie vale da domani", () => {
    expect(runDue(every, at(28, 9, 59))).toBe(false);
    expect(runDue(every, at(28, 10))).toBe(true);
    expect(runDue(every, at(28, 18))).toBe(true);
    expect(runDue({ ...every, enabled: false }, at(28, 10))).toBe(false);
    expect(runDue({ ...every, days: [2] }, at(28, 10))).toBe(false);
    const chosenAt3pm = { ...every, since: at(28, 15).getTime() };
    expect(runDue(chosenAt3pm, at(28, 15, 1))).toBe(false);
    expect(nextRun(chosenAt3pm, at(28, 15, 1))).toEqual(at(29, 10));
    expect(runDue(chosenAt3pm, at(29, 10))).toBe(true);
  });

  test("«da quando» cambia solo se cambiano giorni, ora o accensione", () => {
    const { value: saved } = parseSchedule(newSchedule("a"), null, 1000);
    expect(saved.since).toBe(1000);
    expect(parseSchedule({ ...saved, name: "Altro", reports: ["room"] }, saved, 2000).value.since).toBe(1000);
    expect(parseSchedule({ ...saved, time: "11:00" }, saved, 2000).value.since).toBe(2000);
    expect(parseSchedule({ ...saved, enabled: false }, saved, 2000).value.since).toBe(2000);
  });

  test("cosa manca, e testi", () => {
    const base = newSchedule("a");
    expect(parseSchedule({ ...base, name: " " }).error).toContain("nome");
    expect(parseSchedule({ ...base, days: [] }).error).toContain("giorno");
    expect(parseSchedule({ ...base, reports: [] }).error).toContain("cosa da stampare");
    expect(parseSchedule({ ...base, reports: ["tasks"] }).error).toContain("cose da fare");
    expect(parseTasks("- Camino\n\n• Bagni ")).toEqual(["Camino", "Bagni"]);
    expect(scheduleText(base)).toBe("10:00, ogni giorno · Prenotazioni del giorno, Calendario del mese");
    expect(daysText([2, 3, 4, 5, 6, 0])).toBe("ogni giorno tranne lun");
    expect(daysText([5, 6])).toBe("ven, sab");
    // Dati rovinati: si tiene quello che si capisce.
    expect(normalizeSchedules({ schedules: [null, { id: "x", time: "99:00" }, { id: "y", time: "09:00", reports: ["room", "boh"], days: [1, 9] }] }))
      .toEqual([{ id: "y", name: "Stampa", enabled: false, days: [1], time: "09:00", reports: ["room"], tasks: [], printerId: "", since: 0 }]);
  });
});

test.describe("Dove escono", () => {
  const kitchen = { id: "k", name: "Cucina", host: "192.168.1.50", port: 9100, prints: ["kitchen"] };

  test("ogni tipo di stampa ha una stampante sola; quello che nessuna ha scelto esce alla cassa", () => {
    expect(printerFor([kitchen], { type: "kitchen" })).toEqual(kitchen);
    expect(printerFor([kitchen], { type: "receipt" })).toBeNull();
    expect(printerFor([kitchen], { type: "report", printerId: "k" })).toEqual(kitchen);
    expect(printerFor([kitchen], { type: "report", printerId: "tolta" })).toBeNull();
    const bar = { id: "b", name: "Bar", host: "192.168.1.51", port: 9100, prints: ["kitchen", "receipt"] };
    expect(withPrinter([kitchen], bar).map((p) => p.prints)).toEqual([[], ["kitchen", "receipt"]]);
    expect(printsAtTill([kitchen]).map((k) => k.key)).not.toContain("kitchen");
  });

  test("solo indirizzi della rete del locale, nomi e indirizzi diversi", () => {
    for (const ok of ["192.168.1.50", "10.0.0.4", "172.20.1.1"]) expect(isLocalAddress(ok)).toBe(true);
    for (const no of ["8.8.8.8", "172.40.0.1", "stampante", "192.168.1", "192.168.1.999", "", null]) expect(isLocalAddress(no)).toBe(false);
    const other = { ...kitchen, id: "n" };
    expect(parsePrinter({ ...other, name: "" }).error).toContain("nome");
    expect(parsePrinter({ ...other, host: "8.8.8.8" }).error).toContain("Indirizzo non valido");
    expect(parsePrinter({ ...other, port: "0" }).error).toContain("Porta");
    expect(parsePrinter({ ...other, name: "cucina " }, [kitchen]).error).toContain("questo nome");
    expect(parsePrinter({ ...other, name: "Bar" }, [kitchen]).error).toContain("questo indirizzo");
    expect(parsePrinter({ ...kitchen, port: "9100" }, [kitchen])).toEqual({ error: null, value: kitchen });
    expect(normalizePrinters({ printers: [{ id: "x", name: "Fuori", host: "8.8.8.8" }, { ...kitchen, prints: ["kitchen", "boh"] }] })).toEqual([kitchen]);
  });
});

test.describe("I fogli", () => {
  const booking = (date, time, name, adults, fields = {}) => ({ id: `${date}${time}${name}`, date, time, name, covers: { adults, children: 0 }, status: "confirmed", tableNumber: null, notes: "", ...fields });
  const reservations = [
    booking("2026-12-28", "20:30", "Gallo", 6, { tableNumber: 206 }),
    booking("2026-12-28", "13:00", "Greco", 4, { covers: { adults: 4, children: 2 }, notes: "Un celiaco", tableNumber: 204, tables: [204, 205] }),
    booking("2026-12-28", "13:00", "Annullata", 9, { status: "cancelled" }),
    booking("2026-12-28", "", "Senza Ora", 3),
    booking("2026-12-05", "20:00", "Sagra", 112, { status: "started" }),
    booking("2027-01-02", "20:00", "Gennaio", 50),
  ];
  const plan = normalizePlan(ROOM);
  const menu = { preparations: [{ id: "t", name: "Tagliere", adults: 1, children: 1, every: 4 }] };
  const data = { reservations, orders: [], plan, floorDay: null, menu, cleaning: [] };
  const build = (key, now = at(28, 10), more = {}) => reportByKey(key).build({ ...data, ...more }, { now, tasks: ["Accendere il camino"] });

  test("prenotazioni del giorno: per turno e per ora, con persone, tavolo e note; le annullate no", () => {
    const [{ payload }] = build("bookings");
    expect(payload.total).toBe("15 persone");
    expect(payload.groups.map((g) => [g.name, g.count, g.rows.map((r) => r.text)])).toEqual([["Pranzo", 6, ["Greco"]], ["Cena", 6, ["Gallo"]], ["Senza orario", 3, ["Senza Ora"]]]);
    expect(payload.groups[0].rows[0]).toEqual({ head: "13:00", text: "Greco", notes: ["6 persone, 2 bambini, tavolo 204", "Un celiaco"] });
    expect(build("bookings", at(29, 10))[0].payload).toMatchObject({ groups: [], empty: "Nessuna prenotazione per oggi." });
  });

  test("calendario del mese: persone a pranzo e a cena giorno per giorno, oggi in evidenza, largo quanto la carta", () => {
    const [{ payload }] = build("month");
    expect(payload).toMatchObject({ title: "DICEMBRE 2026", today: 28, length: 31, firstColumn: 1, people: 127 });
    expect(payload.days).toEqual({ 5: { lunch: 0, dinner: 112, any: 0 }, 28: { lunch: 6, dinner: 6, any: 3 } });
    expect(monthRange(at(28, 10))).toEqual({ from: "2026-12-01", to: "2026-12-31" });
    expect(drawMonth(payload, 512).width).toBe(512);
    // Un mese che comincia di domenica prende sei settimane.
    const august = buildMonthPayload({ reservations: [], now: new Date(2027, 7, 10) });
    expect(august.firstColumn).toBe(6);
    expect(drawMonth(august, 512).height).toBeGreaterThan(drawMonth(payload, 512).height);
  });

  test("sala e preparazioni: un foglio per turno, solo quelli ancora da fare; senza prenotazioni lo dice", () => {
    expect(build("room").map((t) => [t.ticket, t.payload.serviceLabel, t.payload.people])).toEqual([["room", "Pranzo", 9], ["room", "Cena", 9]]);
    expect(build("room", at(28, 18)).map((t) => t.payload.serviceLabel)).toEqual(["Cena"]);
    expect(build("prospetto")[0].payload.preparations).toEqual([{ name: "Tagliere", total: 3 }]); // 6 + 3 persone, una ogni 4
    expect(build("room", at(29, 10))[0]).toMatchObject({ ticket: "list", payload: { empty: "Nessuna prenotazione per oggi." } });
    expect(build("room", at(28, 10), { plan: null })[0].payload.empty).toContain("Sala e tavoli");
    expect(build("prospetto", at(28, 10), { plan: null })[0].ticket).toBe("prospetto");
  });

  test("pulizie e cose da fare con la casella; già fatte segnate", () => {
    const cleaning = [{ label: "Chiusura", items: [{ title: "Pavimento cucina", status: "da-fare" }, { title: "Banco", status: "fatto" }] }];
    const text = (tickets) => String.fromCharCode(...buildReportTickets(tickets));
    const paper = text(build("cleaning", at(28, 10), { cleaning }));
    expect(paper).toContain("[ ] Pavimento cucina");
    expect(paper).toContain("[X] Banco");
    expect(text(build("tasks"))).toContain("[ ] Accendere il camino");
  });

  test("tutti i fogli insieme: uno scontrino per foglio, ognuno tagliato, nessuna riga più larga della carta", () => {
    const tickets = REPORTS.flatMap((r) => build(r.key));
    const bytes = buildReportTickets(tickets);
    const cuts = String.fromCharCode(...bytes.slice(-4));
    expect(cuts).toBe("\x1dVB\x00");
    expect(tickets).toHaveLength(8); // sala e preparazioni: pranzo e cena
    const [list] = build("bookings", at(28, 10), { reservations: [booking("2026-12-28", "13:00", "Un nome davvero molto lungo che non finisce mai e poi mai", 4)] });
    const lines = String.fromCharCode(...buildReportTickets([list])).replace(/\x1b[@]|\x1b[taE].|\x1d!.|\x1dVB./gs, "").split("\n"); // eslint-disable-line no-control-regex
    for (const l of lines) expect(l.length).toBeLessThanOrEqual(RECEIPT_COLUMNS);
  });
});

test.describe("Impostazioni dal telefono", () => {
  test.use(PHONE);
  test.describe.configure({ mode: "serial" }); // stessi documenti in config/

  test.beforeEach(() => clearAutoPrints());
  test.afterEach(() => clearAutoPrints());

  async function openPage(page, name, { login = true } = {}) {
    await page.goto("/?area=staff");
    if (login) await staffLogin(page, TEST_ADMIN);
    await navTo(page, "Menù");
    await page.getByRole("button", { name: "Impostazioni", exact: true }).click();
    await sheet(page, "Impostazioni del menù").getByRole("button", { name: new RegExp(`^${name}`) }).click();
    return sheet(page, name);
  }
  const noSideScroll = async (page) => expect(await page.evaluate(() => globalThis.document.documentElement.scrollWidth - globalThis.document.documentElement.clientWidth)).toBeLessThanOrEqual(0);

  test("una stampa nuova è già pronta (10:00, prenotazioni e calendario): si aggiungono le cose da fare, si salva, resta, si stampa subito, si toglie", async ({ page }) => {
    const list = await openPage(page, "Stampe automatiche");
    await expect(list.getByText("Nessuna stampa automatica.")).toBeVisible();
    await list.getByRole("button", { name: "Aggiungi stampa" }).click();
    const form = sheet(page, "Nuova stampa automatica");
    await expect(form.getByLabel("Ora", { exact: true })).toHaveText("10");
    for (const name of ["Prenotazioni del giorno", "Calendario del mese"]) await expect(form.getByRole("switch", { name })).toHaveAttribute("aria-checked", "true");
    await expect(form.getByRole("group", { name: "Su quale stampante" })).toHaveCount(0); // ce n'è una sola

    // Scelte le cose da fare senza scriverle: lo dice, non salva.
    await form.getByRole("switch", { name: "Cose da fare" }).click();
    await form.getByRole("button", { name: "Salva" }).click();
    await expect(form.getByRole("alert")).toContainText("Scrivi le cose da fare");
    expect(await getPrintSchedules()).toEqual([]);
    await form.getByLabel("Le cose da fare").fill("Accendere il camino\nControllare i bagni");
    await noSideScroll(page);
    expect((await form.getByRole("button", { name: "Salva" }).boundingBox()).height).toBeGreaterThanOrEqual(48);
    await form.getByRole("button", { name: "Salva" }).click();

    const saved = sheet(page, "Stampe del mattino");
    await expect(saved.getByText("Salvato.")).toBeVisible();
    await expect(saved.getByTestId("next-print")).toHaveText(/^Prossima stampa: \S+ \d+ \w+ alle 10:00$/);
    expect(await getPrintSchedules()).toEqual([expect.objectContaining({ name: "Stampe del mattino", enabled: true, time: "10:00", reports: ["bookings", "month", "tasks"], tasks: ["Accendere il camino", "Controllare i bagni"], printerId: "" })]);

    await saved.getByRole("button", { name: "Stampa ora" }).click();
    await expect.poll(async () => (await printJobsOfType("report")).map((j) => [j.auto, j.payload.reports])).toEqual([[false, ["bookings", "month", "tasks"]]]);

    // Ricaricando c'è ancora; si toglie con conferma.
    const again = await openPage(page, "Stampe automatiche", { login: false });
    await again.getByRole("button", { name: /^Stampe del mattino/ }).click();
    await sheet(page, "Stampe del mattino").getByRole("button", { name: "Togli" }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Togli" }).click();
    await expect(sheet(page, "Stampe automatiche").getByText("Nessuna stampa automatica.")).toBeVisible();
    expect(await getPrintSchedules()).toEqual([]);
  });

  test("una stampante in cucina: indirizzo sbagliato spiegato, le comande passano a lei, prova, e si può scegliere per le stampe automatiche", async ({ page }) => {
    const list = await openPage(page, "Stampanti");
    await expect(list.getByRole("group", { name: "Stampante della cassa" })).toContainText("Comande, Preconti");
    await list.getByRole("button", { name: "Aggiungi stampante" }).click();
    const form = sheet(page, "Nuova stampante");
    await expect(form.getByText(/apri questa pagina alla cassa/)).toBeVisible();
    await form.getByLabel("Nome della stampante").fill("Cucina");
    await form.getByLabel("Indirizzo nella rete").fill("8.8.8.8");
    await form.getByRole("group", { name: "Cosa esce da qui" }).getByRole("button", { name: "Comande" }).click();
    await form.getByRole("button", { name: "Salva" }).click();
    await expect(form.getByRole("alert")).toContainText("Indirizzo non valido");
    await form.getByLabel("Indirizzo nella rete").fill("192.168.1.50");
    await noSideScroll(page);
    await form.getByRole("button", { name: "Salva" }).click();
    const saved = sheet(page, "Cucina");
    await expect(saved.getByText("Salvato.")).toBeVisible();
    expect(await getPrinters()).toEqual([expect.objectContaining({ name: "Cucina", host: "192.168.1.50", port: 9100, prints: ["kitchen"] })]);
    const [{ id }] = await getPrinters();
    await saved.getByRole("button", { name: "Stampa di prova" }).click();
    await expect.poll(async () => (await printJobsOfType("test")).map((j) => j.printerId)).toEqual([id]);

    await saved.getByRole("button", { name: "Elenco" }).click();
    await expect(sheet(page, "Stampanti").getByRole("group", { name: "Stampante della cassa" })).not.toContainText("Comande");
    await expect(sheet(page, "Stampanti").getByRole("button", { name: /^Cucina/ })).toContainText("Comande · 192.168.1.50");

    const schedules = await openPage(page, "Stampe automatiche", { login: false });
    await schedules.getByRole("button", { name: "Aggiungi stampa" }).click();
    const schedule = sheet(page, "Nuova stampa automatica");
    await schedule.getByRole("group", { name: "Su quale stampante" }).getByRole("button", { name: "Cucina" }).click();
    await schedule.getByRole("button", { name: "Salva" }).click();
    await expect.poll(async () => (await getPrintSchedules()).map((s) => s.printerId)).toEqual([id]);
  });
});
