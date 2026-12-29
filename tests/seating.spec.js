import { test, expect } from "@playwright/test";
import { ROOM } from "./helpers/roomPlan.js";
import { chosenTables, tablesOf, tableFields, tablesLabel, openOrderAt } from "../src/core/tables.js";
import { serviceNow, serviceOfTime, shiftDay } from "../src/core/service.js";
import { joints } from "../src/core/floorPlan.js";
import {
  normalizePlan, serializePlan, planForDay, putBack, removedTables, standardForDay, dayEntry, moveTables, attachedTo, rotateTables, withTables, touching, isOneBlock, tableByNumber,
  movePerson, sameEntry, seatsAround, planProblems, gatherTables, freeSpot, insideRoom,
  furnitureById, furnitureProblem, newFurniture, rotateFurniture, withFurniture, withFurnitureKind,
} from "../src/core/floorPlan.js";
import {
  partiesOf, partyAt, unassigned, offPlan, splitPeople, partyProblems, suggestGroup, newTableStep, arrivingParty, suggestTables, checkAssignment, dropEffect, freeGroups, floorInfo, seatsText, splitUnit, unitOf, tapWhileChoosing,
  bookedAt, bookingsAt, partiesOfDay, renumberTable, usualNumbers, needsTableChoice, occupiedText,
} from "../src/core/seating.js";
import { preparations, preparationFor, preparationText, prospettoRows, prospettoTotals, buildProspettoPayload } from "../src/core/prospetto.js";
import { buildKitchenTicket, buildProspettoTicket, buildRoomTicket } from "../src/escpos.js";
import { buildKitchenTicketPayload } from "../src/core/kitchenTicket.js";
import { buildRoomPayload, drawRoom } from "../src/core/roomPrint.js";
import { cancelQuestion, tableActions } from "../src/core/tableMenu.js";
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
  // Tavoli uniti: un tavolo solo, con il numero più piccolo, in qualunque ordine arrivino.
  expect(tableFields([14, 3])).toEqual({ tableNumber: 3, tables: [3, 14] });
  expect(tablesOf({ tableNumber: 14, tables: [14, 3] })).toEqual([3, 14]);
  expect(tablesLabel(tableFields([11, 10]))).toBe("Tavolo 10");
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

// Trascina `numbers` di (dx, dy) e dice chi siede dove, adesso.
const drop = (parties, numbers, dx, dy, from = plan) => {
  const { tables, ok } = moveTables(from, numbers, dx, dy);
  expect(ok).toBe(true);
  const after = withTables(from, tables);
  const { seats, conflict } = dropEffect({ before: from, after, standard: plan, parties, moved: numbers });
  return { after, seats: seats.map((x) => [x.party.id, x.tables]), conflict: conflict?.map((p) => p.id) || null };
};

test("attaccare un tavolo lo unisce, senza chiedere: a chi c'è già, o tra tavoli liberi; due gruppi diversi restano due", () => {
  const parties = lunch([reservation("Greco", 5, [204])], [order("Russo", 2, [206])]);
  const joined = drop(parties, [205], 5, -190); // sotto al 204
  expect(joined.seats).toEqual([["Greco", [204, 205]]]);
  expect(drop(parties, [204], 0, 190).seats).toEqual([["Greco", [204, 205]]]); // anche muovendo quello di Greco
  expect(drop(parties, [206], -240, -100)).toMatchObject({ seats: [], conflict: ["Russo", "Greco"] });
  // Liberi tutti e due: niente da salvare, si vede da dove sono.
  const loose = drop([], [205], 5, -190);
  expect(loose.seats).toEqual([]);
  expect(freeGroups(loose.after, plan, [])).toEqual([[204, 205]]);
  expect(floorInfo(loose.after, [], {}, [[204, 205]]).get(205)).toMatchObject({ unit: [204, 205], detail: "12 posti", label: "Tavolo 204, libero, 12 posti, unito: 204 + 205" });
  // Un tavolo libero già unito porta con sé il suo compagno.
  expect(drop(lunch([reservation("Conti", 9, [206])]), [206], -240, -100, loose.after).seats).toEqual([["Conti", [204, 205, 206]]]);
  // In fila così ci stanno sempre: finché non li si muove non sono un tavolo solo.
  expect(freeGroups(plan, plan, [])).toEqual([]);
});

test("tavoli uniti: un tavolo solo, che si sposta intero; «Separa» lo divide, i clienti restano al numero che avevano", () => {
  const parties = lunch([], [order("Russo", 12, [201, 202])]);
  expect(unitOf(plan, parties, [], 202)).toEqual([201, 202]);
  expect(unitOf(plan, parties, [], 203)).toEqual([203]);
  const info = floorInfo(plan, parties).get(202);
  expect(info).toMatchObject({ unit: [201, 202], detail: "12 pers.", people: 6 });
  expect(info.label).toMatch(/^Tavolo 201, Russo, 12 persone.*unito: 201 \+ 202/);
  expect(drop(parties, [201, 202], -100, -100).seats).toEqual([]);
  expect(drop(lunch([], [order("Costa", 2, [206])]), [206], 0, 150).seats).toEqual([]);
  // Già così nella sala standard: si dividono i clienti, i tavoli non si muovono.
  const inRow = splitUnit({ plan, standard: plan, parties, numbers: [201, 202] });
  expect([inRow.tables, inRow.seats.map((x) => x.tables)]).toEqual([[], [[201]]]);
  // Accostati apposta: quello col numero più alto torna al suo posto.
  const { after } = drop([], [205], 5, -190);
  const apart = splitUnit({ plan: after, standard: plan, parties: [], numbers: [204, 205] });
  expect(apart.seats).toEqual([]);
  expect(withTables(after, apart.tables)).toEqual(plan);
  // Il suo posto è occupato: ne trova un altro, staccato da tutti.
  const taken = withTables(after, [{ ...tableByNumber(plan, 206), x: 100, y: 400 }]);
  const moved = withTables(taken, splitUnit({ plan: taken, standard: plan, parties: [], numbers: [204, 205] }).tables);
  expect(planProblems(moved)).toEqual([]);
  expect(freeGroups(moved, plan, [])).toEqual([]);
  // Tavoli lontani dello stesso gruppo: avvicinarne uno poco alla volta non lo toglie.
  expect(drop(lunch([reservation("Greco", 9, [204, 205])]), [205], 0, -60).seats).toEqual([]);
  const two = lunch([reservation("Bianchi", 12, [201, 202]), reservation("Greco", 5, [204])]);
  expect(seatsText([{ party: two[0], tables: [202] }, { party: two[1], tables: [] }])).toBe("Bianchi: tavolo 202. Greco: senza tavolo.");
});

test("toccando un tavolo mentre si sceglie: se basta è fatta, se no si aggiunge; occupato no, già prenotato va confermato", () => {
  const parties = lunch([reservation("Greco", 5, [204]), reservation("Ferrari", 12, [])], [order("Russo", 6, [203])]);
  const ferrari = at(parties, "Ferrari");
  const four = arrivingParty({ adults: 4 });
  expect(tapWhileChoosing(plan, parties, four, [201], [205])).toEqual({ done: [205] });
  expect(tapWhileChoosing(plan, parties, four, [201], [206])).toEqual({ chosen: [201, 206] }); // due posti non bastano
  expect(tapWhileChoosing(plan, parties, four, [201], [204])).toEqual({ chosen: [204] });
  expect(tapWhileChoosing(plan, parties, four, [], [203]).error).toMatch(/occupato da Russo/);
  expect(tapWhileChoosing(plan, parties, ferrari, [201], [202])).toEqual({ chosen: [201, 202] });
  expect(tapWhileChoosing(plan, parties, ferrari, [201, 202], [202])).toEqual({ chosen: [201] });
  expect(tapWhileChoosing(plan, parties, ferrari, [], [205, 206, 202])).toEqual({ done: [205, 206, 202] }); // già attaccati
});

test("tavoli lontani si accostano da soli: un blocco solo, dentro la sala, muovendoli il meno possibile", () => {
  expect(gatherTables(plan, [201, 202])).toEqual([]); // lo sono già
  for (const numbers of [[204, 205], [204, 206], [201, 205, 206]]) {
    const moved = gatherTables(plan, numbers);
    expect(moved.length).toBeLessThan(numbers.length); // almeno uno resta fermo
    const after = withTables(plan, moved);
    expect(isOneBlock(after, numbers)).toBe(true);
    expect(planProblems(after)).toEqual([]);
  }
  // Senza spazio non si inventa niente.
  const tight = normalizePlan({ width: 200, height: 700, tables: [{ number: 1, x: 0, y: 0, w: 200, h: 100 }, { number: 2, x: 0, y: 500, w: 200, h: 100 }], furniture: [{ kind: "column", x: 0, y: 110, w: 200, h: 380 }, { kind: "column", x: 0, y: 610, w: 200, h: 90 }] });
  expect(gatherTables(tight, [1, 2])).toBeNull();
});

test("assegnare: due comande sullo stesso tavolo no; doppio turno e posti stretti con un avviso", () => {
  const parties = lunch([reservation("Greco", 5, [204]), reservation("Ferrari", 9, [])], [order("Russo", 6, [201])]);
  const [russo, greco, ferrari] = ["Russo", "Greco", "Ferrari"].map((id) => at(parties, id));
  expect(checkAssignment(plan, parties, { ...russo, key: "order:altro" }, [201]).error).toMatch(/occupato da Russo/);
  expect(checkAssignment(plan, parties, greco, [205])).toEqual({ error: null, warnings: [] });
  expect(checkAssignment(plan, parties, greco, [201]).warnings[0]).toMatch(/ancora seduto Russo/);
  expect(checkAssignment(plan, parties, ferrari, [204]).warnings).toEqual([expect.stringMatching(/già prenotato per Greco alle 13:00/), expect.stringMatching(/9 persone/)]);
  expect(checkAssignment(plan, parties, ferrari, [205, 206]).warnings).toEqual([]); // lontani: si accostano da soli
  expect(checkAssignment(plan, parties, at(lunch([], [order("Russo", 6, [201])]), "Russo"), []).error).toMatch(/almeno un tavolo/);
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
  expect(rotateTables(plan, [205]).tables[0]).toMatchObject({ w: 100, h: 200 });
  // Lasciato sopra un altro tavolo, gli si mette accanto.
  const over = moveTables(plan, [205], 20, -290);
  expect(over.ok).toBe(true);
  expect(touching(over.tables[0], tableByNumber(plan, 204))).toBe(true);
  // Girato dove non ci sta, si sposta quanto basta.
  const boxed = withTables(plan, [{ ...tableByNumber(plan, 205), x: 0, y: 200 }]);
  const r = rotateTables(boxed, [205]);
  expect(r.ok).toBe(true);
  expect(planProblems(withTables(boxed, r.tables))).toEqual([]);
});

test("girare: i tavoli attaccati girano come uno solo, due volte tornano com'erano; anche uno quadrato", () => {
  const base = normalizePlan({ width: 1000, height: 1000, tables: [{ number: 1, x: 300, y: 400, w: 200, h: 100, seats: 6, sides: "-c", places: [{ x: 60, y: -24 }] }, { number: 2, x: 500, y: 400, w: 100, h: 100, seats: 2, sides: "cc" }, { number: 3, x: 700, y: 700, w: 100, h: 100, seats: 2, sides: "cc" }] });
  const once = withTables(base, rotateTables(base, [1, 2]).tables);
  expect(isOneBlock(once, [1, 2])).toBe(true);
  expect(planProblems(once)).toEqual([]);
  expect(tableByNumber(once, 1)).toMatchObject({ w: 100, h: 200, sides: "c-", places: [{ x: 124, y: 60 }] }); // chi era sopra ora è a destra
  expect(withTables(once, rotateTables(once, [1, 2]).tables)).toEqual(base);
  // Quadrato: le misure non cambiano, i posti sì; e resta girato dopo averlo salvato.
  const square = rotateTables(base, [3]).tables[0];
  const saved = planForDay(base, { tables: { 3: dayEntry(square) } });
  const seat = (p) => seatsAround(p, [tableByNumber(p, 3)], 1)[0];
  expect(Math.abs(seat(base).x - 750)).toBeLessThan(1);
  expect(Math.abs(seat(saved).y - 750)).toBeLessThan(1);
  expect(planForDay(base, { tables: { 3: dayEntry(rotateTables(saved, [3]).tables[0]) } })).toEqual(base);
  expect(attachedTo(plan, [201, 202, 204], 201)).toEqual([201, 202]); // il 204 è lontano: non gira con loro
});

const spots = (list) => list.map((s) => [s.x, s.y]);
const seated = (p, numbers, people) => seatsAround(p, numbers.map((n) => tableByNumber(p, n)), people).filter((s) => s.taken);

test("le persone di solito: uno di fronte all'altro, poi a capotavola; tutte sedie, anche dove era salvata una panca", () => {
  expect(tableByNumber(normalizePlan(ROOM), 204).sides).toBe("cc");
  const four = seated(plan, [204], 4);
  expect(four.filter((s) => s.y < 100)).toHaveLength(2);
  expect(four.filter((s) => s.y > 200)).toHaveLength(2);
  expect(seatsAround(plan, [tableByNumber(plan, 204)], 2)).toHaveLength(6); // le altre sedie restano, vuote
  expect(seated(plan, [204], 7)[6]).toMatchObject({ x: 36, y: 150 }); // il settimo a capotavola
  expect(seated(plan, [204], 11)).toHaveLength(11); // in troppi: si stringono, ma nessuno sparisce
  // Tra due tavoli uniti e dentro un muro non ci si siede.
  for (const s of seated(plan, [201, 202], 14)) expect(plan.tables.some((t) => s.x > t.x && s.x < t.x + t.w && s.y > t.y && s.y < t.y + t.h)).toBe(false);
});

test("una persona si sposta dove si vuole attorno al tavolo: le altre restano ferme, e il posto segue il tavolo", () => {
  const before = seated(plan, [204], 4);
  // Lasciata vicino al lato corto di destra: a capotavola, proprio in mezzo.
  const { tables, seat } = movePerson(plan, [tableByNumber(plan, 204)], 4, 1, 300, 158);
  expect(seat).toEqual({ x: 284, y: 150 });
  const moved = withTables(plan, tables);
  const after = seated(moved, [204], 4);
  expect(after).toHaveLength(4);
  for (const [i, s] of before.entries()) if (i !== 1) expect(after.some((a) => Math.hypot(a.x - s.x, a.y - s.y) <= 1)).toBe(true);
  // Una persona in più si siede in un posto libero, una in meno non sposta chi resta.
  expect(spots(seated(moved, [204], 5))).toEqual(expect.arrayContaining(spots(after)));
  expect(spots(seated(moved, [204], 3))).toContainEqual([284, 150]);
  // Sopra un'altra persona: accanto, mai una sull'altra.
  const beside = seated(withTables(plan, movePerson(plan, [tableByNumber(plan, 204)], 4, 0, before[2].x, before[2].y).tables), [204], 4);
  for (const [i, a] of beside.entries()) for (const b of beside.slice(i + 1)) expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThanOrEqual(41);
  // Salvata nel giorno, spostando o girando il tavolo la persona va con lui.
  const table = tableByNumber(moved, 204);
  expect(planForDay(plan, { tables: { 204: dayEntry(table) } }).tables.find((t) => t.number === 204)).toEqual(table);
  const away = withTables(moved, moveTables(moved, [204], 100, 20).tables);
  expect(spots(seated(away, [204], 4))).toContainEqual([384, 170]);
  const turned = withTables(away, rotateTables(away, [204]).tables);
  const box = tableByNumber(turned, 204);
  expect(spots(seated(turned, [204], 4))).toContainEqual([box.x + 50, box.y + 224]); // da destra a sotto
  expect(sameEntry(dayEntry(table), dayEntry(tableByNumber(plan, 204)))).toBe(false);
  expect(sameEntry(dayEntry({ ...table, places: [] }), dayEntry(tableByNumber(plan, 204)))).toBe(true);
});

test("tavoli uniti: una persona passa dal lato di un tavolo a quello dell'altro; non fuori dalla sala né in un arredo", () => {
  const pair = [201, 202].map((n) => tableByNumber(plan, n));
  const { tables, seat } = movePerson(plan, pair, 4, 0, 760, 560);
  expect(seat.y).toBeGreaterThan(400);
  const after = seated(withTables(plan, tables), [201, 202], 4);
  expect(after).toHaveLength(4);
  expect(after.some((s) => s.table === 202 && s.x === seat.x && s.y === seat.y)).toBe(true);
  const cornered = withTables(plan, [{ ...tableByNumber(plan, 204), x: 0, y: 0 }]);
  const blocked = movePerson(cornered, [tableByNumber(cornered, 204)], 2, 0, -50, -50).seat;
  expect(blocked.x > 0 && blocked.y > 0).toBe(true);
  const table = tableByNumber(plan, 204);
  const beside = { ...plan, furniture: [{ id: "m", kind: "furniture", name: "", x: 265, y: 100, w: 60, h: 100 }] };
  expect(movePerson(beside, [table], 2, 0, 290, 150).seat.x).toBeLessThan(260);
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

test("la comanda per la cucina di tavoli uniti ha un numero solo; aprire e avviare tengono conto di ogni tavolo", () => {
  const joined = order("Rossi", 9, [10, 11]);
  const payload = buildKitchenTicketPayload(joined, [{ name: "Pasta", quantity: 1, notes: "", menuItemId: null, categoryId: null, categoryName: "Primi" }], { categories: [] }, { now: new Date(2026, 0, 5, 13, 30) }); // un'ora senza «11», che qui sotto non deve comparire
  expect(payload.tableLabel).toBe("Rossi (Tavolo 10)");
  const printed = String.fromCharCode(...buildKitchenTicket(payload));
  expect(printed).toContain("TAVOLO 10");
  expect(printed).not.toContain("11");
  const r = reservation("Greco", 9, [10, 11]);
  expect(chosenTables(10, r)).toEqual([10, 11]);
  expect(chosenTables(11, r)).toEqual([10, 11]); // è lo stesso tavolo
  expect(chosenTables(7, r)).toEqual([7]);
  expect(chosenTables(5, null, [[4, 5]])).toEqual([4, 5]); // liberi, già attaccati sulla piantina
  expect(needsTableChoice(r, [])).toBe(false);
  expect(needsTableChoice(r, [order("x", 2, [11])])).toBe(true);
  expect(needsTableChoice(reservation("y", 2, []), [])).toBe(true);
  expect(occupiedText(joined, [11])).toBe("Il tavolo 11 è unito al 10, che è già aperto.");
  expect(occupiedText(joined, [10])).toBe("Il tavolo 10 è già aperto.");
  expect(firstFreeTable([order("a", 2, [1, 2]), order("b", 2, [3])])).toBe(4);
  const noon = new Date(2026, 11, 28, 13);
  expect(bookedAt([r], [11], null, noon)).toBe(r);
  expect(bookedAt([{ ...r, time: "20:30" }], [11], null, noon)).toBeNull();
});

test("la tendina di un tavolo: le voci cambiano con chi c'è, e cancellare chiede solo se si perde qualcosa", () => {
  const keys = (s) => tableActions(s).map((a) => a.key).join(" ");
  const now = { live: true, today: true, joined: false };
  expect(keys({ ...now, party: "order" })).toBe("open move people turn number cancel");
  expect(keys({ ...now, party: "reservation", joined: true })).toBe("arrived move people booking turn number split unseat");
  expect(keys({ party: "reservation", live: false, today: false, joined: false })).toBe("move people booking turn number unseat"); // un altro giorno non arriva nessuno
  expect(keys({ ...now, party: null })).toBe("guests turn number remove");
  expect(cancelQuestion(order("Rossi", 2, [201]))).toBeNull();
  expect(cancelQuestion(order("Rossi", 2, [201]), 1)).toBe("C'è 1 piatto scelto e non ancora inviato.");
  expect(cancelQuestion(order("Rossi", 2, [201], { items: [{ quantity: 1 }] }), 3)).toContain("Ha già 1 piatto in comanda");
});

test("un tavolo tolto per oggi: non c'è nella pianta, si ritrova tra i tolti e torna dov'era, o dove c'è posto", () => {
  const day = { tables: { 206: { ...dayEntry(tableByNumber(plan, 206)), removed: true } } };
  const without = planForDay(plan, day);
  expect(tableByNumber(without, 206)).toBeFalsy();
  expect(without.tables).toHaveLength(plan.tables.length - 1);
  const [gone] = removedTables(plan, day);
  expect(putBack(without, gone)).toMatchObject({ number: 206, x: 500, y: 200 });
  const occupied = { ...without, tables: without.tables.map((t) => (t.number === 204 ? { ...t, x: 480, y: 200 } : t)) };
  const back = putBack(occupied, gone);
  expect([back.x, back.y]).not.toEqual([500, 200]);
  expect(sameEntry(day.tables[206], dayEntry(gone))).toBe(false); // «Annulla» distingue tolto e rimesso
  expect(bookingsAt([reservation("Sera", 2, [206], { time: "20:30" }), reservation("Altro", 2, [201])], [206]).map((r) => r.name)).toEqual(["Sera"]);
});

test("cambiare numero: il tavolo resta dov'è con i suoi posti, chi ci siede lo segue a ogni turno, e un numero che c'è già si scambia", () => {
  const save = (day, tables) => ({ tables: { ...day?.tables, ...Object.fromEntries(tables.map((t) => [t.number, dayEntry(t)])) } });
  const everyone = partiesOfDay({ orders: [order("Rossi", 5, [202])], reservations: [reservation("Sera", 2, [202], { time: "20:30" }), reservation("Conti", 2, [206])] });
  const free = renumberTable({ plan, parties: everyone, n: 202, to: 30 });
  expect(free.swap).toBe(false);
  expect(free.seats.map((s) => [s.party.name, s.tables])).toEqual([["Rossi", [30]], ["Sera", [30]]]);
  const day = save(null, free.tables);
  const now = planForDay(plan, day);
  expect(now.tables.map((t) => t.number).sort((a, b) => a - b)).toEqual([30, 201, 203, 204, 205, 206]);
  expect(tableByNumber(now, 30)).toMatchObject({ x: 800, y: 400, seats: 6, max: 7 });
  expect(removedTables(plan, day)).toEqual([]);
  expect(freeGroups(now, standardForDay(plan, day), [])).toEqual([]); // la fila non diventa un tavolo unito
  // Cambia ancora, poi torna il 202: come se niente fosse.
  const again = save(day, renumberTable({ plan: now, parties: [], n: 30, to: 31 }).tables);
  const home = save(again, renumberTable({ plan: planForDay(plan, again), parties: [], n: 31, to: 202 }).tables);
  expect(planForDay(plan, home).tables.map((t) => ({ ...t }))).toEqual(plan.tables);
  // Scambio: i posti restano del tavolo, non del numero.
  const swap = renumberTable({ plan, parties: everyone, n: 202, to: 206 });
  expect(swap.seats.map((s) => [s.party.name, s.tables])).toEqual([["Rossi", [206]], ["Sera", [206]], ["Conti", [202]]]);
  const swapped = save(null, swap.tables);
  expect(tableByNumber(planForDay(plan, swapped), 206)).toMatchObject({ x: 800, y: 400, seats: 6 });
  expect(tableByNumber(planForDay(plan, swapped), 202)).toMatchObject({ x: 500, y: 200, seats: 2 });
  const later = partiesOfDay({ orders: [order("Rossi", 5, [206])] });
  expect(usualNumbers(standardForDay(plan, swapped), later).map((s) => s.tables)).toEqual([[202]]);
  // Quello che non si può.
  const no = (args) => renumberTable({ plan, parties: everyone, n: 202, ...args }).error;
  expect(no({ to: 0 })).toBe("Scrivi il numero nuovo.");
  expect(no({ to: 202 })).toBe("È già il 202.");
  expect(no({ to: 300, unit: [202, 203] })).toContain("È unito al 203");
  expect(no({ to: 40, parties: [...everyone, ...partiesOfDay({ orders: [order("Verdi", 2, [40])] })] })).toContain("Il 40 è già di Verdi");
});

test("prospetto: file dal fondo, i tavoli uniti contano come uno solo, chi non ha tavolo, quantità scelte dal ristoratore", () => {
  const menu = { preparations: [{ name: "Ricottina", adults: 1, children: 0 }, { name: "Bocconcino", adults: 2, children: 1 }, { name: "Tagliere", adults: 1, children: 1, every: 4 }, { name: "" }] };
  expect(preparations(menu)).toHaveLength(3);
  expect(preparationText(preparations(menu)[2])).toBe("1 ogni 4 persone");
  expect(preparationText(preparations(menu)[0])).toBe("1 per adulto, nessuno per bambino");
  expect(preparationFor(preparations(menu)[2], { adults: 5 })).toBe(2);
  const parties = lunch([
    reservation("Bianchi", 0, [201, 202, 203], { covers: { adults: 15, children: 2 }, notes: "1 celiaco" }), reservation("Greco", 5, [205]), reservation("Conti", 6, [204]), reservation("Ferrari", 4, []),
  ]);
  const rows = prospettoRows(plan, parties);
  expect(rows.map((g) => [g.name, g.rows.map((r) => [r.tables.join("+"), r.people])])).toEqual([
    ["Fila finestre", [["205", 5], ["204", 6]]], ["Fila cucina", [["201+202+203", 17]]], ["Senza tavolo", [["", 4]]],
  ]);
  expect(prospettoTotals(menu, parties)).toEqual([{ name: "Ricottina", total: 30 }, { name: "Bocconcino", total: 62 }, { name: "Tagliere", total: 10 }]);
  const ticket = String.fromCharCode(...buildProspettoTicket(buildProspettoPayload({ plan, parties, menu, serviceLabel: "Pranzo", dayLabel: "lun 28 dic", printedBy: "Prova" })));
  for (const text of ["PROSPETTO", "32 PERSONE", "FILA CUCINA", "Bianchi", "1 celiaco", "2 BAMBINI", "T201", "SENZA TAVOLO", "Ricottina", "30"]) expect(ticket).toContain(text);
  // Senza piantina il prospetto c'è lo stesso, una riga per gruppo.
  expect(prospettoRows(null, parties)[0].rows.map((r) => r.people)).toEqual([17, 6, 5]);
});

test("la sala sullo scontrino: disegno in scala largo quanto la carta, occupati neri, uniti un tavolo solo, e sotto l'elenco", () => {
  const parties = lunch([reservation("Greco", 9, [204, 205], { notes: "1 celiaco" }), reservation("Ferrari", 4, [])]);
  const { after } = drop([], [205], 5, -190);
  const info = floorInfo(after, parties, {}, freeGroups(after, plan, parties));
  const payload = buildRoomPayload({ plan: after, info, parties, serviceLabel: "Pranzo", dayLabel: "lun 28 dic", printedBy: "Prova" });
  expect(payload.tables.map((t) => t.number)).toEqual([201, 202, 203, 204, 206]);
  expect(payload.rows).toEqual([{ number: 204, people: 9, name: "Greco", time: "13:00", joined: "unito: 204 + 205", note: "1 celiaco" }]);
  JSON.parse(JSON.stringify(payload), (k, v) => { if (Array.isArray(v)) expect(v.some(Array.isArray)).toBe(false); return v; }); // Firestore: niente liste dentro liste
  const map = drawRoom(payload, 512);
  expect(map.width).toBe(512);
  const { bounds } = payload;
  const at = (x, y) => map.isBlack(Math.round(((x - bounds.x) * 512) / bounds.w), Math.round(((y - bounds.y) * 512) / bounds.w));
  const unit = tableByNumber(after, 204);
  expect([at(unit.x + 10, unit.y + 100), at(tableByNumber(after, 206).x + 12, tableByNumber(after, 206).y + 12)]).toEqual([true, false]); // pieno anche dove i due si toccano; il 206 è libero
  const wide = drawRoom({ ...payload, bounds: { ...bounds, w: bounds.w * 2 } }, 512);
  expect([wide.width, wide.height > 900]).toEqual([512, true]); // una sala larga si stampa per il lungo
  const text = Array.from(buildRoomTicket(payload), (b) => String.fromCharCode(b)).join("");
  for (const s of ["SALA", "13 PERSONE", "T204", "Greco - 9 pers. - 13:00", "unito: 204 + 205", "1 celiaco", "SENZA TAVOLO", "Ferrari - 4 pers.", "\x1dv0"]) expect(text).toContain(s);
});

test("tavoli uniti: il contorno è uno solo, il punto in mezzo (dove sta il numero) è coperto; separati o solo di spigolo no", () => {
  const a = { x: 0, y: 0, w: 100, h: 100 };
  const inside = (r, x, y) => x > r.x && x < r.x + r.w && y > r.y && y < r.y + r.h;
  const [side] = joints([a, { ...a, x: 100 }], 3);
  expect([inside(side, 98, 50), inside(side, 102, 50), inside(side, 100, 1)]).toEqual([true, true, false]); // il bordo in alto resta
  const [below] = joints([a, { ...a, y: 104 }], 3); // accostati con qualche centimetro in mezzo
  expect([inside(below, 50, 98), inside(below, 50, 106)]).toEqual([true, true]);
  expect(joints([a, { ...a, x: 100 }, { ...a, x: 200 }], 3)).toHaveLength(2);
  expect(joints([a], 3)).toEqual([]);
  expect(joints([a, { ...a, x: 150 }], 3)).toEqual([]);
  expect(joints([a, { ...a, x: 100, y: 100 }], 3)).toEqual([]);
});
