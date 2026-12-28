import { test, expect } from "@playwright/test";
import { ROOM } from "./helpers/roomPlan.js";
import { chosenTables, tablesOf, tableFields, tablesLabel, openOrderAt } from "../src/core/tables.js";
import { serviceNow, serviceOfTime, shiftDay } from "../src/core/service.js";
import {
  normalizePlan, serializePlan, planForDay, dayEntry, moveTables, rotateTable, withTables, touching, isOneBlock, tableByNumber,
  furnitureOf, planProblems, neighborsOf, freeSpot, insideRoom, seatingOf, withSeating,
  furnitureById, furnitureProblem, newFurniture, rotateFurniture, withFurniture, withFurnitureKind,
} from "../src/core/floorPlan.js";
import {
  partiesOf, partyAt, unassigned, offPlan, splitPeople, partyProblems, suggestGroup, newTableStep, arrivingParty, suggestTables, checkAssignment, joinProposal, removeTable, separationChoices,
  bookedAt, needsTableChoice, occupiedText,
} from "../src/core/seating.js";
import { preparations, preparationFor, preparationText, prospettoRows, prospettoTotals, buildProspettoPayload } from "../src/core/prospetto.js";
import { buildKitchenTicket, buildProspettoTicket } from "../src/escpos.js";
import { buildKitchenTicketPayload } from "../src/core/kitchenTicket.js";
import { firstFreeTable } from "../src/core/openOrder.js";

// Dinamiche della sala (src/core/): solo logica, senza browser. La schermata è
// in floor-plan.spec.js.
const plan = normalizePlan(ROOM);
const reservation = (id, people, tables, extra = {}) => ({ id, name: id, covers: { adults: people, children: 0 }, status: "confirmed", time: "13:00", ...tableFields(tables), ...extra });
const order = (id, people, tables, extra = {}) => ({ id, tableName: id, covers: { adults: people, children: 0 }, status: "open", items: [], ...tableFields(tables), ...extra });
const at = (parties, id) => parties.find((p) => p.id === id);
const lunch = (reservations, orders = []) => partiesOf({ orders, reservations, service: "lunch" });

test("i tavoli di un documento: vecchio (solo il numero), unito, o cambiato da una versione che non conosce i tavoli uniti", () => {
  expect(tablesOf({ tableNumber: 6 })).toEqual([6]);
  expect(tablesOf({ tableNumber: null })).toEqual([]);
  expect(tablesOf(tableFields([10, 11, 10]))).toEqual([10, 11]);
  // Chi non conosce `tables` ha spostato il gruppo al 4 (o tolto il tavolo): vale il numero.
  expect(tablesOf({ tableNumber: 4, tables: [10, 11] })).toEqual([4]);
  expect(tablesOf({ tableNumber: null, tables: [10, 11] })).toEqual([]);
  expect(tablesLabel(tableFields([10, 11]))).toBe("Tavoli 10 + 11");
  expect(tablesLabel({ tableNumber: 3 })).toBe("Tavolo 3");
  expect(openOrderAt([order("a", 2, [10, 11])], [11]).id).toBe("a");
  expect(openOrderAt([order("a", 2, [10, 11])], [11], "a")).toBeNull();
});

test("turno e giorno: dopo mezzanotte si lavora ancora alla cena di ieri", () => {
  expect(serviceNow(new Date(2026, 11, 28, 13))).toEqual({ day: "2026-12-28", service: "lunch" });
  expect(serviceNow(new Date(2026, 11, 28, 20))).toEqual({ day: "2026-12-28", service: "dinner" });
  expect(serviceNow(new Date(2027, 0, 1, 1))).toEqual({ day: "2026-12-31", service: "dinner" });
  expect([serviceOfTime("12:30"), serviceOfTime("20:00"), serviceOfTime("00:15"), serviceOfTime("")]).toEqual(["lunch", "dinner", "dinner", null]);
  expect(shiftDay("2026-12-31", 1)).toBe("2027-01-01");
});

test("ogni turno vede solo i suoi clienti; chi è seduto conta solo nel turno in corso", () => {
  const reservations = [reservation("pranzo", 4, [204]), reservation("cena", 4, [204], { time: "20:30" }), reservation("senza-ora", 2, [], { time: "" }),
    reservation("annullata", 4, [205], { status: "cancelled" }), reservation("avviata", 4, [205], { status: "started" })];
  const orders = [order("seduti", 6, [201])];
  expect(partiesOf({ orders, reservations, service: "lunch" }).map((p) => p.id)).toEqual(["seduti", "pranzo", "senza-ora"]);
  expect(partiesOf({ orders, reservations, service: "dinner", live: false }).map((p) => p.id)).toEqual(["cena", "senza-ora"]);
  expect(unassigned(lunch(reservations)).map((p) => p.id)).toEqual(["senza-ora"]);
});

test("un tavolo che non è in pianta non fa sparire chi ci è seduto", () => {
  const parties = lunch([], [order("asporto", 2, [999]), order("a-metà", 9, [201, 998])]);
  expect(offPlan(parties, plan).map((p) => p.id)).toEqual(["asporto"]);
  expect(partyProblems(plan, parties, at(parties, "a-metà"))).toEqual(["Il tavolo 998 non è nella piantina."]);
});

test("separare una prenotazione: se i posti che restano non bastano torna intera da assegnare, se bastano resta", () => {
  const parties = lunch([reservation("Bianchi", 17, [201, 202, 203]), reservation("Greco", 5, [204, 205])]);
  expect(removeTable(plan, at(parties, "Bianchi"), 203)).toMatchObject({ outcome: "unassigned", tables: [] });
  expect(removeTable(plan, at(parties, "Bianchi"), 203).message).toMatch(/torna tra le prenotazioni da assegnare/);
  expect(removeTable(plan, at(parties, "Greco"), 205)).toMatchObject({ outcome: "kept", tables: [204] });
  expect(separationChoices(plan, at(parties, "Bianchi")).map((c) => c.label)).toEqual(["Torna da assegnare"]);
  expect(separationChoices(plan, at(parties, "Greco")).map((c) => c.label)).toEqual(["Resta solo al 204", "Resta solo al 205", "Torna da assegnare"]);
});

test("separare chi è già seduto: non resta mai senza tavolo, al massimo stretto", () => {
  const parties = lunch([], [order("Russo", 10, [201, 202])]);
  expect(removeTable(plan, parties[0], 202)).toMatchObject({ outcome: "tight", tables: [201] });
  expect(removeTable(plan, { ...parties[0], tables: [201] }, 201)).toMatchObject({ outcome: "impossible", tables: [201] });
  expect(separationChoices(plan, parties[0]).every((c) => c.tables.length === 1 && c.tight)).toBe(true);
  expect(checkAssignment(plan, parties, parties[0], []).error).toMatch(/almeno un tavolo/);
});

test("accostare i tavoli: si propone di unirli solo se c'è un gruppo solo", () => {
  const parties = lunch([reservation("Greco", 5, [204]), reservation("Bianchi", 9, [201, 202])], [order("Russo", 6, [203])]);
  expect(joinProposal(parties, [205], [204])).toMatchObject({ party: { id: "Greco" }, tables: [204, 205] });
  expect(joinProposal(parties, [204], [205, 206])).toMatchObject({ party: { id: "Greco" }, tables: [204, 205, 206] });
  expect(joinProposal(parties, [204], [203]).conflict.map((p) => p.id)).toEqual(["Greco", "Russo"]);
  expect(joinProposal(parties, [205], [204, 203]).conflict).toHaveLength(2);
  expect(joinProposal(parties, [205], [206])).toBeNull(); // liberi tutti e due
  expect(joinProposal(parties, [201, 202], [])).toBeNull();
});

test("assegnare: due comande sullo stesso tavolo no; doppio turno, posti stretti e tavoli lontani solo con conferma", () => {
  const parties = lunch([reservation("Greco", 5, [204]), reservation("Ferrari", 9, [])], [order("Russo", 6, [201])]);
  const [russo, greco, ferrari] = ["Russo", "Greco", "Ferrari"].map((id) => at(parties, id));
  expect(checkAssignment(plan, parties, { ...russo, key: "order:altro" }, [201]).error).toMatch(/occupato da Russo/);
  expect(checkAssignment(plan, parties, greco, [205])).toEqual({ error: null, warnings: [] });
  expect(checkAssignment(plan, parties, greco, [201]).warnings[0]).toMatch(/ancora seduto Russo/);
  expect(checkAssignment(plan, parties, ferrari, [204]).warnings).toEqual([expect.stringMatching(/già prenotato per Greco alle 13:00/), expect.stringMatching(/9 persone/)]);
  expect(checkAssignment(plan, parties, ferrari, [205, 206]).warnings).toEqual([expect.stringMatching(/non sono vicini/)]);
});

test("il tavolo consigliato: il più piccolo che basta, altrimenti tavoli accostati, mai uno occupato", () => {
  const free = lunch([reservation("due", 2, []), reservation("sette", 7, []), reservation("dodici", 12, []), reservation("trenta", 30, [])]);
  expect(suggestTables(plan, free, at(free, "due"))).toEqual([206]);
  expect(suggestTables(plan, free, at(free, "sette"))).toEqual([201]);
  expect(suggestTables(plan, free, at(free, "dodici"))).toEqual([201, 202]);
  expect(suggestTables(plan, free, at(free, "trenta"))).toEqual([]);
  const busy = lunch([reservation("dodici", 12, []), reservation("x", 2, [202])]);
  expect(suggestTables(plan, busy, at(busy, "dodici"))).toEqual([]);
});

test("chi arriva in tanti: tavoli accostati, altrimenti i liberi più vicini partendo da quello scelto; mai uno occupato o prenotato", () => {
  const group = (adults) => arrivingParty({ adults });
  expect(suggestGroup(plan, [], group(18))).toEqual([201, 202, 203]);
  expect(suggestGroup(plan, [], group(12), 204)).toEqual([204, 205]); // lontani, ma i più vicini tra loro
  expect(suggestGroup(plan, [], group(5), 205)).toEqual([205]);
  const busy = lunch([reservation("x", 2, [202])], [order("Russo", 6, [201])]);
  expect(suggestGroup(plan, busy, group(12))).toEqual([204, 205]);
  expect(suggestGroup(plan, busy, group(12), 201)).toEqual([204, 205]); // quello scritto è occupato
  // A parità di tavoli, quelli dove si sta comodi: non quello da due posti, anche se è più vicino.
  const row = { ...plan, tables: [[1, 0], [2, 300], [3, 600]].map(([number, y]) => ({ number, x: 0, y, w: 200, h: 100, seats: 6, max: 8, sides: "bb" })).concat({ number: 4, x: 250, y: 0, w: 100, h: 100, seats: 2, max: 2, sides: "cc" }) };
  expect(suggestGroup(row, [], group(18))).toEqual([1, 2, 3]);
  expect(suggestGroup(plan, [], group(300))).toEqual([]);
  expect(checkAssignment(plan, [], group(4), []).error).toMatch(/Tocca uno o più tavoli/);
});

test("nuovo tavolo: si passa dalla piantina solo se serve", () => {
  const step = (number, people, p = plan) => newTableStep(p, { number, tables: number ? [number] : [], people });
  expect(step(204, 7)).toEqual({ map: false, text: "" });
  expect(step(204, 18)).toEqual({ map: true, text: "Sono 18 persone e al 204 ce ne stanno al massimo 7: aggiungi altri tavoli." });
  expect(step(0, 18).text).toMatch(/serve più di un tavolo/);
  expect(step(0, 4)).toEqual({ map: true, text: "" }); // comodo, non obbligato
  expect(step(0, 0).map).toBe(false);
  expect(step(999, 18).map).toBe(false); // non è in pianta: non si sa
  expect(step(204, 18, null).map).toBe(false); // sala non configurata: come prima
});

test("persone per tavolo in proporzione ai posti, e cosa non torna", () => {
  const parties = lunch([reservation("Bianchi", 17, [201, 202, 203]), reservation("otto", 8, [201, 206]), reservation("stretti", 9, [205])]);
  expect(splitPeople(plan, at(parties, "Bianchi"))).toEqual({ 201: 6, 202: 6, 203: 5 });
  expect(splitPeople(plan, at(parties, "otto"))).toEqual({ 201: 6, 206: 2 });
  expect(partyProblems(plan, parties, at(parties, "stretti"))).toEqual([expect.stringMatching(/Posti insufficienti/)]);
  expect(partyProblems(plan, parties, at(parties, "otto"))).toEqual([expect.stringMatching(/lontani/), expect.stringMatching(/anche Bianchi/)]);
  expect(partyAt(parties, 201).id).toBe("Bianchi");
});

test("spostare un tavolo: si aggancia al vicino, non esce dalla sala né va sopra altri tavoli o arredi; chi è unito si muove insieme", () => {
  const near = moveTables(plan, [205], 5, -190);
  expect(near.ok).toBe(true);
  expect(near.tables[0]).toMatchObject({ x: 60, y: 200 }); // attaccato sotto al 204
  expect(touching(near.tables[0], tableByNumber(plan, 204))).toBe(true);
  expect(moveTables(plan, [205], -200, 0).ok).toBe(false);
  expect(moveTables(plan, [206], 20, 400).ok).toBe(false); // sull'albero
  const block = moveTables(plan, [201, 202, 203], -100, 100);
  expect(block.tables.map((t) => [t.x, t.y])).toEqual([[700, 300], [700, 500], [700, 700]]);
  expect(isOneBlock(withTables(plan, block.tables), [201, 202, 203])).toBe(true);
  expect(rotateTable(plan, 205).table).toMatchObject({ w: 100, h: 200 });
  expect(neighborsOf(plan, [202])).toEqual([201, 203]);
});

test("panche o sedie: si cambiano su tutti i lati usati, «miste» rimette quelle standard; le panche seguono il tavolo", () => {
  const mixed = tableByNumber(plan, 205); // panca da un lato, sedie dall'altro
  expect(seatingOf([mixed])).toBe("mixed");
  const chairs = withSeating(mixed, "c", mixed);
  expect([chairs.sides, withSeating(chairs, "b", mixed).sides, withSeating(chairs, "mixed", mixed).sides]).toEqual(["cc", "bb", "bc"]);
  expect(seatingOf([chairs, tableByNumber(plan, 206)])).toBe("c");
  expect(withSeating({ ...mixed, sides: "-b" }, "c", mixed).sides).toBe("-c"); // contro il muro non ci si siede comunque
  expect(furnitureOf(withTables(plan, [chairs]), chairs).benches).toEqual([]);
  expect(planForDay(plan, { tables: { 205: dayEntry(chairs) } }).tables.find((t) => t.number === 205).sides).toBe("cc");
  const moved = moveTables(plan, [205], 100, 100).tables[0];
  expect(furnitureOf(withTables(plan, [moved]), moved).benches[0].y).toBeGreaterThan(400);
  // Tra due tavoli uniti non c'è posto per sedersi; le persone in più vanno a capotavola.
  const t = tableByNumber(plan, 204);
  expect(furnitureOf(plan, t, 7).seats.filter((s) => s.taken)).toHaveLength(7);
  expect(furnitureOf(plan, t, 2).seats.filter((s) => s.taken)).toHaveLength(2);
});

test("arredi: aggiunti, girati, tolti; non sopra un tavolo (nemmeno dove sta di solito) né fuori dalla sala", () => {
  const item = { ...newFurniture(plan, "credenza"), name: "Credenza", w: 160, h: 50 };
  const fresh = newFurniture(plan, "x");
  expect(furnitureProblem(fresh, plan)).toBeNull();
  // Non compare sopra le sedie di un tavolo.
  expect(furnitureProblem({ ...fresh, x: fresh.x - 40, y: fresh.y - 40, w: fresh.w + 80, h: fresh.h + 80 }, plan)).toBeNull();
  const added = withFurniture(plan, item.id, item);
  expect(furnitureById(added, "credenza")).toMatchObject({ kind: "furniture", w: 160, h: 50 });
  expect(rotateFurniture(item)).toMatchObject({ w: 50, h: 160 });
  expect(withFurniture(added, "credenza", null).furniture).toEqual(plan.furniture);
  const at = (x, y) => ({ ...item, x, y });
  expect(furnitureProblem(at(60, 400), plan)).toContain("tavolo 205");
  expect(furnitureProblem(at(-50, 0), plan)).toContain("esce dalla sala");
  const today = withTables(plan, moveTables(plan, [205], 0, 200).tables);
  expect(furnitureProblem(at(60, 420), today, plan)).toContain("di solito c'è il tavolo 205");
  expect(furnitureProblem({ ...at(700, -50), kind: "area" }, plan)).toBeNull(); // una zona (la cucina) può stare fuori
  // Il tipo porta le sue misure, finché non se ne scrivono altre.
  expect(withFurnitureKind(newFurniture(plan, "x"), "tree")).toMatchObject({ w: 140, h: 140 });
  expect(withFurnitureKind(item, "tree")).toMatchObject({ w: 160, h: 50 });
});

test("la giornata salva solo i tavoli mossi; se la sala standard cambia, un tavolo tolto non ricompare", () => {
  const moved = moveTables(plan, [205], 5, -190).tables[0];
  const day = { tables: { 205: dayEntry(moved), 777: { x: 1, y: 1 } } };
  expect(planForDay(plan, day).tables.find((t) => t.number === 205)).toMatchObject({ x: 60, y: 200, seats: 6 });
  expect(planForDay(plan, day).tables).toHaveLength(plan.tables.length);
  expect(planForDay(plan, null)).toEqual(plan);
});

test("sala non configurata o rovinata: nessuna piantina, mai un errore; muri a L rispettati", () => {
  for (const raw of [null, {}, { tables: [] }, { width: 0, height: 5, tables: [] }]) expect(normalizePlan(raw)).toBeNull();
  const odd = normalizePlan({ width: 500, height: 500, tables: [{ number: 1 }, { number: 1 }, { number: "x" }, {}], furniture: [{ kind: "boh" }] });
  expect(odd.tables.map((t) => t.number)).toEqual([1]);
  expect(odd.furniture[0].kind).toBe("furniture");
  expect(normalizePlan(serializePlan(plan))).toEqual(plan);
  const l = normalizePlan({ ...ROOM, walls: [[0, 0], [1000, 0], [1000, 500], [500, 500], [500, 1000], [0, 1000]] });
  expect(insideRoom(l, { x: 600, y: 600, w: 50, h: 50 })).toBe(false);
  expect(insideRoom(l, { x: 100, y: 600, w: 50, h: 50 })).toBe(true);
  expect(planProblems(plan)).toEqual([]);
  expect(planProblems({ ...plan, tables: [...plan.tables, { ...plan.tables[0] }] }).join()).toMatch(/201 è usato da due tavoli/);
  expect(freeSpot(plan, 200, 100)).toBeTruthy();
});

test("la comanda per la cucina di tavoli uniti li scrive tutti; aprire e avviare tengono conto di ogni tavolo", () => {
  const joined = order("Rossi", 9, [10, 11]);
  const payload = buildKitchenTicketPayload(joined, [{ name: "Pasta", quantity: 1, notes: "", menuItemId: null, categoryId: null, categoryName: "Primi" }], { categories: [] });
  expect(payload.tableLabel).toBe("Rossi (Tavoli 10 + 11)");
  expect(String.fromCharCode(...buildKitchenTicket(payload))).toContain("TAVOLI 10+11");
  const r = reservation("Greco", 9, [10, 11]);
  expect(chosenTables(10, r)).toEqual([10, 11]);
  expect(chosenTables(7, r)).toEqual([7]);
  expect(needsTableChoice(r, [])).toBe(false);
  expect(needsTableChoice(r, [order("x", 2, [11])])).toBe(true);
  expect(needsTableChoice(reservation("y", 2, []), [])).toBe(true);
  expect(occupiedText(joined, [11])).toBe("Il tavolo 11 è già aperto.");
  expect(firstFreeTable([order("a", 2, [1, 2]), order("b", 2, [3])])).toBe(4);
  const noon = new Date(2026, 11, 28, 13);
  expect(bookedAt([r], [11], null, noon)).toBe(r);
  expect(bookedAt([{ ...r, time: "20:30" }], [11], null, noon)).toBeNull();
});

test("prospetto: file dal fondo, persone per tavolo, chi non ha tavolo, quantità scelte dal ristoratore", () => {
  const menu = { preparations: [{ name: "Ricottina", adults: 1, children: 0 }, { name: "Bocconcino", adults: 2, children: 1 }, { name: "Tagliere", adults: 1, children: 1, every: 4 }, { name: "" }] };
  expect(preparations(menu)).toHaveLength(3);
  expect(preparationText(preparations(menu)[2])).toBe("1 ogni 4 persone");
  expect(preparationText(preparations(menu)[0])).toBe("1 per adulto, nessuno per bambino");
  expect(preparationFor(preparations(menu)[2], { adults: 5 })).toBe(2);
  const parties = lunch([
    reservation("Bianchi", 0, [201, 202, 203], { covers: { adults: 15, children: 2 }, notes: "1 celiaco" }), reservation("Greco", 5, [205]), reservation("Conti", 6, [204]), reservation("Ferrari", 4, []),
  ]);
  const rows = prospettoRows(plan, parties);
  expect(rows.map((g) => [g.name, g.rows.map((r) => [r.table, r.people])])).toEqual([
    ["Fila finestre", [[205, 5], [204, 6]]], ["Fila cucina", [[203, 5], [202, 6], [201, 6]]], ["Senza tavolo", [[null, 4]]],
  ]);
  expect(prospettoTotals(menu, parties)).toEqual([{ name: "Ricottina", total: 30 }, { name: "Bocconcino", total: 62 }, { name: "Tagliere", total: 10 }]);
  const ticket = String.fromCharCode(...buildProspettoTicket(buildProspettoPayload({ plan, parties, menu, serviceLabel: "Pranzo", dayLabel: "lun 28 dic", printedBy: "Prova" })));
  for (const text of ["PROSPETTO", "32 PERSONE", "FILA CUCINA", "Bianchi", "1 celiaco", "2 BAMBINI", "17 INSIEME", "SENZA TAVOLO", "Ricottina", "30"]) expect(ticket).toContain(text);
  // Senza piantina il prospetto c'è lo stesso, una riga per gruppo.
  expect(prospettoRows(null, parties)[0].rows.map((r) => r.people)).toEqual([17, 6, 5]);
});
