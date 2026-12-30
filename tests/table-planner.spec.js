import { test, expect } from "./helpers/test.js";
import { ROOM } from "./helpers/roomPlan.js";
import { normalizePlan } from "../src/core/floorPlan.js";
import { bestTables, coursesOf, planBooking, reasonsText, shiftText, tableForBooking } from "../src/core/tablePlanner.js";
import { arrangeRoom } from "../src/core/roomArrangement.js";
import { planForDay, tableByNumber, isOneBlock } from "../src/core/floorPlan.js";
import { partiesOfDay, renumberTable } from "../src/core/seating.js";
import { buildReservation } from "../src/core/reservations.js";

// Il tavolo scelto da solo (src/core/tablePlanner.js): solo logica, senza
// browser. Nel modulo della prenotazione: floor-plan.spec.js e till-sala.spec.js;
// dall'assistente: bot-contract.spec.js.
// In pianta (ROOM): 201-202-203 accostati a destra, 204 e 205 separati a
// sinistra, 206 piccolo. La cucina è in basso a destra, sotto il 203.
const KITCHEN = { id: "cucina", kind: "kitchen", name: "Cucina", x: 750, y: 1010, w: 200, h: 80 };
const room = { ...ROOM, furniture: [...ROOM.furniture, KITCHEN] };
const plan = normalizePlan(room);
const noKitchen = normalizePlan(ROOM);
const group = (id, people, tables = [], { auto = true, time = "20:00", kind = "reservation" } = {}) => ({
  key: `${kind}:${id}`, kind, id, name: id, covers: { adults: people }, people, tables, time, notes: "", marks: [], doc: { tablesAuto: auto },
});
const pick = (people, parties = [], options) => bestTables(plan, parties, group("nuovo", people), options)?.tables;

test("il più piccolo che basta; a parità il più vicino alla cucina, senza rompere una fila se non serve", () => {
  expect(pick(2)).toEqual([206]);
  expect(pick(6)).toEqual([203]); // vicino alla cucina, e della fila restano 201 e 202 uniti
  expect(bestTables(noKitchen, [], group("nuovo", 6)).tables).toEqual([204]); // senza cucina conta tenere libera la fila
  expect(pick(2, [group("a", 2, [206])])).toEqual([203]);
});

test("un gruppo grande va dove i tavoli sono già accostati; se non bastano si accostano i più vicini; se non c'è posto, niente", () => {
  expect(pick(12)).toEqual([202, 203]);
  expect(pick(18)).toEqual([201, 202, 203]);
  // Anche senza la cucina disegnata: prima i tavoli già uniti, poi quelli da spostare.
  for (const people of [9, 12]) {
    const spot = bestTables(noKitchen, [], group("nuovo", people));
    expect(spot.tables).toEqual([201, 202]);
    expect(spot.reasons).toContain("sono già accostati: niente da spostare");
  }
  const row = group("fila", 18, [201, 202, 203]);
  expect(pick(12, [row])).toEqual([204, 205]);
  expect(bestTables(plan, [row], group("nuovo", 12)).reasons.join()).toContain("vanno accostati");
  expect(pick(60)).toBeUndefined();
  expect(pick(0)).toBeUndefined();
  expect(planBooking(null, [], group("nuovo", 2))).toBeNull();
});

test("non si sta stretti se c'è di meglio, ma piuttosto che lasciare fuori qualcuno sì", () => {
  const small = normalizePlan({ ...room, tables: room.tables.map((t) => (t.number === 206 ? { ...t, max: 3 } : t)) });
  expect(bestTables(small, [], group("nuovo", 3)).tables).toEqual([203]); // al 206 in tre si starebbe stretti
  const busy = [201, 202, 204, 205, 206].map((n) => group(String(n), 6, [n], { auto: false }));
  const tight = bestTables(plan, busy, group("nuovo", 7));
  expect(tight.tables).toEqual([203]);
  expect(tight.reasons[0]).toBe("6 posti comodi per 7: ci si stringe un po'");
});

test("chi arriva alla stessa ora sta vicino, così si serve in un giro solo", () => {
  const far = [group("Rossi", 6, [204], { auto: false })];
  const spot = bestTables(noKitchen, far, group("nuovo", 6));
  expect(spot.tables).toEqual([205]);
  expect(spot.reasons).toContain("vicino a Rossi, che arriva alla stessa ora: si servono in un giro solo");
  expect(bestTables(noKitchen, far, group("nuovo", 6, [], { time: "21:00" })).reasons.join()).not.toContain("Rossi");
});

test("ogni scelta ha i suoi motivi, in parole", () => {
  expect(bestTables(plan, [], group("nuovo", 2)).reasons).toEqual([
    "2 posti per 2: nessuno sprecato", "a circa 8 metri dalla cucina", "lascia libera la fila più lunga per un gruppo grande",
  ]);
  expect(reasonsText(bestTables(plan, [], group("nuovo", 12)).reasons)).toBe("12 posti per 12: nessuno sprecato; sono già accostati: niente da spostare; a circa 4 metri dalla cucina, il più vicino tra quelli adatti.");
  expect(reasonsText([])).toBe("");
});

test("per fare posto sposta solo chi aveva messo l'app, e solo se serve", () => {
  // Due persone nella fila da 18: senza spostarle, 18 persone non ci stanno accostate.
  const two = group("Neri", 2, [202]);
  const moved = planBooking(plan, [two], group("nuovo", 18));
  expect(moved.tables).toEqual([201, 202, 203]);
  expect(moved.shifts.map(shiftText)).toEqual(["Neri dal 202 al 206"]);
  // Scelto da una persona, o già seduto: non si tocca.
  for (const fixed of [group("Neri", 2, [202], { auto: false }), group("Neri", 2, [202], { kind: "order" })]) {
    const spot = planBooking(plan, [fixed], group("nuovo", 18));
    expect(spot.shifts).toEqual([]);
    expect(spot.tables).not.toContain(202);
  }
  // Un guadagno piccolo non basta a cambiare tavolo a qualcuno.
  expect(planBooking(plan, [group("Neri", 6, [202])], group("nuovo", 2)).shifts).toEqual([]);
});

test("dai documenti: solo il turno giusto, i tavoli tolti quel giorno no, le comande aperte solo se è adesso", () => {
  const booking = { id: null, name: "Nuovo", date: "2026-12-30", time: "20:00", covers: { adults: 2, children: 0 } };
  const now = { day: "2026-12-30", service: "dinner" };
  const ask = (more = {}, on = {}) => tableForBooking({ menu: {}, room, now, booking: { ...booking, ...on }, ...more });
  const reserved = (time, more = {}) => ({ id: "r1", name: "Verdi", date: "2026-12-30", time, status: "confirmed", covers: { adults: 2 }, tableNumber: 206, tables: [206], ...more });
  const open = { id: "o1", status: "open", tableName: "Seduti", covers: { adults: 2 }, tableNumber: 206, tables: [206], items: [] };
  expect(ask().tables).toEqual([206]);
  expect(ask({ reservations: [reserved("13:00")] }).tables).toEqual([206]); // è a pranzo
  expect(ask({ reservations: [reserved("21:00")] }).tables).not.toContain(206);
  expect(ask({ reservations: [reserved("21:00", { status: "cancelled" })] }).tables).toEqual([206]);
  expect(ask({ reservations: [reserved("21:00")] }, { id: "r1" }).tables).toEqual([206]); // è lei stessa
  expect(ask({ orders: [open] }).tables).not.toContain(206);
  expect(ask({ orders: [open], now: { day: "2026-12-30", service: "lunch" } }).tables).toEqual([206]);
  expect(ask({ dayDoc: { tables: { 206: { x: 500, y: 200, w: 100, h: 100, removed: true } } } }).tables).not.toContain(206);
  expect(ask({}, { time: "" }).status).toBe("no_time");
  expect(ask({}, { covers: { adults: 90 } })).toMatchObject({ status: "full", tables: [], shifts: [] });
  expect(ask({ room: null }).status).toBe("off");
  expect(ask({ menu: { tablePlanning: { auto: false } } }).status).toBe("off");
});

test("portate di solito: un numero sensato, altrimenti tre; più portate, più conta stare vicino alla cucina", () => {
  expect([undefined, 0, "x", 2.5, 99].map((courses) => coursesOf({ tablePlanning: { courses } }))).toEqual([3, 3, 3, 3, 3]);
  expect(coursesOf({ tablePlanning: { courses: 5 } })).toBe(5);
  expect(pick(2, [], { courses: 1 })).toEqual([206]);
  const seconds = (courses) => bestTables(plan, [], group("nuovo", 6), { courses }).seconds;
  expect(seconds(5)).toBeGreaterThan(seconds(2));
});

test("nella prenotazione resta scritto che l'ha scelto l'app, e perché; a mano no", () => {
  const base = { date: "2026-12-30", time: "20:00", name: "Rossi", covers: { adults: 2 }, createdByUid: "u", createdByName: "n" };
  expect(buildReservation({ ...base, tables: [206], tablesAuto: true, tablesWhy: "Perché sì." }, "t")).toMatchObject({ tableNumber: 206, tables: [206], tablesAuto: true, tablesWhy: "Perché sì." });
  expect(buildReservation({ ...base, tableNumber: 206 }, "t")).not.toHaveProperty("tablesAuto");
});

/* ---- numeri in fila e disposizione di tutto il turno (core/dayRoom.js, core/roomArrangement.js) ---- */
const DATE = "2026-12-30";
const LATER = { day: "2026-12-01", service: "lunch" };
const resv = (id, adults, tables = [], more = {}) => ({ id, name: id, date: DATE, time: "20:00", status: "confirmed", covers: { adults, children: 0 }, tableNumber: tables[0] ?? null, tables, ...more });
const bookFor = (adults, more = {}) => tableForBooking({ menu: {}, room, now: LATER, booking: { id: null, name: "Nuovo", date: DATE, time: "20:00", covers: { adults, children: 0 } }, ...more });
const numbers = (p) => p.tables.map((t) => [t.number, t.from ?? t.number]);

test("unendo dei tavoli i numeri che si leggono restano in fila, nell'ordine di sempre; chi ha già prenotato segue il suo tavolo", () => {
  const spot = bookFor(12, { reservations: [resv("Pranzo", 5, [204], { time: "13:00" }), resv("Cena", 2, [206])] });
  expect(spot.tables).toEqual([202, 206]); // 202 e 203, uniti
  expect(numbers(spot.plan)).toEqual([[201, 201], [202, 202], [203, 204], [204, 205], [205, 206], [206, 203]]);
  expect(spot.renamed.map((x) => [x.party.name, x.tables])).toEqual([["Pranzo", [203]], ["Cena", [205]]]);
  expect(planForDay(normalizePlan(room), { tables: spot.day.tables }).tables.map((t) => [t.number, t.from ?? t.number]).sort((a, b) => a[0] - b[0])).toEqual(numbers(spot.plan)); // quello che si salva è quello che si vede
  // Nessuno da unire: non cambia niente.
  expect(bookFor(2)).toMatchObject({ tables: [206], renamed: [], day: null });
});

test("i numeri restano come sono: spento nelle impostazioni, con delle comande aperte, o se li ha scelti una persona", () => {
  expect(bookFor(12, { menu: { tablePlanning: { numbers: false } } })).toMatchObject({ tables: [202, 203], day: null });
  const open = { id: "o", status: "open", tableName: "Seduti", covers: { adults: 2 }, tableNumber: 206, tables: [206], items: [] };
  expect(bookFor(12, { orders: [open], now: { day: DATE, service: "dinner" } })).toMatchObject({ tables: [202, 203], renamed: [], day: null });
  const { tables } = renumberTable({ plan, parties: [], n: 204, to: 40 });
  const spot = bookFor(12, { dayDoc: { tables: Object.fromEntries(tables.map((t) => [t.number, t])) } });
  expect(numbers(spot.plan)).toEqual([[40, 204], [201, 201], [202, 202], [203, 205], [204, 206], [205, 203]]);
});

test("i tavoli lontani si accostano davvero, tranne se quel giorno li usa anche qualcun altro", () => {
  const row = resv("fila", 18, [201, 202, 203]);
  const near = bookFor(12, { reservations: [row], menu: { tablePlanning: { numbers: false } } });
  expect(near.tables).toEqual([204, 205]);
  expect(isOneBlock(near.plan, near.tables)).toBe(true);
  expect(Object.keys(near.day.tables).length).toBeGreaterThan(0);
  const lunch = resv("Pranzo", 5, [204], { time: "13:00" });
  const apart = bookFor(12, { reservations: [row, lunch], menu: { tablePlanning: { numbers: false } } });
  expect(apart).toMatchObject({ tables: [204, 205], day: null });
});

const arrange = (reservations, more = {}) => arrangeRoom({ menu: {}, room, reservations, now: LATER, day: DATE, service: "dinner", ...more });

test("«Disponi i tavoli»: un posto a chi non ce l'ha, chi è stato messo da una persona non si muove, e rifarla non cambia niente", () => {
  const list = [resv("Grandi", 12), resv("Due", 2), resv("Mano", 6, [205]), resv("Pranzo", 2, [], { time: "13:00" })];
  const out = arrange(list);
  expect(out.status).toBe("ok");
  expect(out.placed.map((x) => x.party.name).sort()).toEqual(["Due", "Grandi"]);
  expect(out.placed.every((x) => x.reasons.length > 0)).toBe(true);
  const at = Object.fromEntries(out.parties.map((p) => [p.name, p.tables.map((n) => tableByNumber(out.plan, n).from ?? n).sort()]));
  expect(at).toEqual({ Grandi: [202, 203], Due: [206], Mano: [205] });
  expect(new Set(out.parties.flatMap((p) => p.tables)).size).toBe(4); // nessun tavolo due volte
  const after = list.map((r) => { const c = [...out.shifts, ...out.renamed].find((x) => x.party.id === r.id); return c ? { ...r, tables: c.tables, tableNumber: c.tables[0], tablesAuto: Boolean(c.reasons) } : r; });
  expect(arrange(after, { dayDoc: { tables: out.day.tables } }).status).toBe("same");
  expect(partiesOfDay({ reservations: after }).find((p) => p.name === "Pranzo").tables).toEqual([]); // è di un altro turno
});

test("«Disponi i tavoli»: chi non ci sta si dice, e nessuno perde il tavolo che aveva", () => {
  const out = arrange([resv("Enormi", 60), resv("Due", 2)]);
  expect(out.left.map((p) => p.name)).toEqual(["Enormi"]);
  expect(out.placed.map((x) => x.party.name)).toEqual(["Due"]);
  expect(arrange([resv("Mano", 6, [205])]).status).toBe("none");
  expect(arrange([], { room: null }).status).toBe("none");
});
