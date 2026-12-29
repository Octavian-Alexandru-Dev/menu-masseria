// A quale tavolo mettere una prenotazione, e perché. Ogni sistemazione
// possibile costa dei secondi di lavoro al personale: la strada con i piatti, i
// tavoli da accostare, i posti che restano vuoti… Si sceglie quella che costa
// meno, e i motivi sono quelli che l'hanno fatta vincere. Puro: lo usano l'app e
// l'assistente. Le regole, in parole: docs/sala-piantina.md, «Il tavolo scelto
// da solo».
import { boxOf, gatherTables, normalizePlan, planForDay, touching } from "./floorPlan.js";
import { partiesAt, partiesOf, partyName, peopleOf } from "./seating.js";
import { serviceOfTime } from "./service.js";
import { tablesText } from "./tables.js";

/** Portate servite di solito a ognuno (menu.tablePlanning.courses). */
export const DEFAULT_COURSES = 3;
export const MAX_COURSES = 10;

// Stime uguali per ogni locale: contano i rapporti tra loro, non il secondo esatto.
export const WORK = {
  platesPerTrip: 3, // piatti portati in un viaggio
  cmPerSecond: 100, // passo in sala
  moveTable: 90, // accostare un tavolo e poi rimetterlo a posto
  emptySeat: 60, // un posto occupato da nessuno non si può dare ad altri
  tightSeat: 300, // stare stretti: si accetta solo se tutto il resto costa molto di più
  rowSeat: 10, // un posto tolto alla fila libera più lunga, che serve ai gruppi
  metreApart: 10, // lontano da chi arriva alla stessa ora: due giri invece di uno
  changeBooking: 180, // cambiare tavolo a chi l'aveva già: solo se ne vale la pena
};
const NEAR_CM = 350; // sotto, due tavoli si servono nello stesso giro
const MAX_TABLES = 8;
const KEPT_BLOCKS = 60; // le file più promettenti da allungare, a ogni passo

export const autoTablesOn = (menu) => menu?.tablePlanning?.auto !== false;
export const coursesOf = (menu) => {
  const n = Number(menu?.tablePlanning?.courses);
  return Number.isInteger(n) && n >= 1 && n <= MAX_COURSES ? n : DEFAULT_COURSES;
};

const sum = (list, field) => list.reduce((s, x) => s + x[field], 0);
const gapCm = (a, b) => Math.hypot(Math.max(0, a.x - (b.x + b.w), b.x - (a.x + a.w)), Math.max(0, a.y - (b.y + b.h), b.y - (a.y + a.h)));
const centre = (r) => ({ x: r.x + r.w / 2, y: r.y + r.h / 2, w: 0, h: 0 });
const numbersOf = (tables) => tables.map((t) => t.number).sort((a, b) => a - b);

/* ------------------------------- le possibilità ------------------------------ */

/** I pezzi in cui si dividono dei tavoli, contando come uniti quelli accostati. */
function piecesOf(tables) {
  const left = [...tables];
  const pieces = [];
  while (left.length > 0) {
    const piece = [left.shift()];
    for (let i = 0; i < piece.length; i += 1) {
      for (let j = left.length - 1; j >= 0; j -= 1) if (touching(piece[i], left[j])) piece.push(...left.splice(j, 1));
    }
    pieces.push(piece);
  }
  return pieces;
}

/** Quanta gente sta nella fila libera più lunga: { seats, tables }. */
const longestRow = (tables) => piecesOf(tables).map((row) => ({ seats: sum(row, "max"), tables: numbersOf(row) }))
  .sort((a, b) => b.seats - a.seats)[0] || { seats: 0, tables: [] };

/** Tutti i modi sensati di far sedere `people` ai tavoli liberi: uno, più tavoli in fila, o i più vicini da accostare. */
function options(plan, free, people) {
  const enough = (block) => sum(block, "max") >= people;
  const found = new Map();
  const add = (block) => found.set(numbersOf(block).join(), block);
  let blocks = free.map((t) => [t]);
  for (let size = 1; size <= MAX_TABLES && blocks.length > 0; size += 1) {
    blocks.filter(enough).forEach(add);
    if (found.size > 0 && size > 1) break; // più tavoli del necessario non aiutano mai
    const longer = new Map();
    for (const block of blocks.filter((b) => !enough(b))) {
      const near = free.filter((t) => !block.includes(t)).map((t) => ({ t, gap: Math.min(...block.map((b) => (touching(b, t) ? 0 : gapCm(b, t)))) })).sort((a, b) => a.gap - b.gap);
      // Chi è già accostato, e i due più vicini da portare lì.
      for (const { t } of near.filter(({ gap }, i) => gap === 0 || i < 2)) longer.set(numbersOf([...block, t]).join(), [...block, t]);
    }
    const spread = (b) => piecesOf(b).length * 1000 + boxOf(b).w + boxOf(b).h;
    blocks = [...longer.values()].sort((a, b) => spread(a) - spread(b)).slice(0, KEPT_BLOCKS);
  }
  return [...found.values()].filter((block) => piecesOf(block).length === 1 || gatherTables(plan, numbersOf(block)) !== null);
}

/* ---------------------------------- i criteri --------------------------------- */

const metres = (cm) => Math.max(1, Math.round(cm / 100));
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

// Un criterio nuovo è una voce qui: quanto costa in secondi, e cosa dire quando
// è un motivo della scelta ("" se non lo è). `best`: è il migliore tra le
// possibilità dello stesso tipo.
const CRITERIA = [
  {
    key: "size",
    cost: ({ seats, people }) => (seats >= people ? (seats - people) * WORK.emptySeat : (people - seats) * WORK.tightSeat),
    why: ({ seats, people, best }) => {
      if (seats < people) return `${plural(seats, "posto comodo", "posti comodi")} per ${people}: ci si stringe un po'`;
      if (seats === people) return `${plural(seats, "posto", "posti")} per ${people}: nessuno sprecato`;
      return `${seats} posti per ${people}${best ? ": è la misura più giusta tra quelle libere" : ""}`;
    },
  },
  {
    key: "move",
    cost: ({ pieces, block }) => (pieces.length > 1 ? block.length - Math.max(...pieces.map((p) => p.length)) : 0) * WORK.moveTable,
    why: ({ pieces, block }) => {
      if (block.length === 1) return "";
      return pieces.length === 1 ? "sono già accostati: niente da spostare" : "vanno accostati: sono i più comodi da unire";
    },
  },
  {
    key: "kitchen",
    cost: ({ kitchenCm, people, courses }) => {
      if (kitchenCm === null) return 0;
      // Ogni portata si porta e si sparecchia; in più le bevande e il conto.
      const trips = Math.ceil(people / WORK.platesPerTrip) * (courses * 2 + 2);
      return (trips * 2 * kitchenCm) / WORK.cmPerSecond;
    },
    why: ({ kitchenCm, best }) => (kitchenCm === null ? "" : `a circa ${plural(metres(kitchenCm), "metro", "metri")} dalla cucina${best ? ", il più vicino tra quelli adatti" : ""}`),
  },
  {
    key: "row",
    // Sempre meno di un tavolo da spostare: tenere la fila per un gruppo che forse
    // arriva non vale accostare tavoli adesso, se ce ne sono già di uniti.
    cost: ({ rowBefore, rowAfter }) => Math.min((rowBefore.seats - rowAfter.seats) * WORK.rowSeat, WORK.moveTable - 1),
    why: ({ rowBefore, rowAfter }) => (rowBefore.tables.length > 1 && rowAfter.seats === rowBefore.seats ? `lascia libera la fila ${tablesText(rowAfter.tables)} per un gruppo grande` : ""),
  },
  {
    key: "together",
    cost: ({ friend }) => (friend ? (Math.min(friend.cm, 1000) / 100) * WORK.metreApart : 0),
    why: ({ friend }) => (friend && friend.cm <= NEAR_CM ? `vicino a ${partyName(friend.party)}, che arriva alla stessa ora: si servono in un giro solo` : ""),
  },
];

function facts(plan, free, parties, party, block, courses) {
  const box = centre(boxOf(block));
  const kitchens = plan.furniture.filter((f) => f.kind === "kitchen");
  const same = party.time ? parties.filter((p) => p.key !== party.key && p.time === party.time) : [];
  const near = same.map((p) => ({ party: p, tables: plan.tables.filter((t) => p.tables.includes(t.number)) })).filter((x) => x.tables.length > 0)
    .map((x) => ({ party: x.party, cm: Math.min(...x.tables.flatMap((t) => block.map((b) => gapCm(t, b)))) })).sort((a, b) => a.cm - b.cm)[0];
  return {
    block, people: party.people, courses, seats: sum(block, "seats"), pieces: piecesOf(block),
    kitchenCm: kitchens.length > 0 ? Math.min(...kitchens.map((k) => gapCm(k, box))) : null,
    rowBefore: longestRow(free), rowAfter: longestRow(free.filter((t) => !block.includes(t))), friend: near || null,
  };
}

const rate = (f) => Object.fromEntries(CRITERIA.map((c) => [c.key, c.cost(f)]));
const total = (costs) => Object.values(costs).reduce((s, x) => s + x, 0);

/** Quanto costa tenere un gruppo dov'è già; Infinity se lì non ci sta. */
function costAt(plan, parties, party, courses) {
  const block = plan.tables.filter((t) => party.tables.includes(t.number));
  if (block.length < party.tables.length || sum(block, "max") < party.people) return Infinity;
  const free = plan.tables.filter((t) => partiesAt(parties, t.number).every((p) => p.key === party.key));
  return total(rate(facts(plan, free, parties, party, block, courses)));
}

/** Il posto migliore per un gruppo, senza toccare gli altri: { tables, seconds, reasons } o null. */
export function bestTables(plan, parties, party, { courses = DEFAULT_COURSES } = {}) {
  if (!plan || party.people < 1) return null;
  const free = plan.tables.filter((t) => partiesAt(parties, t.number).every((p) => p.key === party.key));
  const rated = options(plan, free, party.people).map((block) => {
    const f = facts(plan, free, parties, party, block, courses);
    return { f, costs: rate(f) };
  }).sort((a, b) => total(a.costs) - total(b.costs) || a.f.block.length - b.f.block.length || a.f.block[0].number - b.f.block[0].number);
  if (rated.length === 0) return null;
  const { f, costs } = rated[0];
  const reasons = CRITERIA.map((c) => c.why({ ...f, best: rated.length > 1 && rated.every((r) => r.costs[c.key] >= costs[c.key]) })).filter(Boolean);
  return { tables: numbersOf(f.block), seconds: Math.round(total(costs)), reasons };
}

/* ------------------------------ tutto il turno ------------------------------- */

/** Prenotazioni a cui il tavolo l'ha dato l'app: si possono risistemare. Quelle scelte da una persona no. */
const movable = (p) => p.kind === "reservation" && p.doc.tablesAuto === true && p.tables.length > 0;

/**
 * Il tavolo per una prenotazione nuova (o cambiata), guardando tutto il turno:
 * se spostarne altre, sistemate dall'app, fa risparmiare lavoro o fa posto, le
 * sposta. Chi è seduto e chi è stato messo da una persona non si tocca.
 * → { tables, reasons, shifts: [{ party, tables, reasons }] } o null se non c'è posto
 */
export function planBooking(plan, parties, party, { courses = DEFAULT_COURSES } = {}) {
  if (!plan || plan.tables.length === 0 || party.people < 1) return null;
  const others = parties.filter((p) => p.key !== party.key);
  const alone = bestTables(plan, others, party, { courses });
  const free = others.filter(movable);
  const simple = alone && { ...alone, shifts: [] };
  if (free.length === 0) return simple;

  // Da capo, dal gruppo più grande: sono quelli che hanno meno scelta.
  let placed = others.filter((p) => !movable(p));
  const again = [];
  for (const p of [party, ...free].sort((a, b) => b.people - a.people || (a.time || "99").localeCompare(b.time || "99") || a.key.localeCompare(b.key))) {
    const spot = bestTables(plan, placed, p, { courses });
    if (!spot) return simple;
    again.push({ party: p, ...spot });
    placed = [...placed, { ...p, tables: spot.tables }];
  }
  const mine = again.find((x) => x.party.key === party.key);
  const shifts = again.filter((x) => x !== mine && x.tables.join() !== x.party.tables.join());
  if (alone) {
    const seated = [...others, { ...party, tables: alone.tables }];
    const now = alone.seconds + free.reduce((s, p) => s + costAt(plan, seated, p, courses), 0);
    if (now <= sum(again, "seconds") + shifts.length * WORK.changeBooking) return simple;
  }
  return { tables: mine.tables, seconds: mine.seconds, reasons: mine.reasons, shifts };
}

/**
 * Dai documenti alla proposta, uguale per app e assistente.
 * room, dayDoc: config/floorPlan e floorDays/{giorno} · orders: comande aperte ·
 * now: { day, service } (serviceNow) · booking: { id, name, date, time, covers }
 * → { status, tables, reasons, shifts }
 *   ok       ecco il tavolo
 *   full     nessun tavolo libero basta: resta da assegnare
 *   no_time  senza orario non si sa chi c'è
 *   off      spento nelle impostazioni, o la sala non è disegnata
 */
export function tableForBooking({ menu, room, dayDoc = null, reservations = [], orders = [], now, booking }) {
  const none = (status) => ({ status, tables: [], reasons: [], shifts: [] });
  const base = normalizePlan(room);
  if (!autoTablesOn(menu) || !base || base.tables.length === 0) return none("off");
  const service = serviceOfTime(booking.time);
  if (!service) return none("no_time");
  const people = peopleOf(booking.covers);
  if (people < 1) return none("off");
  const live = booking.date === now.day && service === now.service;
  const parties = partiesOf({ orders, reservations: reservations.filter((r) => r.date === booking.date), service, live });
  const party = { key: booking.id ? `reservation:${booking.id}` : "new", kind: "reservation", id: booking.id || null, name: booking.name || "", covers: booking.covers, people, tables: [], time: booking.time, notes: "", marks: [], doc: {} };
  const spot = planBooking(planForDay(base, dayDoc), parties, party, { courses: coursesOf(menu) });
  return spot ? { status: "ok", tables: spot.tables, reasons: spot.reasons, shifts: spot.shifts } : none("full");
}

/** "Rossi dal 5 al 14": chi cambia tavolo per fare posto. */
export const shiftText = ({ party, tables }) => `${partyName(party)} dal ${tablesText(party.tables)} al ${tablesText(tables)}`;

/** I motivi in una frase: "Tavolo 5: 6 posti per 5…; a circa 4 metri dalla cucina." */
export const reasonsText = (reasons) => (reasons.length > 0 ? `${reasons.join("; ")}.`.replace(/^./, (c) => c.toUpperCase()) : "");

/* -------------------------- nel documento della prenotazione -------------------------- */

/** Campi da salvare quando il tavolo l'ha scelto l'app, e quando l'ha scelto una persona. */
export const autoFields = (reasons) => ({ tablesAuto: true, tablesWhy: reasonsText(reasons) });
export const BY_HAND = { tablesAuto: false, tablesWhy: "" };
/** Una proposta (tableForBooking) nei campi della prenotazione nuova; niente se non c'è. */
export const chosenFields = (spot) => (spot?.status === "ok" ? { tables: spot.tables, ...autoFields(spot.reasons) } : {});
