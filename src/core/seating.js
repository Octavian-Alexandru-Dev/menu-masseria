// Dinamiche della sala: chi sta a quale tavolo e cosa succede quando si
// uniscono, separano, assegnano o spostano i tavoli. Puro: prende prenotazioni,
// comande e pianta, e restituisce la decisione (i nuovi tavoli) con il testo da
// mostrare; scrive chi chiama (seatingData.js). Le regole, in parole, sono in
// docs/sala-piantina.md.
//
// "Gruppo" (party): una comanda aperta o una prenotazione ancora attesa.
import { openOrderAt, tablesLabel, tablesOf, tablesText } from "./tables.js";
import { isBooked } from "./reservations.js";
import { serviceNow, serviceOfTime } from "./service.js";
import { tableByNumber, isOneBlock, touching } from "./floorPlan.js";

export const peopleOf = (covers) => (covers?.adults || 0) + (covers?.children || 0);

const partyOfOrder = (o) => ({ key: `order:${o.id}`, kind: "order", id: o.id, name: o.tableName || "", covers: o.covers || {}, people: peopleOf(o.covers), tables: tablesOf(o), notes: o.notes || "", time: "", doc: o });
const partyOfReservation = (r) => ({ key: `reservation:${r.id}`, kind: "reservation", id: r.id, name: r.name || "", covers: r.covers || {}, people: peopleOf(r.covers), tables: tablesOf(r), notes: r.notes || "", time: r.time || "", doc: r });

export const partyName = (p) => p.name || (p.kind === "order" ? "Senza nome" : "Prenotazione senza nome");

/**
 * I gruppi di un turno. Le comande aperte contano solo per il turno in corso
 * (`live`): guardando la cena di stasera, i tavoli ancora occupati a pranzo
 * sono liberi. Una prenotazione senza orario vale per entrambi i turni.
 * Ordine: prima chi è seduto, poi per orario d'arrivo.
 */
export function partiesOf({ orders = [], reservations = [], service, live = true }) {
  const seated = live ? orders.map(partyOfOrder) : [];
  const expected = reservations.filter((r) => isBooked(r) && [null, service].includes(serviceOfTime(r.time)))
    .map(partyOfReservation).sort((a, b) => (a.time || "99").localeCompare(b.time || "99"));
  return [...seated, ...expected];
}

export const partiesAt = (parties, n) => parties.filter((p) => p.tables.includes(n));
/** Chi si vede su un tavolo: chi è seduto, altrimenti il primo che arriva. */
export const partyAt = (parties, n) => partiesAt(parties, n)[0] || null;
export const unassigned = (parties) => parties.filter((p) => p.tables.length === 0);
/** Seduti o prenotati a numeri che in pianta non ci sono: non devono sparire. */
export const offPlan = (parties, plan) => parties.filter((p) => p.tables.length > 0 && !p.tables.some((n) => tableByNumber(plan, n)));

const known = (plan, tables) => tables.map((n) => tableByNumber(plan, n)).filter(Boolean);
export const seatsAt = (plan, tables) => known(plan, tables).reduce((s, t) => s + t.seats, 0);
export const maxAt = (plan, tables) => known(plan, tables).reduce((s, t) => s + t.max, 0);

/** Persone per tavolo, in proporzione ai posti: 17 su tre tavoli da 6 → 6, 6, 5. */
export function splitPeople(plan, party) {
  const seats = party.tables.map((n) => tableByNumber(plan, n)?.seats || 1);
  const total = seats.reduce((s, n) => s + n, 0) || 1;
  const exact = seats.map((s) => (party.people * s) / total);
  const out = exact.map(Math.floor);
  let left = party.people - out.reduce((s, n) => s + n, 0);
  const order = exact.map((v, i) => [v - Math.floor(v), i]).sort((a, b) => b[0] - a[0] || a[1] - b[1]);
  for (const [, i] of order) { if (left <= 0) break; out[i] += 1; left -= 1; }
  return Object.fromEntries(party.tables.map((n, i) => [n, out[i]]));
}

/** Cosa non torna per un gruppo: testi brevi per il personale. */
export function partyProblems(plan, parties, party) {
  const out = [];
  if (party.tables.length === 0) return out;
  const missing = party.tables.filter((n) => !tableByNumber(plan, n));
  if (missing.length > 0) out.push(`${missing.length > 1 ? "I tavoli" : "Il tavolo"} ${tablesText(missing)} non ${missing.length > 1 ? "sono" : "è"} nella piantina.`);
  else {
    if (maxAt(plan, party.tables) < party.people) out.push(`Posti insufficienti: ${party.people} persone, al massimo ${maxAt(plan, party.tables)}.`);
    if (party.tables.length > 1 && !isOneBlock(plan, party.tables)) out.push(`I tavoli ${tablesText(party.tables)} sono lontani tra loro: avvicinali o separali.`);
  }
  for (const other of parties) {
    if (other.key === party.key) continue;
    const shared = other.tables.filter((n) => party.tables.includes(n));
    if (shared.length > 0) out.push(`Al ${tablesText(shared)} c'è anche ${partyName(other)}${other.time ? ` alle ${other.time}` : other.kind === "order" ? ", già seduto" : ""}.`);
  }
  return out;
}

/* --------------------------------- assegnare --------------------------------- */

/**
 * Il tavolo (o i tavoli accostati) da proporre a un gruppo: libero per tutto il
 * turno, il più piccolo che basta. [] se non ce n'è.
 */
export function suggestTables(plan, parties, party) {
  const free = plan.tables.filter((t) => partiesAt(parties, t.number).every((p) => p.key === party.key));
  const need = Math.max(1, party.people);
  const single = (field) => free.filter((t) => t[field] >= need).sort((a, b) => a[field] - b[field] || a.number - b.number)[0];
  const one = single("seats") || single("max");
  if (one) return [one.number];
  // Blocchi di tavoli già accostati, allargati un vicino alla volta.
  let best = null;
  let frontier = free.map((t) => [t]);
  const seen = new Set();
  for (let size = 2; size <= Math.min(6, free.length) && !best; size += 1) {
    const next = [];
    for (const block of frontier) {
      for (const t of free) {
        if (block.includes(t) || !block.some((b) => touching(b, t))) continue;
        const bigger = [...block, t].sort((a, b) => a.number - b.number);
        const id = bigger.map((x) => x.number).join();
        if (seen.has(id)) continue;
        seen.add(id);
        next.push(bigger);
        const seats = bigger.reduce((s, x) => s + x.max, 0);
        if (seats >= need && (!best || seats < best.seats)) best = { seats, tables: bigger.map((x) => x.number) };
      }
    }
    frontier = next;
  }
  return best?.tables || [];
}

const gap = (a, b) => Math.hypot(Math.max(0, a.x - (b.x + b.w), b.x - (a.x + a.w)), Math.max(0, a.y - (b.y + b.h), b.y - (a.y + a.h)));

/**
 * Come suggestTables, ma per chi va fatto sedere adesso: se non bastano i
 * tavoli già accostati propone i liberi più vicini tra loro (da accostare poi).
 * `start`: il tavolo già scelto a mano, da cui partire. [] se non c'è posto.
 */
export function suggestGroup(plan, parties, party, start = null) {
  const free = plan.tables.filter((t) => partiesAt(parties, t.number).every((p) => p.key === party.key));
  const first = free.find((t) => t.number === start);
  if (!first) {
    const ready = suggestTables(plan, parties, party);
    if (ready.length > 0) return ready;
  }
  const total = (block, field) => block.reduce((s, t) => s + t[field], 0);
  const grow = (seed, field) => {
    const block = [seed];
    let apart = 0;
    while (total(block, field) < party.people && block.length < free.length) {
      const [next] = free.filter((t) => !block.includes(t)).map((t) => ({ t, away: block.some((b) => touching(b, t)) ? 0 : 1 + Math.min(...block.map((b) => gap(b, t))) }))
        .sort((a, b) => a.away - b.away || a.t.number - b.t.number);
      block.push(next.t);
      apart += next.away;
    }
    return { block, apart, tight: total(block, "seats") < party.people };
  };
  // Meno tavoli possibile; a parità, comodi prima che stretti, poi vicini.
  const seeds = first ? [first] : free;
  const [best] = [...seeds.map((t) => grow(t, "seats")), ...seeds.map((t) => grow(t, "max"))]
    .filter(({ block }) => total(block, "max") >= party.people)
    .sort((a, b) => a.block.length - b.block.length || a.tight - b.tight || a.apart - b.apart);
  return best ? best.block.map((t) => t.number).sort((a, b) => a - b) : [];
}

/** Il gruppo che si sta per far sedere: una comanda non ancora aperta, o una prenotazione da avviare. */
export function arrivingParty({ adults = 0, children = 0, tableName = "", notes = "" }, reservation = null) {
  const covers = reservation?.covers || { adults, children };
  return {
    key: reservation ? `reservation:${reservation.id}` : "new", kind: "order", id: null, name: reservation?.name || tableName,
    covers, people: peopleOf(covers), tables: [], notes: reservation?.notes || notes, time: "", doc: {},
  };
}

/**
 * «Nuovo tavolo»: basta il numero scritto, o servono la piantina e più tavoli?
 * → { map: si passa dalla piantina, text: perché ("" se è solo comodo) }
 */
export function newTableStep(plan, { number, tables, people }) {
  if (!plan || plan.tables.length === 0 || people === 0) return { map: false, text: "" };
  if (!number) {
    return { map: true, text: plan.tables.some((t) => t.max >= people) ? "" : `Per ${people} persone serve più di un tavolo: sceglili sulla piantina.` };
  }
  // Un numero che in pianta non c'è: non si sa quanti posti ha.
  if (tables.some((n) => !tableByNumber(plan, n)) || maxAt(plan, tables) >= people) return { map: false, text: "" };
  const max = maxAt(plan, tables);
  return { map: true, text: `Sono ${people} persone e al ${tablesText(tables)} ce ne ${max === 1 ? "sta" : "stanno"} al massimo ${max}: aggiungi altri tavoli.` };
}

/**
 * Si può mettere questo gruppo a questi tavoli?
 * → { error } (non si può) | { warnings: [...] } (si può, da confermare se non vuoto)
 */
export function checkAssignment(plan, parties, party, tables) {
  if (tables.length === 0) {
    if (party.kind === "order" && party.tables.length > 0) return { error: "Una comanda aperta deve avere almeno un tavolo.", warnings: [] };
    return party.tables.length > 0
      ? { error: null, warnings: [`${partyName(party)} torna tra le prenotazioni da assegnare.`] }
      : { error: "Tocca uno o più tavoli sulla piantina.", warnings: [] };
  }
  const warnings = [];
  for (const other of parties) {
    if (other.key === party.key) continue;
    const shared = other.tables.filter((n) => tables.includes(n));
    if (shared.length === 0) continue;
    if (other.kind === "order" && party.kind === "order") return { error: `Il ${tablesText(shared)} è occupato da ${partyName(other)}.`, warnings: [] };
    warnings.push(other.kind === "order"
      ? `Al ${tablesText(shared)} è ancora seduto ${partyName(other)}: si potrà avviare quando avrà finito.`
      : `Il ${tablesText(shared)} è già prenotato per ${partyName(other)}${other.time ? ` alle ${other.time}` : ""}.`);
  }
  const max = maxAt(plan, tables);
  if (max < party.people) warnings.push(`Sono ${party.people} persone e qui ce ne stanno al massimo ${max}.`);
  if (tables.length > 1 && !isOneBlock(plan, tables)) warnings.push(`I tavoli ${tablesText(tables)} non sono vicini: ricordati di accostarli.`);
  return { error: null, warnings };
}

/* --------------------------------- unire --------------------------------- */

/**
 * Tavoli `moved` appena accostati a `neighbors`: a chi andrebbero uniti?
 * null = niente da chiedere (tutti liberi, o già dello stesso gruppo).
 * → { party, tables } | { conflict: [gruppo, gruppo] }
 */
export function joinProposal(parties, moved, neighbors) {
  const near = neighbors.map((n) => ({ n, party: partyAt(parties, n) }));
  const mine = partyAt(parties, moved[0]);
  if (mine) {
    const free = near.filter((x) => !x.party).map((x) => x.n);
    if (free.length > 0) return { party: mine, tables: [...mine.tables, ...free] };
    const other = near.find((x) => x.party && x.party.key !== mine.key);
    return other ? { conflict: [mine, other.party] } : null;
  }
  const hosts = [...new Set(near.map((x) => x.party).filter(Boolean))];
  if (hosts.length === 0) return null;
  if (hosts.length > 1) return { conflict: hosts.slice(0, 2) };
  return { party: hosts[0], tables: [...hosts[0].tables, ...moved] };
}

/* -------------------------------- separare -------------------------------- */

/**
 * Si toglie il tavolo `removed` a un gruppo. Se quelli che restano bastano, il
 * gruppo ci rimane; se non bastano, una prenotazione torna intera tra quelle da
 * assegnare (non la si lascia a metà), mentre chi è già seduto resta dov'è, con
 * l'avviso che i posti non bastano. L'ultimo tavolo di una comanda non si toglie.
 * → { tables, outcome: "kept" | "unassigned" | "tight" | "impossible", message }
 */
export function removeTable(plan, party, removed) {
  const rest = party.tables.filter((n) => n !== removed);
  const name = partyName(party);
  const where = `${rest.length > 1 ? "ai tavoli" : "al tavolo"} ${tablesText(rest)}`;
  if (party.kind === "order" && rest.length === 0) return { tables: party.tables, outcome: "impossible", message: `${name} è seduto: spostalo su un altro tavolo, o chiudi il conto.` };
  if (rest.length > 0 && maxAt(plan, rest) >= party.people) return { tables: rest, outcome: "kept", message: `${name} (${party.people} persone) resta ${where}.` };
  if (party.kind === "order") return { tables: rest, outcome: "tight", message: `${name} resta ${where}, ma sono ${party.people} persone per ${maxAt(plan, rest)} posti al massimo.` };
  return { tables: [], outcome: "unassigned", message: `${rest.length > 0 ? `Per ${party.people} persone ${where} non c'è posto. ` : ""}${name} torna tra le prenotazioni da assegnare.` };
}

/** Come si può sciogliere un gruppo: ogni voce è un pulsante. */
export function separationChoices(plan, party) {
  if (party.kind === "reservation") {
    return [
      ...party.tables.filter((n) => (tableByNumber(plan, n)?.max || 0) >= party.people).map((n) => ({ tables: [n], label: `Resta solo al ${n}` })),
      { tables: [], label: "Torna da assegnare" },
    ];
  }
  return party.tables.map((n) => ({ tables: [n], label: `Resta solo al ${n}`, tight: (tableByNumber(plan, n)?.max || 0) < party.people }));
}

/* ------------------------- cosa si vede sulla piantina ------------------------- */

/** Stati di un tavolo, nell'ordine della legenda (colori in FloorMap.jsx). */
export const TABLE_STATES = {
  free: { many: "Liberi", one: "Libero" },
  arriving: { many: "In arrivo", one: "In arrivo" },
  toOrder: { many: "Da ordinare", one: "Da ordinare" },
  served: { many: "Comanda inviata", one: "Comanda inviata" },
  bill: { many: "Preconto", one: "Preconto" },
  problem: { many: "Comanda non stampata", one: "Comanda cucina non stampata" },
};

export function partyState(party, kitchenProblems = 0) {
  if (!party) return "free";
  if (party.kind === "reservation") return "arriving";
  if (kitchenProblems > 0) return "problem";
  const { receipt, items } = party.doc;
  if (receipt?.confirmedAt || receipt?.printedAt) return "bill";
  return (items || []).length === 0 ? "toOrder" : "served";
}

const peopleText = (n) => (n === 1 ? "1 persona" : `${n} persone`);

/** Map numero → cosa disegnare e cosa leggere ad alta voce su quel tavolo. */
export function floorInfo(plan, parties, kitchenProblemsByOrder = {}) {
  const out = new Map();
  for (const t of plan.tables) {
    const party = partyAt(parties, t.number);
    const status = partyState(party, kitchenProblemsByOrder[party?.id]);
    if (!party) {
      out.set(t.number, { status, name: "", detail: `${t.seats} posti`, time: "", people: 0, party: null, label: `Tavolo ${t.number}, libero, ${t.seats} posti` });
      continue;
    }
    const inPlan = known(plan, party.tables);
    const joined = inPlan.length > 1;
    const people = splitPeople(plan, party)[t.number];
    const topmost = [...inPlan].sort((a, b) => a.y - b.y || a.x - b.x)[0];
    const alert = partyProblems(plan, parties, party).length > 0;
    out.set(t.number, {
      status, party, people, alert,
      name: joined ? "" : party.name, detail: `${people} pers.`, time: party.time,
      badge: joined && t.number === topmost?.number ? `${partyName(party)} · ${party.people}` : null,
      label: `Tavolo ${t.number}, ${partyName(party)}, ${peopleText(party.people)}, ${TABLE_STATES[status].one}${party.time ? ` alle ${party.time}` : ""}${joined ? `, unito: ${tablesText(party.tables)}` : ""}${alert ? ", da controllare" : ""}`,
    });
  }
  return out;
}

/* ---------------------------- aprire e avviare ---------------------------- */

/** "Avvia" non basta da solo: manca il tavolo, o uno dei suoi è già occupato. */
export const needsTableChoice = (reservation, orders) => tablesOf(reservation).length === 0 || Boolean(openOrderAt(orders, tablesOf(reservation)));

/** Una prenotazione dello stesso turno che aspetta uno di questi tavoli. */
export const bookedAt = (reservations, tables, exceptId = null, now = new Date()) => reservations
  .find((r) => r.id !== exceptId && isBooked(r) && [null, serviceNow(now).service].includes(serviceOfTime(r.time)) && tablesOf(r).some((n) => tables.includes(n))) || null;
export const bookedText = (r) => `${tablesLabel(r)}: prenotato per ${r.name || "un cliente"}${r.time ? ` alle ${r.time}` : ""}.`;

export function occupiedText(order, tables) {
  const busy = tablesOf(order).filter((n) => tables.includes(n));
  return busy.length > 1 ? `I tavoli ${tablesText(busy)} sono già aperti.` : `Il tavolo ${tablesText(busy)} è già aperto.`;
}
