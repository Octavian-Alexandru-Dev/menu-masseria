import fs from "node:fs";
import { test, expect } from "./helpers/test.js";
import { ROOM, TIGHT_ROOM } from "./helpers/roomPlan.js";
import { normalizePlan } from "../src/core/floorPlan.js";
import { bestTables, coursesOf, planBooking, reasonsText, shiftText, tableForBooking } from "../src/core/tablePlanner.js";
import { arrangeRoom } from "../src/core/roomArrangement.js";
import { gatherTables, isOneBlock, isRow, isTidy, isTogether, planForDay, planProblems, tableByNumber, withTables } from "../src/core/floorPlan.js";
import { bringTogether } from "../src/core/dayRoom.js";
import { partiesOfDay, partyProblems, renumberTable, suggestGroup, tablesToMove } from "../src/core/seating.js";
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

/* ---- tavolate vere: mai una croce, una L o dei gradini ---- */

// Una sala lunga e piena, come quella dei video: 15 tavoli, muri a L, albero e bancone.
const BIG = normalizePlan(JSON.parse(fs.readFileSync(new URL("../demo/tutorials/room.json", import.meta.url), "utf8")));
const at = (p, numbers) => numbers.map((n) => tableByNumber(p, n));

test("qualunque gruppo e qualunque sala mezza piena: l'app fa solo tavolate dritte, o due parallele se una non ci sta", () => {
  for (const taken of [[], [10, 11], [1, 2, 3], [5, 9, 13], [4, 8, 12, 14]]) {
    const others = taken.map((n) => group(`t${n}`, 4, [n], { auto: false }));
    for (const people of [8, 12, 18, 24, 27, 34, 40, 45, 50, 60]) {
      const spot = bestTables(BIG, others, group("nuovo", people));
      if (!spot) continue;
      const after = bringTogether(BIG, spot.tables, others);
      const label = `${people} persone, occupati ${taken}: ${spot.tables}`;
      expect(planProblems(after), label).toEqual([]);
      expect(isTogether(after, spot.tables), label).toBe(true);
      if (isOneBlock(after, spot.tables)) expect(isTidy(at(after, spot.tables)), label).toBe(true);
      // Una sola, lunga. Oltre servirebbe stare pigiati: meglio due file.
      if (people <= 34) expect(isOneBlock(after, spot.tables), label).toBe(true); // una sola, lunga
      for (const n of taken) expect(tableByNumber(after, n), label).toEqual(tableByNumber(BIG, n)); // chi ha già il tavolo non si muove
      expect(partyProblems(after, [], group("nuovo", people, spot.tables)).join(), label).not.toContain("lontani");
    }
  }
});

test("27 persone: la fila si allunga di un tavolo e resta dritta, con le sedie sui due lati", () => {
  const spot = bestTables(BIG, [], group("nuovo", 27));
  const tables = at(bringTogether(BIG, spot.tables, []), spot.tables);
  expect(tables).toHaveLength(4);
  expect(isRow(tables)).toBe(true);
  expect(tables.every((t) => t.sides === "cc")).toBe(true);
});

test("una croce già fatta dall'app si raddrizza; quella fatta a mano resta com'è", () => {
  // La forma della segnalazione: due tavoli di traverso in mezzo alla fila.
  const cross = withTables(BIG, [{ ...tableByNumber(BIG, 2), x: 615, y: 570 }]);
  const numbers = [2, 10, 11, 12];
  expect(isOneBlock(cross, numbers)).toBe(true);
  expect(isTidy(at(cross, numbers))).toBe(false);
  expect(isRow(at(bringTogether(cross, numbers, []), numbers))).toBe(true);
  expect(tablesToMove(cross, BIG, [], numbers)).toEqual([]);
});

test("per fare posto si spostano solo i tavoli vuoti, e mai da muro a muro", () => {
  const room3 = (h) => normalizePlan({ width: 400, height: h, furniture: [], tables: [
    { number: 1, x: 150, y: 0, w: 100, h: 200, seats: 6, max: 8 }, { number: 2, x: 150, y: 400, w: 100, h: 200, seats: 6, max: 8 }, { number: 3, x: 150, y: 250, w: 100, h: 100, seats: 2, max: 2 },
  ] });
  expect(gatherTables(room3(400), [1, 2], [3])).toBeNull(); // 4 metri di tavolo in 4 metri di sala
  const moved = gatherTables(room3(1000), [1, 2], [3]);
  expect(isRow(at(withTables(room3(1000), moved), [1, 2]))).toBe(true);
  expect(gatherTables(room3(1000), [1, 2]).some((t) => t.number === 3)).toBe(false); // occupato: non si tocca
});

test("anche il consiglio per chi arriva adesso è una fila, non tavoli attaccati di lato", () => {
  for (const people of [12, 18, 24]) {
    const numbers = suggestGroup(BIG, [], group("nuovo", people));
    expect(isTidy(at(BIG, numbers)) || !isOneBlock(BIG, numbers), String(people)).toBe(true);
    expect(isTogether(withTables(BIG, tablesToMove(BIG, BIG, [], numbers)), numbers), String(people)).toBe(true);
  }
});

test("otto adulti non si pigiano a un tavolo da sei se ce ne sono due accostati; quattordici stanno in due, con i capotavola", () => {
  const tight = normalizePlan(TIGHT_ROOM);
  const at = (people, parties = [], children = 0) => bestTables(tight, parties, { ...group("nuovo", people), covers: { adults: people - children, children } })?.tables;
  expect(at(8)).toHaveLength(2);
  expect(at(7)).toHaveLength(1);
  expect(at(14)).toHaveLength(2);
  const full = [202, 203, 204, 205, 206].map((n) => group(String(n), 6, [n], { auto: false }));
  expect(at(8, full)).toEqual([201]); // caso estremo: non c'è altro
});

test("il tavolo della torta non si dà a nessuno e non si sposta", () => {
  const cake = normalizePlan({ ...room, tables: room.tables.map((t) => (t.number === 206 ? { ...t, use: "cake" } : t)) });
  expect(bestTables(cake, [], group("nuovo", 2)).tables).not.toContain(206);
});
