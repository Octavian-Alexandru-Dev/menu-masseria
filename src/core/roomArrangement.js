// «Disponi i tavoli»: la disposizione migliore per tutto un turno. Dà un tavolo a
// chi non ce l'ha e risistema quelli scelti dall'app; chi è seduto e chi è stato
// messo da una persona resta dov'è. Puro: propone, scrive chi chiama
// (seatingData.js). Il costo di ogni posto è quello di tablePlanner.js.
import { bringTogether } from "./dayRoom.js";
import { fits, normalizePlan, planForDay, standardForDay, tableByNumber, withTables } from "./floorPlan.js";
import { partiesOf, partiesOfDay } from "./seating.js";
import { bestTables, coursesOf, movable, settle } from "./tablePlanner.js";

const waiting = (p) => p.kind === "reservation" && p.tables.length === 0 && p.people > 0;
const byKey = (a, b) => a.key.localeCompare(b.key);
const time = (p) => p.time || "99";
// Più ordini in cui sistemare i gruppi: vince quello che costa meno lavoro.
const ORDERS = [
  (a, b) => b.people - a.people || time(a).localeCompare(time(b)) || byKey(a, b), // i più grandi hanno meno scelta
  (a, b) => time(a).localeCompare(time(b)) || b.people - a.people || byKey(a, b),
];

/** I tavoli che non usa nessuno tornano al loro posto, così si parte dalla sala in ordine. */
function tidied(plan, standard, used) {
  const home = plan.tables.filter((t) => !used.has(t.number)).map((t) => {
    const s = tableByNumber(standard, t.number);
    return { ...t, x: s.x, y: s.y, w: s.w, h: s.h, vertical: s.vertical, sides: s.sides, places: t.w === s.w && t.h === s.h ? t.places : [] };
  });
  const next = withTables(plan, home);
  return home.every((t) => fits(next, t, [t.number])) ? next : plan;
}

function placeAll(plan, fixed, elsewhere, list, courses) {
  let [now, placed, seconds] = [plan, [], 0];
  for (const party of list) {
    const seated = [...fixed, ...placed.map((x) => ({ ...x.party, tables: x.tables }))];
    const spot = bestTables(now, seated, party, { courses });
    if (!spot) continue;
    now = bringTogether(now, spot.tables, elsewhere);
    placed = [...placed, { party, tables: spot.tables, reasons: spot.reasons }];
    seconds += spot.seconds;
  }
  return { plan: now, placed, seconds };
}

/**
 * room, dayDoc, reservations (del giorno), orders (comande aperte), now: come
 * tableForBooking · day, service: il turno da sistemare.
 * → { status, placed: [{ party, tables, reasons }], left: chi resta senza, shifts, renamed, day, plan, parties }
 *   ok    c'è una disposizione da usare
 *   same  è già questa
 *   none  non c'è nessuno che l'app possa sistemare
 */
export function arrangeRoom({ menu, room, dayDoc = null, reservations = [], orders = [], now, day, service }) {
  const base = normalizePlan(room);
  const todays = day === now.day ? orders : [];
  const parties = partiesOf({ orders, reservations, service, live: day === now.day && service === now.service });
  const list = parties.filter((p) => movable(p) || waiting(p));
  const none = (status) => ({ status, placed: [], left: [], shifts: [], renamed: [], day: null, plan: null, standard: null, parties });
  if (!base || base.tables.length === 0 || list.length === 0) return none("none");
  const everyone = partiesOfDay({ orders: todays, reservations });
  const fixed = parties.filter((p) => !list.includes(p));
  const elsewhere = everyone.filter((p) => !parties.some((x) => x.key === p.key));
  const today = planForDay(base, dayDoc);
  const start = tidied(today, standardForDay(base, dayDoc), new Set([...fixed, ...elsewhere].flatMap((p) => p.tables)));
  const [best] = ORDERS.map((order) => placeAll(start, fixed, elsewhere, [...list].sort(order), coursesOf(menu)))
    .sort((a, b) => b.placed.length - a.placed.length || a.seconds - b.seconds);
  // Mai peggio di adesso: chi un tavolo ce l'ha non lo perde.
  if (best.placed.length === 0 || best.placed.length < list.filter((p) => p.tables.length > 0).length) return none("same");
  const lost = list.filter((p) => !best.placed.some((x) => x.party.key === p.key));
  if (lost.some((p) => p.tables.length > 0)) return none("same");

  const { groups, placed, ...rest } = settle({ menu, room: base, dayDoc, plan: best.plan, everyone, orders: todays, placed: best.placed });
  const shifts = placed.filter((x) => x.tables.join() !== x.party.tables.join());
  const inService = new Set(parties.map((p) => p.key));
  return {
    status: shifts.length + rest.renamed.length > 0 || rest.day ? "ok" : "same",
    placed: placed.sort((a, b) => a.tables[0] - b.tables[0]), left: lost, shifts, ...rest, parties: groups.filter((g) => inService.has(g.key)),
  };
}
