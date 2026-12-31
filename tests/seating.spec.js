import { test, expect } from "./helpers/test.js";
import { BENCH_ROOM, ROOM, TIGHT_ROOM } from "./helpers/roomPlan.js";
import { benchById, benchesAside, benchesOf, hookBench, moveBench, onBench, putAside, rotateBench, seatingNeeds, withBench } from "../src/core/benches.js";
import { countSpots, mainSpot, seams } from "../src/core/tableFace.js";
import { fitsWell, joinable, partyFits } from "../src/core/seating.js";
import { stockProblems, withKindCount } from "../src/core/seatKinds.js";
import { chosenTables, tablesOf, tableFields, tablesLabel, openOrderAt } from "../src/core/tables.js";
import { serviceNow, serviceOfTime, shiftDay } from "../src/core/service.js";
import { joints } from "../src/core/floorPlan.js";
import {
  normalizePlan, serializePlan, planForDay, putBack, removedTables, standardForDay, dayEntry, moveTables, attachedTo, rotateTables, withTables, touching, isOneBlock, tableByNumber,
  addSeat, markSeat, moveSeat, removeSeat, sameEntry, seatsAround, planProblems, gatherTables, freeSpot, insideRoom,
  furnitureById, furnitureProblem, newFurniture, rotateFurniture, withFurniture, withFurnitureKind,
} from "../src/core/floorPlan.js";
import {
  partiesOf, partyAt, unassigned, offPlan, splitPeople, partyProblems, suggestGroup, newTableStep, arrivingParty, suggestTables, checkAssignment, dropEffect, freeGroups, floorInfo, marksAt, withMarksAt, seatsText, splitUnit, unitOf, tapWhileChoosing,
  bookedAt, bookingsAt, partiesOfDay, renumberTable, usualNumbers, needsTableChoice, occupiedText,
} from "../src/core/seating.js";
import { preparations, preparationFor, preparationText, prospettoRows, prospettoTotals, buildProspettoPayload } from "../src/core/prospetto.js";
import { buildKitchenTicket, buildProspettoTicket, buildRoomTicket } from "../src/escpos.js";
import { buildKitchenTicketPayload } from "../src/core/kitchenTicket.js";
import { buildRoomPayload, drawRoom } from "../src/core/roomPrint.js";
import { cancelQuestion, tableActions } from "../src/core/tableMenu.js";
import { buildOpenOrder, firstFreeTable } from "../src/core/openOrder.js";
import { DEFAULT_SEAT_KINDS, assignMarks, countKinds, guestSummary, kindLetters, kindsOf, markWith, marksText, parseSeatKinds, seatKinds, summaryText } from "../src/core/seatKinds.js";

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
  expect(floorInfo(loose.after, [], {}, [[204, 205]]).get(205)).toMatchObject({ unit: [204, 205], detail: "12 posti", label: "Tavolo 204, libero, 12 posti, 2 tavoli uniti" });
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
  expect(info).toMatchObject({ unit: [201, 202], guests: 12, people: 6 });
  expect(info.label).toMatch(/^Tavolo 201, Russo, 12 persone.*2 tavoli uniti/);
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

test("il riassunto sul tavolo: i bambini prenotati si contano anche senza un segno sulla sedia, una volta sola", () => {
  const kinds = seatKinds({});
  const said = (marks, children) => summaryText(guestSummary(kinds, marks, children));
  expect(said([], 0)).toBe("");
  expect(said([], 7)).toBe("Bambino ×7");
  expect(said(["celiac", "child", "child+celiac"], 7)).toBe("Bambino ×7, Celiaco ×2");
  expect(said(["highchair", "vegan"], 3)).toBe("Bambino ×2, Seggiolone ×1, Vegano ×1"); // il seggiolone è uno dei tre
  expect(said(["child", "child"], 1)).toBe("Bambino ×2"); // segnati di più: contano i segni
  expect(guestSummary([], [], 2)[0]).toMatchObject({ icon: "child", count: 2 }); // tipo tolto dalle impostazioni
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
  const { tables, seat } = moveSeat(plan, [tableByNumber(plan, 204)], 4, 1, 300, 158);
  expect(seat).toEqual({ x: 284, y: 150 });
  const moved = withTables(plan, tables);
  const after = seated(moved, [204], 4);
  expect(after).toHaveLength(4);
  for (const [i, s] of before.entries()) if (i !== 1) expect(after.some((a) => Math.hypot(a.x - s.x, a.y - s.y) <= 1)).toBe(true);
  // Una persona in più si siede in un posto libero, una in meno non sposta chi resta.
  expect(spots(seated(moved, [204], 5))).toEqual(expect.arrayContaining(spots(after)));
  expect(spots(seated(moved, [204], 3))).toContainEqual([284, 150]);
  // Sopra un'altra persona: accanto, mai una sull'altra.
  const beside = seated(withTables(plan, moveSeat(plan, [tableByNumber(plan, 204)], 4, 0, before[2].x, before[2].y).tables), [204], 4);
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

const chairs = (p, n, people = 0, marks = []) => seatsAround(p, [tableByNumber(p, n)], people, marks);
const empties = (list) => list.filter((s) => !s.taken);

test("le sedie vuote si spostano, si aggiungono e si tolgono: da lì in poi sono solo quelle, anche se il gruppo cambia", () => {
  const t = tableByNumber(plan, 204);
  // Sei sedie, due persone: una vuota staccata dal tavolo resta dove la si lascia.
  const last = 5;
  const { tables, seat } = moveSeat(plan, [t], 2, last, 330, 260);
  expect(seat).toEqual({ x: 330, y: 260 });
  const moved = withTables(plan, tables);
  expect(chairs(moved, 204, 2)).toHaveLength(6);
  expect(spots(empties(chairs(moved, 204, 2)))).toContainEqual([330, 260]);
  // Troppo lontana torna accanto al tavolo; vicina al bordo si accosta.
  expect(Math.abs(moveSeat(plan, [t], 2, last, 700, 150).seat.x - 284)).toBeLessThanOrEqual(1);
  expect(moveSeat(plan, [t], 2, last, 292, 152).seat).toEqual({ x: 284, y: 150 });
  // Via una, poi una in più.
  const less = withTables(moved, removeSeat(moved, [tableByNumber(moved, 204)], 2, 5).tables);
  expect(chairs(less, 204, 2)).toHaveLength(5);
  const added = addSeat(less, [tableByNumber(less, 204)], 2);
  const more = withTables(less, added.tables);
  expect(chairs(more, 204, 2)).toHaveLength(6);
  expect(spots(empties(chairs(more, 204, 2)))).toContainEqual([added.seat.x, added.seat.y]);
  // Una persona non si toglie così; il giorno salvato e girato le ricorda.
  expect(chairs(withTables(more, removeSeat(more, [tableByNumber(more, 204)], 2, 0).tables), 204, 2)).toHaveLength(6);
  const saved = planForDay(plan, { tables: { 204: dayEntry(tableByNumber(less, 204)) } });
  expect(chairs(saved, 204, 2)).toEqual(chairs(less, 204, 2));
  const turned = withTables(less, rotateTables(less, [204]).tables);
  expect([chairs(turned, 204, 2).length, empties(chairs(turned, 204, 2)).length]).toEqual([5, 3]);
  expect(sameEntry(dayEntry(tableByNumber(less, 204)), dayEntry(t))).toBe(false);
  // Se arrivano in più nessuno sparisce; andati via restano le sedie.
  expect(chairs(less, 204, 7).filter((s) => s.taken)).toHaveLength(7);
  expect(empties(chairs(less, 204, 0))).toHaveLength(5);
});

test("con le sedie decise a mano, una persona portata su una vuota si scambia di posto con lei", () => {
  const start = withTables(plan, removeSeat(plan, [tableByNumber(plan, 204)], 2, 5).tables);
  const before = chairs(start, 204, 2);
  const [who, target] = [before[0], before[3]];
  const { tables, seat } = moveSeat(start, [tableByNumber(start, 204)], 2, 0, target.x + 4, target.y);
  expect(seat).toEqual({ x: target.x, y: target.y });
  const after = chairs(withTables(start, tables), 204, 2);
  expect(after).toHaveLength(before.length);
  expect(spots(after.filter((s) => s.taken))).toContainEqual([target.x, target.y]);
  expect(spots(empties(after))).toContainEqual([who.x, who.y]);
});

test("chi è una persona: il segno resta con lei quando si sposta, e segue il gruppo a un altro tavolo", () => {
  const t = tableByNumber(plan, 204);
  const first = markSeat(plan, [t], 4, 1, "highchair");
  expect(first.marks).toEqual(["highchair"]);
  const p1 = withTables(plan, first.tables);
  const where = spots(chairs(p1, 204, 4, first.marks).filter((s) => s.mark));
  expect(where).toEqual(spots([chairs(plan, 204, 4)[1]]));
  const second = markSeat(p1, [tableByNumber(p1, 204)], 4, 2, "child+vegetarian", first.marks);
  expect([...second.marks].sort()).toEqual(["child+vegetarian", "highchair"]);
  const p2 = withTables(p1, second.tables);
  const index = chairs(p2, 204, 4, second.marks).findIndex((s) => s.mark === "highchair");
  const head = moveSeat(p2, [tableByNumber(p2, 204)], 4, index, 284, 150, second.marks);
  const p3 = withTables(p2, head.tables);
  expect(chairs(p3, 204, 4, second.marks).find((s) => s.mark === "highchair")).toMatchObject({ x: 284, y: 150, taken: true });
  // A un altro tavolo, dove nessuno è stato messo a mano, i segni ci sono tutti.
  expect(chairs(p3, 205, 4, second.marks).filter((s) => s.mark).map((s) => s.mark).sort()).toEqual(["child+vegetarian", "highchair"]);
  // Un gruppo senza segni allo stesso tavolo (la cena dopo il pranzo) non eredita quelli di prima.
  expect(chairs(p3, 204, 4).some((s) => s.mark)).toBe(false);
  // Tolto il segno, la persona resta dov'è.
  const cleared = markSeat(p3, [tableByNumber(p3, 204)], 4, chairs(p3, 204, 4, second.marks).findIndex((s) => s.mark === "highchair"), "", second.marks);
  expect(cleared.marks).toEqual(["child+vegetarian"]);
  expect(spots(chairs(withTables(p3, cleared.tables), 204, 4, cleared.marks))).toEqual(expect.arrayContaining([[284, 150]]));
  expect(assignMarks([null, "a", "x"], ["a", "b"])).toEqual([null, "a", "b"]);
  expect(assignMarks([null], ["a", "b"])).toEqual(["a"]);
});

test("un gruppo su tavoli lontani: ogni tavolo ha i suoi segni, e nessuno si perde", () => {
  const far = markSeat(plan, [tableByNumber(plan, 201)], 3, 0, "vegan");
  const p = withTables(plan, far.tables);
  const [group] = lunch([reservation("Lontani", 6, [201, 204], { guestMarks: ["vegan", "child"] })]);
  expect([marksAt(p, group, [201]), marksAt(p, group, [204])]).toEqual([["vegan", "child"], []]);
  const other = withTables(p, markSeat(p, [tableByNumber(p, 204)], 3, 0, "child").tables);
  expect([marksAt(other, group, [201]), marksAt(other, group, [204])]).toEqual([["vegan"], ["child"]]);
  expect(withMarksAt(other, group, [204], ["celiac"])).toEqual(["vegan", "celiac"]);
});

test("i tipi di ospite: quelli di partenza, scelti dal ristoratore, o scritti male; lettere diverse per la carta", () => {
  expect(seatKinds({})).toEqual(DEFAULT_SEAT_KINDS);
  expect(seatKinds({ seatKinds: [] })).toEqual([]);
  expect(seatKinds({ seatKinds: [{ id: "a", name: " Sposi ", color: "boh", icon: "boh" }, { id: "a", name: "Doppio" }, { name: "Senza id" }] })).toEqual([{ id: "a", name: "Sposi", color: "green", icon: "child" }]);
  expect(parseSeatKinds([{ id: "a", name: " " }]).error).toContain("deve avere un nome");
  expect(parseSeatKinds([{ id: "a", name: "Cane" }, { id: "b", name: "cane" }]).error).toContain("stesso nome");
  const kinds = seatKinds({});
  expect(markWith(kinds, ["vegetarian", "child"])).toBe("child+vegetarian");
  expect(kindsOf(kinds, "vegetarian+child+sparito").map((k) => k.id)).toEqual(["child", "vegetarian"]);
  expect(countKinds(kinds, ["child+vegetarian", "child"]).map((x) => [x.kind.id, x.count])).toEqual([["child", 2], ["vegetarian", 1]]);
  expect(marksText(kinds, ["child+vegetarian", "child"])).toBe("Bambino ×2, Vegetariano");
  const letters = Object.values(kindLetters(kinds));
  expect(new Set(letters).size).toBe(kinds.length);
  expect(kindLetters(kinds)).toMatchObject({ child: "B", vegetarian: "V", celiac: "C" });
});

test("i segni passano dalla prenotazione alla comanda, e si leggono nel prospetto e nella sala stampata", () => {
  const opened = buildOpenOrder({ tables: [204], tableName: "Greco", adults: 4, children: 0, guestMarks: ["highchair", "vegetarian"] }, null);
  expect(opened.guestMarks).toEqual(["highchair", "vegetarian"]);
  expect(buildOpenOrder({ tables: [204], adults: 4, children: 0 }, null)).not.toHaveProperty("guestMarks");
  const kinds = seatKinds({});
  const parties = lunch([], [{ id: "o", status: "open", items: [], ...opened, notes: "Compleanno" }]);
  const rows = buildProspettoPayload({ plan, parties, menu: {}, serviceLabel: "Pranzo", dayLabel: "oggi" }).groups.flatMap((g) => g.rows);
  expect(rows[0].note).toBe("Compleanno · Seggiolone, Vegetariano");
  const payload = buildRoomPayload({ plan, info: floorInfo(plan, parties), parties, kinds, serviceLabel: "Pranzo", dayLabel: "oggi" });
  expect(payload.rows[0].note).toBe("Compleanno - S = Seggiolone, V = Vegetariano");
  expect(payload.tables.find((t) => t.number === 204).chairs.flatMap((c) => c.letter || []).sort()).toEqual(["S", "V"]);
  JSON.stringify(payload, (k, v) => { expect(v).not.toBeUndefined(); return v; }); // Firestore rifiuta undefined
  expect(drawRoom(payload, 512).width).toBe(512);
});

test("tavoli uniti: una persona passa dal lato di un tavolo a quello dell'altro; non fuori dalla sala né in un arredo", () => {
  const pair = [201, 202].map((n) => tableByNumber(plan, n));
  const { tables, seat } = moveSeat(plan, pair, 4, 0, 760, 560);
  expect(seat.y).toBeGreaterThan(400);
  const after = seated(withTables(plan, tables), [201, 202], 4);
  expect(after).toHaveLength(4);
  expect(after.some((s) => s.table === 202 && s.x === seat.x && s.y === seat.y)).toBe(true);
  const cornered = withTables(plan, [{ ...tableByNumber(plan, 204), x: 0, y: 0 }]);
  const blocked = moveSeat(cornered, [tableByNumber(cornered, 204)], 2, 0, -50, -50).seat;
  expect(blocked.x > 0 && blocked.y > 0).toBe(true);
  const table = tableByNumber(plan, 204);
  const beside = { ...plan, furniture: [{ id: "m", kind: "furniture", name: "", x: 265, y: 100, w: 60, h: 100 }] };
  expect(moveSeat(beside, [table], 2, 0, 290, 150).seat.x).toBeLessThan(260);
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
  expect(keys({ ...now, party: null })).toBe("guests people turn number use remove");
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
  expect(payload.rows).toEqual([{ number: 204, people: 9, name: "Greco", time: "13:00", joined: "2 tavoli uniti", note: "1 celiaco" }]);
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
  for (const s of ["SALA", "13 PERSONE", "T204", "Greco - 9 pers. - 13:00", "2 tavoli uniti", "1 celiaco", "SENZA TAVOLO", "Ferrari - 4 pers.", "\x1dv0"]) expect(text).toContain(s);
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

/* ---- otto adulti a un tavolo da sei: solo se non c'è altro ---- */

test("si sta bene con uno in più a capotavola, o con dei bambini; pigiati si propongono altri tavoli e si conferma", () => {
  const tight = normalizePlan(TIGHT_ROOM);
  const six = [tableByNumber(tight, 201)];
  expect([7, 8, 9].map((n) => fitsWell(six, n))).toEqual([true, false, false]);
  expect(fitsWell(six, 8, 2)).toBe(true); // due sono bambini
  const eight = { ...arrivingParty({ adults: 8 }), name: "Sala Otto" };
  expect(partyFits(tight, [201], eight)).toBe(false);
  expect(suggestTables(tight, [], eight)).toEqual([201, 202]);
  expect(suggestGroup(tight, [], eight, 201)).toEqual([201, 202]);
  expect(tapWhileChoosing(tight, [], eight, [], [201])).toEqual({ chosen: [201] }); // non si salva al primo tocco
  expect(tapWhileChoosing(tight, [], eight, [201], [202])).toEqual({ chosen: [201, 202] });
  // Se è libero solo un tavolo, meglio pigiati che in piedi.
  const full = lunch([202, 203, 204, 205].map((n) => reservation(String(n), 6, [n])));
  expect(suggestTables(tight, full, eight)).toEqual([201]);
});

test("un tavolo libero portato accanto a un gruppo si unisce anche dove i due stanno già vicini di solito; tra due gruppi no", () => {
  const parties = lunch([reservation("Sala Otto", 8, [201])]);
  const away = withTables(plan, moveTables(plan, [202], -250, 0).tables);
  const back = withTables(away, [tableByNumber(plan, 202)]);
  const drop = (list) => dropEffect({ before: away, after: back, standard: plan, parties: list, moved: [202] });
  expect(drop(parties).seats[0].tables).toEqual([201, 202]);
  expect(drop(lunch([reservation("A", 4, [201]), reservation("B", 4, [203])]))).toEqual({ seats: [], conflict: null });
  // Un gruppo rimesso al suo posto non si prende i vicini.
  const mine = lunch([reservation("Sala Otto", 4, [202])]);
  expect(drop(mine).seats).toEqual([]);
  // Oppure senza muoverli: «Unisci al».
  expect(joinable(plan, parties, [], 201)).toMatchObject([{ number: 202, tables: [201, 202] }]);
  expect(joinable(plan, parties, [], 202)).toMatchObject([{ number: 201, tables: [201, 202] }]);
  expect(joinable(plan, parties, [], 203)).toEqual([]);
  expect(joinable(plan, lunch([reservation("A", 4, [201]), reservation("B", 4, [202])]), [], 201)).toEqual([]);
  expect(tableActions({ party: "order", live: true, today: true, near: [202] }).map((a) => a.label)).toContain("Unisci al 202");
});

/* ---- il tavolo della torta ---- */

test("il tavolo della torta: solo per quel giorno, non si propone a nessuno, non si unisce, e assegnarlo chiede conferma", () => {
  const day = { tables: { 206: dayEntry({ ...tableByNumber(plan, 206), use: "cake" }) } };
  const cake = planForDay(plan, day);
  expect(tableByNumber(cake, 206).use).toBe("cake");
  expect(tableByNumber(plan, 206).use).toBeUndefined();
  expect(sameEntry(day.tables[206], dayEntry(tableByNumber(plan, 206)))).toBe(false);
  const two = arrivingParty({ adults: 2 });
  expect(suggestTables(plan, [], two)).toEqual([206]);
  expect(suggestTables(cake, [], two)).not.toContain(206);
  expect(checkAssignment(cake, [], two, [206]).warnings).toEqual(["Il 206 è il tavolo torta."]);
  expect(floorInfo(cake, []).get(206)).toMatchObject({ detail: "Torta", label: "Tavolo 206, tavolo torta" });
  expect(seatsAround(cake, [tableByNumber(cake, 206)])).toEqual([]);
  const [moved] = moveTables(cake, [206], 200, 0).tables;
  const after = withTables(cake, [moved]);
  expect(touching(moved, tableByNumber(after, 201))).toBe(true);
  expect(dropEffect({ before: cake, after, standard: plan, parties: lunch([reservation("Festa", 6, [201])]), moved: [206] }).seats).toEqual([]);
  const labels = (use) => tableActions({ party: null, live: true, today: true, use }).map((a) => a.label);
  expect(labels(null)).toContain("Tavolo torta");
  expect(labels("cake")).toContain("Non è più il tavolo torta");
  expect(labels("cake")).not.toContain("Apri il tavolo");
});

test("tavoli uniti: su ognuno quante persone, senza coprire numero e nome", () => {
  const row = [201, 202, 203].map((n) => tableByNumber(plan, n));
  const unit = { tables: row, face: { x: 800, y: 200, w: 100, h: 600 }, solid: true };
  for (const k of [0.38, 0.8]) {
    const main = mainSpot(unit, k, true);
    expect([main.x, main.y]).toEqual([850, 400]); // a cavallo dei primi due
    const spots = countSpots(row, main, k);
    expect(spots.map((s) => s.number)).toEqual([201, 202, 203]);
    for (const s of spots) { const t = tableByNumber(plan, s.number); expect(s.y > t.y && s.y < t.y + t.h && s.x > t.x && s.x < t.x + t.w).toBe(true); }
  }
  expect(mainSpot(unit, 0.4, false)).toMatchObject({ x: 850, y: 500 });
  expect(seams(row)).toHaveLength(4);
});

/* ---- seggioloni contati ---- */

test("quanti seggioloni, celiaci… nel gruppo: mai più segni che persone; se i seggioloni non bastano si dice", () => {
  const kinds = seatKinds({ seatKinds: DEFAULT_SEAT_KINDS.map((k) => ({ ...k, stock: 4 })) });
  expect(kinds.find((k) => k.id === "highchair").stock).toBe(4);
  expect(kinds.find((k) => k.id === "celiac").stock).toBeUndefined(); // le persone non si contano
  const two = withKindCount(kinds, ["celiac"], "highchair", 2, 4);
  expect(two).toEqual(["celiac", "highchair", "highchair"]);
  expect(withKindCount(kinds, two, "highchair", 0, 4)).toEqual(["celiac"]);
  expect(withKindCount(kinds, ["celiac"], "vegetarian", 1, 1)).toEqual(["vegetarian+celiac"]); // la stessa persona
  expect(withKindCount(kinds, ["vegetarian+celiac"], "vegetarian", 0, 1)).toEqual(["celiac"]);
  expect(withKindCount(kinds, ["celiac"], "celiac", 5, 1)).toEqual(["celiac"]);
  expect(stockProblems(kinds, Array(4).fill("highchair"))).toEqual([]);
  expect(stockProblems(kinds, Array(5).fill("highchair"))).toEqual(["Seggiolone: ne servono 5, ne avete 4."]);
  expect(stockProblems(seatKinds(null), Array(9).fill("highchair"))).toEqual([]);
});

/* ---- panche ---- */

const benched = normalizePlan(BENCH_ROOM);
const rectOf = ({ x, y, w, h }) => ({ x, y, w, h });

test("una panca sta accanto al tavolo e lo segue: spostato, girato, con un altro numero o tolto per oggi", () => {
  expect(normalizePlan(serializePlan(benched)).benches).toEqual(benched.benches);
  expect(benchById(benched, "p1")).toEqual({ id: "p1", x: 70, y: 58, w: 180, h: 36, table: 204 });
  expect(benchesOf(benched).map((b) => b.id)).toEqual(["p1", "p2"]);
  expect(benchesAside(benched).map((b) => b.id)).toEqual(["p3"]);
  const moved = withTables(benched, moveTables(benched, [204], 100, 80).tables);
  const by = tableByNumber(moved, 204);
  expect(rectOf(benchById(moved, "p1"))).toEqual({ x: by.x + 10, y: by.y - 42, w: 180, h: 36 });
  const { tables } = rotateTables(moved, [204]);
  const turned = withTables(moved, tables);
  const upright = benchById(turned, "p1");
  expect([upright.w, upright.h, upright.table]).toEqual([36, 180, 204]);
  expect(rectOf(benchById(withTables(turned, rotateTables(turned, [204]).tables), "p1"))).toEqual(rectOf(benchById(moved, "p1")));
  const { tables: numbered } = renumberTable({ plan: benched, parties: [], n: 204, to: 50 });
  expect(benchById(planForDay(benched, { tables: Object.fromEntries(numbered.map((t) => [t.number, dayEntry(t)])) }), "p1").table).toBe(50);
  const without = planForDay(benched, { tables: { 204: dayEntry({ ...tableByNumber(benched, 204), removed: true }) } });
  expect(benchById(without, "p1")).toMatchObject({ x: 70, y: 58, table: null });
});

test("trascinata si aggancia e si stacca, anche a cavallo di due tavoli; non va sui tavoli né fuori; se il tavolo le va addosso si sposta lei", () => {
  const off = moveBench(benched, "p1", 250, 150);
  expect(off).toMatchObject({ ok: true, bench: { table: null } });
  // Dal pavimento al lato sinistro della fila, tra il 201 e il 202.
  const now = benchById(benched, "p2");
  const hook = moveBench(benched, "p2", 760 - (now.x + 18), 400 - (now.y + 90));
  expect(hook.ok).toBe(true);
  const two = withBench(benched, hook.bench);
  const across = benchById(two, "p2");
  expect([201, 202]).toContain(across.table);
  expect(across.x).toBe(758);
  expect(across.y).toBeLessThan(400);
  expect(across.y + across.h).toBeGreaterThan(400);
  expect(moveBench(benched, "p2", -900, 0).ok).toBe(false);
  expect(moveBench(benched, "p2", 850 - (now.x + 18), 500 - (now.y + 90)).bench.table).not.toBeNull(); // sopra un tavolo: al suo lato
  expect(rotateBench(benched, "p2")).toMatchObject({ ok: true, bench: { w: 180, h: 36 } });
  expect(rotateBench(benched, "p1").ok).toBe(false);
  const onTop = withTables(benched, [{ ...tableByNumber(benched, 206), x: 330, y: 540 }]);
  const pushed = benchById(onTop, "p2");
  expect(onTop.tables.every((t) => pushed.x >= t.x + t.w || pushed.x + pushed.w <= t.x || pushed.y >= t.y + t.h || pushed.y + pushed.h <= t.y)).toBe(true);
});

test("chi siede su una panca non usa una sedia: si sa se le sedie bastano, e una panca in più va dove ne risparmia", () => {
  const unit = [tableByNumber(benched, 204)];
  const seats = seatsAround(benched, unit, 6);
  expect(seats.filter((s) => onBench(benchesOf(benched), s))).toHaveLength(3);
  expect(seatingNeeds(benched, [{ seats }])).toEqual({ chairs: 3, owned: 4, missing: 0, benches: 3, atTables: 1 });
  const all = [{ seats }, { seats: seatsAround(benched, [tableByNumber(benched, 205)], 6) }];
  expect(seatingNeeds(benched, all)).toMatchObject({ chairs: 9, missing: 5 });
  const next = withBench(benched, hookBench(benched, unit, benchesAside(benched)[0], seats));
  expect(benchById(next, "p3")).toMatchObject({ table: 204, y: 206 }); // l'altro lato
  expect(seatingNeeds(next, all)).toMatchObject({ chairs: 6, atTables: 2 });
  expect(hookBench(next, unit, putAside(next, "p2"), seats)).toBeNull(); // tutti già su una panca
  // Un seggiolone non è una sedia della sala.
  expect(seatingNeeds(benched, [{ seats: seatsAround(benched, unit, 6, ["highchair"]) }], DEFAULT_SEAT_KINDS).chairs).toBeLessThanOrEqual(3);
  expect(seatingNeeds(plan, all).missing).toBe(0); // senza dire quante sono, nessun avviso
});

test("le panche si stampano con la sala, e una sala salvata prima non ne ha", () => {
  expect(plan.benches).toEqual([]);
  const parties = lunch([reservation("Rossi", 4, [204])]);
  const payload = buildRoomPayload({ plan: benched, info: floorInfo(benched, parties), parties, serviceLabel: "Pranzo", dayLabel: "oggi" });
  expect(payload.seatBenches).toHaveLength(2);
  expect(payload.tables.find((t) => t.number === 204).chairs.filter((c) => c.bench)).toHaveLength(3);
  expect(() => drawRoom(payload, 576)).not.toThrow();
});
