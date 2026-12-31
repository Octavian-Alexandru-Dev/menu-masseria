// La sala di un giorno dopo aver deciso chi siede dove: i tavoli dello stesso
// gruppo si accostano, e i numeri tornano in fila senza buchi. Puro: dice cosa
// salvare in floorDays/{giorno} e chi cambia numero; lo usano le prenotazioni
// (tablePlanner.js) e «Disponi i tavoli» (roomArrangement.js). Le regole, in
// parole: docs/sala-piantina.md, «Numeri in ordine».
import { attachedTo, dayEntry, gatherTables, normalizePlan, planForDay, removedTables, sameEntry, standardForDay, tableByNumber, withTables } from "./floorPlan.js";
import { freeGroups } from "./seating.js";
import { tableList } from "./tables.js";

const usual = (t) => t.from ?? t.number; // il suo numero nella sala standard
const SERIES = 100; // 1, 2, 3… e 201, 202… sono due serie: ognuna riparte dal suo primo numero

/** Accosta i tavoli di un gruppo, se sono lontani e se nessun altro li usa quel giorno (a pranzo sono ancora lì). */
export function bringTogether(plan, tables, groups) {
  const used = new Set(groups.flatMap((g) => g.tables));
  if (tables.length < 2 || tables.some((n) => used.has(n))) return plan;
  return withTables(plan, gatherTables(plan, tables, plan.tables.filter((t) => !t.use).map((t) => t.number).filter((n) => !used.has(n))) || []);
}

/** I tavoli che non si vedono: uniti a un altro, che dà il numero a tutti. */
function hiddenTables(plan, standard, groups) {
  const shown = new Set();
  const hidden = new Set();
  const byUsual = (a, b) => usual(tableByNumber(plan, a)) - usual(tableByNumber(plan, b));
  for (const block of [...groups.map((g) => g.tables), ...freeGroups(plan, standard, groups)]) {
    let left = block.filter((n) => tableByNumber(plan, n));
    while (left.length > 0) {
      const [lead, ...rest] = attachedTo(plan, left, left[0]).sort(byUsual);
      shown.add(lead);
      rest.forEach((n) => hidden.add(n));
      left = left.filter((n) => n !== lead && !rest.includes(n));
    }
  }
  // Uniti a pranzo e separati a cena: a cena il numero si legge, quindi conta.
  shown.forEach((n) => hidden.delete(n));
  return hidden;
}

/**
 * I numeri nuovi: nell'ordine di sempre e senza salti tra quelli che si leggono;
 * i tavoli nascosti dentro un tavolo unito, e quelli tolti, prendono gli ultimi.
 * Un numero scelto da una persona per quel giorno (`named`) non si tocca.
 * → Map numero di adesso → numero nuovo
 */
function numbersInOrder(tables, hidden, taken) {
  const used = new Set([...taken, ...tables.filter((t) => t.named).map((t) => t.number)]);
  const rank = (t) => (t.removed ? 2 : hidden.has(t.number) ? 1 : 0);
  const series = (t) => Math.floor(usual(t) / SERIES);
  const out = new Map(tables.map((t) => [t.number, t.number]));
  for (const s of [...new Set(tables.map(series))].sort((a, b) => a - b)) {
    const mine = tables.filter((t) => series(t) === s);
    let next = Math.min(...mine.map(usual));
    for (const t of mine.filter((x) => !x.named).sort((a, b) => rank(a) - rank(b) || usual(a) - usual(b))) {
      while (used.has(next)) next += 1;
      used.add(next);
      out.set(t.number, next);
    }
  }
  return out;
}

/** Le voci di floorDays: solo i tavoli diversi dalla sala standard, e i numeri che quel giorno non ha nessuno. */
function entriesOf(room, tables) {
  const out = {};
  for (const t of tables) {
    const entry = dayEntry({ ...t, from: usual(t) });
    if (t.number !== entry.from || !sameEntry(entry, dayEntry(tableByNumber(room, usual(t))))) out[t.number] = entry;
  }
  for (const t of room.tables) if (!tables.some((x) => x.number === t.number)) out[t.number] = dayEntry({ ...t, from: null, removed: true });
  return out;
}

/** I tavoli del giorno sono ancora questi? (due letture di floorDays/{giorno}.tables) */
export const sameDayTables = (a = {}, b = {}) => [...new Set([...Object.keys(a), ...Object.keys(b)])].every((n) => sameEntry(a[n] || null, b[n] || null));

/**
 * room: la sala standard · plan: quella del giorno, con i tavoli già spostati ·
 * groups: tutti quelli del giorno ai tavoli decisi (core/seating.js > partiesOfDay) ·
 * moved: le chiavi dei gruppi appena sistemati, da accostare · inOrder: rimettere i numeri in fila.
 * → { plan, standard (gli stessi numeri, ai posti di sempre), groups con i numeri nuovi, day: { before, tables } da salvare, o null se la sala non cambia }
 */
export function settleDay({ room, dayDoc = null, plan, groups, moved, inOrder }) {
  let next = plan;
  for (const g of groups.filter((x) => moved.includes(x.key))) next = bringTogether(next, g.tables, groups.filter((x) => x.key !== g.key));
  const removed = removedTables(room, dayDoc).map((t) => ({ ...t, removed: true }));
  const all = [...next.tables, ...removed];
  const offPlan = groups.flatMap((g) => g.tables).filter((n) => !all.some((t) => t.number === n));
  const to = inOrder ? numbersInOrder(all, hiddenTables(next, standardForDay(room, dayDoc), groups), offPlan) : new Map();
  const renamed = all.map((t) => ({ ...t, number: to.get(t.number) ?? t.number, from: usual(t) }));
  const entries = entriesOf(room, renamed);
  const now = entriesOf(room, [...planForDay(room, dayDoc).tables, ...removed]);
  return {
    standard: standardForDay(room, { tables: entries }),
    plan: normalizePlan({ ...next, tables: renamed.filter((t) => !t.removed).sort((a, b) => a.number - b.number) }),
    groups: groups.map((g) => ({ ...g, tables: tableList(g.tables.map((n) => to.get(n) ?? n)) })),
    day: sameDayTables(now, entries) ? null : { before: dayDoc?.tables || {}, tables: entries },
  };
}
