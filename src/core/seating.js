// Dinamiche della sala: chi sta a quale tavolo e cosa succede quando si
// uniscono, separano, assegnano o spostano i tavoli. Puro: prende prenotazioni,
// comande e pianta, e restituisce la decisione (i nuovi tavoli) con il testo da
// mostrare; scrive chi chiama (seatingData.js). Le regole, in parole, sono in
// docs/sala-piantina.md.
//
// "Gruppo" (party): una comanda aperta o una prenotazione ancora attesa.
import { joinedText, openOrderAt, tableList, tablesLabel, tablesOf, tablesText } from "./tables.js";
import { isBooked } from "./reservations.js";
import { serviceNow, serviceOfTime } from "./service.js";
import { marksOf } from "./seatKinds.js";
import { TABLE_USES, attachedTo, broughtTogether, gatherTables, isOneBlock, isTidy, isTogether, spreadTables, tableByNumber, touching } from "./floorPlan.js";

export const peopleOf = (covers) => (covers?.adults || 0) + (covers?.children || 0);

const partyOfOrder = (o) => ({ key: `order:${o.id}`, kind: "order", id: o.id, name: o.tableName || "", covers: o.covers || {}, people: peopleOf(o.covers), tables: tablesOf(o), notes: o.notes || "", time: "", marks: marksOf(o), doc: o });
const partyOfReservation = (r) => ({ key: `reservation:${r.id}`, kind: "reservation", id: r.id, name: r.name || "", covers: r.covers || {}, people: peopleOf(r.covers), tables: tablesOf(r), notes: r.notes || "", time: r.time || "", marks: marksOf(r), doc: r });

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

/** Tutti quelli che hanno un tavolo in quel giorno, a qualunque turno. orders: le comande aperte, solo se è oggi. */
export const partiesOfDay = ({ orders = [], reservations = [] }) => [...orders.map(partyOfOrder), ...reservations.filter(isBooked).map(partyOfReservation)];

export const partiesAt = (parties, n) => parties.filter((p) => p.tables.includes(n));
/** Chi si vede su un tavolo: chi è seduto, altrimenti il primo che arriva. */
export const partyAt = (parties, n) => partiesAt(parties, n)[0] || null;
export const unassigned = (parties) => parties.filter((p) => p.tables.length === 0);
/** Seduti o prenotati a numeri che in pianta non ci sono: non devono sparire. */
export const offPlan = (parties, plan) => parties.filter((p) => p.tables.length > 0 && !p.tables.some((n) => tableByNumber(plan, n)));

const known = (plan, tables) => tables.map((n) => tableByNumber(plan, n)).filter(Boolean);
export const seatsAt = (plan, tables) => known(plan, tables).reduce((s, t) => s + t.seats, 0);
export const maxAt = (plan, tables) => known(plan, tables).reduce((s, t) => s + t.max, 0);

/**
 * Ci stanno bene? Uno in più per tavolo (a capotavola) è normale, e un bambino
 * si stringe; di più, tra adulti, si fa solo se non c'è altro. tables: i tavoli
 */
export function fitsWell(tables, people, children = 0) {
  const total = (field) => tables.reduce((s, t) => s + t[field], 0);
  return people <= total("max") && people <= total("seats") + tables.length + children;
}
const childrenOf = (party) => party.covers?.children || 0;
/** Lo stesso, dai numeri dei tavoli e dal gruppo. */
export const partyFits = (plan, tables, party) => fitsWell(known(plan, tables), party.people, childrenOf(party));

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

/**
 * I segni (core/seatKinds.js) di chi siede a questi tavoli. Un gruppo su tavoli
 * lontani: ognuno ha i suoi, e quelli senza una sedia vanno al primo.
 */
export function marksAt(plan, party, unit) {
  const left = [...party.marks];
  const take = (numbers) => known(plan, numbers).flatMap((t) => t.places || []).flatMap((p) => { const i = p.mark ? left.indexOf(p.mark) : -1; return i < 0 ? [] : left.splice(i, 1); });
  if (unit.includes(party.tables[0])) { take(party.tables.filter((n) => !unit.includes(n))); return left; }
  return take(unit);
}
/** I segni del gruppo dopo che sono cambiati quelli di chi siede a `unit`. */
export function withMarksAt(plan, party, unit, marks) {
  const rest = [...party.marks];
  for (const m of marksAt(plan, party, unit)) rest.splice(rest.indexOf(m), 1);
  return [...rest, ...marks];
}

/** Cosa non torna per un gruppo: testi brevi per il personale. */
export function partyProblems(plan, parties, party) {
  const out = [];
  if (party.tables.length === 0) return out;
  const missing = party.tables.filter((n) => !tableByNumber(plan, n));
  if (missing.length > 0) out.push(`${missing.length > 1 ? "I tavoli" : "Il tavolo"} ${tablesText(missing)} non ${missing.length > 1 ? "sono" : "è"} nella piantina.`);
  else {
    if (maxAt(plan, party.tables) < party.people) out.push(`Posti insufficienti: ${party.people} persone, al massimo ${maxAt(plan, party.tables)}.`);
    if (party.tables.length > 1 && !isTogether(plan, party.tables)) out.push(`I tavoli ${tablesText(party.tables)} sono lontani tra loro: avvicinali o separali.`);
  }
  for (const other of parties) {
    if (other.key === party.key) continue;
    const shared = other.tables.filter((n) => party.tables.includes(n));
    if (shared.length > 0) out.push(`Al ${party.tables[0]} c'è anche ${partyName(other)}${other.time ? ` alle ${other.time}` : other.kind === "order" ? ", già seduto" : ""}.`);
  }
  return out;
}

/* --------------------------------- assegnare --------------------------------- */

/** I tavoli che un gruppo può avere: di nessun altro, e non quello della torta. */
export const tablesFor = (plan, parties, party) => plan.tables.filter((t) => !t.use && partiesAt(parties, t.number).every((p) => p.key === party.key));
const freeAt = (plan, parties) => plan.tables.filter((t) => !t.use).map((t) => t.number).filter((n) => !partyAt(parties, n));
/**
 * I tavoli da muovere perché quelli scelti diventino una tavolata. Una forma
 * fatta a mano (trascinandoli uno accanto all'altro) resta com'è.
 * everyone: tutti quelli del giorno, anche dell'altro turno (partiesOfDay)
 */
export function tablesToMove(plan, standard, everyone, tables) {
  const byHand = isOneBlock(plan, tables) && tables.some((a) => tables.some((b) => a < b && broughtTogether(plan, standard, a, b)));
  return byHand ? [] : gatherTables(plan, tables, freeAt(plan, everyone)) || [];
}

/**
 * Il tavolo (o i tavoli accostati) da proporre a un gruppo: libero per tutto il
 * turno, il più piccolo che basta. [] se non ce n'è.
 */
export function suggestTables(plan, parties, party) {
  const free = tablesFor(plan, parties, party);
  const need = Math.max(1, party.people);
  const well = (block) => fitsWell(block, need, childrenOf(party));
  const single = (field, ok = () => true) => free.filter((t) => t[field] >= need && ok([t])).sort((a, b) => a[field] - b[field] || a.number - b.number)[0];
  const one = single("seats") || single("max", well);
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
        if (well(bigger) && isTidy(bigger) && (!best || seats < best.seats)) best = { seats, tables: bigger.map((x) => x.number) };
      }
    }
    frontier = next;
  }
  const tight = !best && single("max"); // stretti, piuttosto che in piedi
  return best?.tables || (tight ? [tight.number] : []);
}

const gap = (a, b) => Math.hypot(Math.max(0, a.x - (b.x + b.w), b.x - (a.x + a.w)), Math.max(0, a.y - (b.y + b.h), b.y - (a.y + a.h)));

/**
 * Come suggestTables, ma per chi va fatto sedere adesso: se non bastano i
 * tavoli già accostati propone i liberi più vicini tra loro (da accostare poi).
 * `start`: il tavolo già scelto a mano, da cui partire. [] se non c'è posto.
 */
export function suggestGroup(plan, parties, party, start = null) {
  const free = tablesFor(plan, parties, party);
  const first = free.find((t) => t.number === start);
  if (!first) {
    const ready = suggestTables(plan, parties, party);
    if (ready.length > 0 && partyFits(plan, ready, party)) return ready;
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
    return { block, apart, tight: total(block, "seats") < party.people, squeezed: !fitsWell(block, party.people, childrenOf(party)) };
  };
  // Mai pigiati se si può; poi meno tavoli possibile; a parità, comodi prima che stretti, poi vicini.
  const seeds = first ? [first] : free;
  const [best] = [...seeds.map((t) => grow(t, "seats")), ...seeds.map((t) => grow(t, "max"))]
    .filter(({ block }) => total(block, "max") >= party.people)
    .sort((a, b) => a.squeezed - b.squeezed || a.block.length - b.block.length || a.tight - b.tight || a.apart - b.apart);
  return best ? best.block.map((t) => t.number).sort((a, b) => a - b) : [];
}

/** Il gruppo che si sta per far sedere: una comanda non ancora aperta, o una prenotazione da avviare. */
export function arrivingParty({ adults = 0, children = 0, tableName = "", notes = "" }, reservation = null) {
  const covers = reservation?.covers || { adults, children };
  return {
    key: reservation ? `reservation:${reservation.id}` : "new", kind: "order", id: null, name: reservation?.name || tableName,
    covers, people: peopleOf(covers), tables: [], notes: reservation?.notes || notes, time: "", marks: marksOf(reservation), doc: {},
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
    if (other.kind === "order" && party.kind === "order") return { error: `Il ${other.tables[0]} è occupato da ${partyName(other)}.`, warnings: [] };
    warnings.push(other.kind === "order"
      ? `Al ${other.tables[0]} è ancora seduto ${partyName(other)}: si potrà avviare quando avrà finito.`
      : `Il ${other.tables[0]} è già prenotato per ${partyName(other)}${other.time ? ` alle ${other.time}` : ""}.`);
  }
  for (const t of known(plan, tables)) if (t.use) warnings.push(`Il ${t.number} è il ${TABLE_USES[t.use].label.toLowerCase()}.`);
  const max = maxAt(plan, tables);
  if (max < party.people) warnings.push(`Sono ${party.people} persone e qui ce ne stanno al massimo ${max}.`);
  if (tables.length > 1 && !isOneBlock(plan, tables) && gatherTables(plan, tables, freeAt(plan, parties)) === null) warnings.push(`I tavoli ${tablesText(tables)} non sono vicini e non c'è spazio per accostarli.`);
  return { error: null, warnings };
}

/* ----------------------------- cambiare numero ----------------------------- */

const withNumbers = (parties, change) => parties.map((party) => ({ party, tables: party.tables.map(change) })).filter(({ party, tables }) => tables.join() !== party.tables.join());

/**
 * Il tavolo `n` prende il numero `to`, solo quel giorno, e chi ci siede (o l'ha
 * prenotato) lo segue. Se quel numero c'è già, i due se lo scambiano.
 * unit: i tavoli uniti a `n` · removed: i tavoli tolti dalla sala quel giorno ·
 * parties: tutti quelli del giorno (partiesOfDay)
 * → { error } o { tables, seats, swap }, da applicare insieme (useFloor.js > apply)
 */
export function renumberTable({ plan, removed = [], parties, unit = [], n, to }) {
  if (!(Number.isInteger(to) && to > 0)) return { error: "Scrivi il numero nuovo." };
  if (to === n) return { error: `È già il ${n}.` };
  const smaller = unit.find((x) => x !== n && x <= to);
  if (smaller) return { error: `È unito al ${smaller}, e si vede il numero più piccolo: scegline uno sotto il ${smaller}, o prima separali.` };
  const table = tableByNumber(plan, n);
  const other = tableByNumber(plan, to) || removed.find((x) => x.number === to);
  const there = !other && partyAt(parties, n) && partyAt(parties, to);
  if (there) return { error: `Il ${to} è già di ${partyName(there)}: scegli un altro numero.` };
  return {
    error: null,
    swap: Boolean(other),
    tables: [
      { ...table, number: to, from: table.from ?? n, named: to !== (table.from ?? n) },
      other ? { ...other, number: n, from: other.from ?? to, named: n !== (other.from ?? to) } : { ...table, number: n, from: null, removed: true },
    ],
    seats: withNumbers(parties, (x) => (x === n ? to : x === to && other ? n : x)),
  };
}
/** Rimettendo la sala standard ogni tavolo riprende il suo numero, e chi ci siede lo segue. */
export const usualNumbers = (standard, parties) => withNumbers(parties, (n) => tableByNumber(standard, n)?.from ?? n);

/* ----------------------------- unire e separare ----------------------------- */

/**
 * Tavoli liberi accostati di proposito: valgono come un tavolo solo, anche se
 * ancora non ci siede nessuno. Non si salva: si vede da dove sono i tavoli.
 */
export function freeGroups(plan, standard, parties) {
  const left = new Set(freeAt(plan, parties));
  const out = [];
  for (const n of [...left]) {
    if (!left.delete(n)) continue;
    const group = [n];
    for (const a of group) for (const b of [...left]) if (broughtTogether(plan, standard, a, b)) { left.delete(b); group.push(b); }
    if (group.length > 1) out.push(group.sort((a, b) => a - b));
  }
  return out;
}

/**
 * I tavoli che insieme a questo sono un tavolo solo, in ordine: il primo è il
 * numero che si vede. Uniti = dello stesso gruppo di clienti (o liberi e
 * accostati di proposito, `loose`) e attaccati davvero.
 */
export function unitOf(plan, parties, loose, n) {
  const party = partyAt(parties, n);
  const together = party ? party.tables.filter((x) => tableByNumber(plan, x) && partyAt(parties, x)?.key === party.key) : loose.find((g) => g.includes(n)) || [n];
  return tableList(attachedTo(plan, together, n));
}

/**
 * «Separa»: un tavolo unito torna quello che era. I clienti restano al numero
 * che avevano, gli altri tavoli si liberano.
 * → { tables: mossi, seats: [{ party, tables }] }, o null se non c'è spazio
 */
export function splitUnit({ plan, standard, parties, numbers }) {
  const tables = spreadTables(plan, standard, numbers);
  if (!tables) return null;
  const [stay, ...rest] = tableList(numbers);
  const party = partyAt(parties, stay);
  return { tables, seats: party ? [{ party, tables: party.tables.filter((n) => !rest.includes(n)) }] : [] };
}

/**
 * Un tavolo, o più tavoli uniti (`moved`), è stato lasciato in un punto nuovo:
 * chi siede dove, adesso? Attaccare unisce, senza chiedere (c'è «Annulla»).
 * Due gruppi di clienti diversi non si uniscono mai: hanno due conti.
 * → { seats: [{ party, tables }] da salvare, conflict: [gruppo, gruppo] | null }
 */
export function dropEffect({ before, after, standard, parties, moved }) {
  const seats = [];
  const mine = partyAt(parties, moved[0]);
  const rest = mine ? mine.tables.filter((n) => !moved.includes(n)) : []; // suoi, ma lontani
  if (moved.some((n) => tableByNumber(after, n)?.use)) return { seats, conflict: null }; // la torta sta accanto, non insieme
  const newly = (close) => after.tables.filter((t) => !t.use).map((t) => t.number).filter((n) => !moved.includes(n) && !rest.includes(n)
    && moved.some((m) => close(after, m, n) && !close(before, m, n)));
  const hostsOf = (numbers) => [...new Map(numbers.map((n) => partyAt(parties, n)).filter(Boolean).map((p) => [p.key, p])).values()];
  const near = newly((plan, m, n) => broughtTogether(plan, standard, m, n));
  const hosts = hostsOf(near);
  if (mine) {
    if (hosts.length > 0) return { seats, conflict: [mine, hosts[0]] };
    const loose = freeGroups(after, standard, parties);
    const free = near.flatMap((n) => loose.find((g) => g.includes(n)) || [n]);
    if (free.length > 0) seats.push({ party: mine, tables: tableList([...mine.tables, ...free]) });
    return { seats, conflict: null };
  }
  if (hosts.length > 1) return { seats, conflict: hosts.slice(0, 2) };
  // Riportato accanto a un gruppo, anche proprio dove sta di solito: chi lo avvicina
  // vuole unirlo. Tra due gruppi no: non si sa a quale.
  const [host, other] = hosts.length > 0 ? hosts : hostsOf(newly((plan, m, n) => touching(tableByNumber(plan, m), tableByNumber(plan, n))));
  if (host && !other) seats.push({ party: host, tables: tableList([...host.tables, ...moved]) });
  return { seats, conflict: null };
}

/**
 * I tavoli già accostati a questo che si possono unire senza muoverli
 * («Unisci al 9»): i liberi vicini di un gruppo, o il gruppo vicino a un tavolo
 * libero. → [{ number: il numero che si legge, party, tables: quelli del gruppo dopo }]
 */
export function joinable(plan, parties, loose, n) {
  const unit = unitOf(plan, parties, loose, n);
  const party = partyAt(parties, n);
  if (unit.some((x) => tableByNumber(plan, x)?.use)) return [];
  const out = new Map();
  for (const t of plan.tables) {
    if (t.use || unit.includes(t.number) || !unit.some((x) => touching(tableByNumber(plan, x), t))) continue;
    const there = partyAt(parties, t.number);
    if (Boolean(there) === Boolean(party)) continue; // due gruppi hanno due conti; due liberi si uniscono scegliendoli
    const other = unitOf(plan, parties, loose, t.number);
    const group = party || there;
    out.set(other[0], { number: other[0], party: group, tables: tableList([...group.tables, ...(party ? other : unit)]) });
  }
  return [...out.values()];
}

/** Cosa è successo, in breve. */
export function seatsText(seats) {
  return seats.map(({ party, tables }) => (tables.length === 0 ? `${partyName(party)}: senza tavolo.` : `${partyName(party)}: tavolo ${tableList(tables)[0]}.`)).join(" ");
}

/**
 * Si sceglie dove siede un gruppo e si tocca un tavolo (`block`: con quelli
 * attaccati). Se basta da solo è fatta; se no si aggiunge a quelli scelti.
 * → { done: tavoli } | { chosen: tavoli } | { error }
 */
export function tapWhileChoosing(plan, parties, party, chosen, block) {
  const { error, warnings } = checkAssignment(plan, parties, party, block);
  if (error) return { error };
  const enough = partyFits(plan, block, party); // pigiati si può, ma si conferma
  if (enough) return warnings.length > 0 ? { chosen: block } : { done: block };
  return { chosen: block.every((n) => chosen.includes(n)) ? chosen.filter((n) => !block.includes(n)) : [...new Set([...chosen, ...block])] };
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

const topmost = (plan, tables) => [...known(plan, tables)].sort((a, b) => a.y - b.y || a.x - b.x)[0]?.number;
const peopleText = (n) => (n === 1 ? "1 persona" : `${n} persone`);

/**
 * Map numero → cosa disegnare e cosa leggere ad alta voce su quel tavolo.
 * I tavoli uniti dicono tutti la stessa cosa (unit: i loro numeri), tranne
 * `people`, le persone sedute a ciascuno. loose: freeGroups.
 */
export function floorInfo(plan, parties, kitchenProblemsByOrder = {}, loose = []) {
  const out = new Map();
  for (const t of plan.tables) {
    const party = partyAt(parties, t.number);
    const status = partyState(party, kitchenProblemsByOrder[party?.id]);
    const unit = unitOf(plan, parties, loose, t.number);
    const joined = joinedText(party ? party.tables : unit);
    if (!party) {
      const seats = seatsAt(plan, unit);
      const use = TABLE_USES[t.use];
      if (use) { out.set(t.number, { status, unit, use, name: "", detail: use.short, time: "", people: 0, marks: [], party: null, label: `Tavolo ${t.number}, ${use.label.toLowerCase()}` }); continue; }
      out.set(t.number, { status, unit, name: "", detail: `${seats} posti`, time: "", people: 0, marks: [], party: null, label: `Tavolo ${unit[0]}, libero, ${seats} posti${joined && `, ${joined}`}` });
      continue;
    }
    const split = splitPeople(plan, party);
    const alert = partyProblems(plan, parties, party).length > 0;
    out.set(t.number, {
      status, unit, party, people: split[t.number], marks: marksAt(plan, party, unit), alert, lead: unit.includes(topmost(plan, party.tables)),
      name: party.name, guests: unit.reduce((s, n) => s + split[n], 0), children: unit.includes(party.tables[0]) ? party.covers.children || 0 : 0, time: party.time,
      label: `Tavolo ${unit[0]}, ${partyName(party)}, ${peopleText(party.people)}, ${TABLE_STATES[status].one}${party.time ? ` alle ${party.time}` : ""}${joined && `, ${joined}`}${alert ? ", da controllare" : ""}`,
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
/** Chi ha prenotato uno di questi tavoli in quel giorno, a qualunque turno. */
export const bookingsAt = (reservations, tables) => reservations.filter((r) => isBooked(r) && tablesOf(r).some((n) => tables.includes(n)));
export const bookedText = (r) => `${tablesLabel(r)}: prenotato per ${r.name || "un cliente"}${r.time ? ` alle ${r.time}` : ""}.`;

export function occupiedText(order, tables) {
  const [number, ...rest] = tablesOf(order);
  const asked = tables.includes(number) ? null : rest.find((n) => tables.includes(n));
  return asked ? `Il tavolo ${asked} è unito al ${number}, che è già aperto.` : `Il tavolo ${number} è già aperto.`;
}
