// Cosa si può fare a un tavolo della piantina: le voci della tendina che si apre
// tenendolo premuto (floor/TableMenu.jsx). Puro. Una voce nuova è una riga qui, con
// la sua azione in FloorScreen.jsx.
//
// Situazione: { party: "order" | "reservation" | null, live: è il turno in
// corso, today, joined: sono più tavoli uniti, near: i tavoli accanto a cui si può
// unire (core/seating.js > joinable), use: a cosa serve, se non è per i clienti }
// each: una voce per ognuna delle cose che dà (`arg`), label la scrive.
import { TABLE_USES } from "./floorPlan.js";

const order = (s) => s.party === "order";
const booked = (s) => s.party === "reservation";
const anyone = (s) => Boolean(s.party);
const nobody = (s) => !s.party;

export const TABLE_ACTIONS = [
  { key: "open", label: "Apri la comanda", main: true, when: order },
  { key: "arrived", label: "Sono arrivati", main: true, when: (s) => booked(s) && s.today },
  { key: "guests", label: "Apri il tavolo", main: true, when: (s) => nobody(s) && s.live && !s.use },
  { key: "move", label: "Cambia tavolo", when: anyone },
  { key: "people", label: "Persone e sedie", when: () => true },
  { key: "booking", label: "Vedi la prenotazione", when: booked },
  { key: "turn", label: "Gira", when: () => true },
  { key: "number", label: "Cambia numero", when: () => true },
  { key: "join", each: (s) => s.near || [], label: (n) => `Unisci al ${n}` },
  { key: "split", label: "Separa", when: (s) => s.joined },
  { key: "use", each: (s) => (nobody(s) && !s.joined ? Object.keys(TABLE_USES) : []), label: (use, s) => (s.use === use ? `Non è più il ${TABLE_USES[use].label.toLowerCase()}` : TABLE_USES[use].label) },
  { key: "unseat", label: "Togli dal tavolo", when: booked },
  { key: "cancel", label: "Cancella il tavolo", danger: true, when: order, needs: "tables.cancel" },
  { key: "remove", label: "Togli dalla sala", danger: true, when: nobody },
];

/** can: cosa può fare chi guarda (core/permissions.js). */
export const tableActions = (situation, can = () => true) => TABLE_ACTIONS.filter((a) => !a.needs || can(a.needs))
  .flatMap((a) => (a.each ? a.each(situation).map((arg) => ({ ...a, arg, label: a.label(arg, situation) })) : a.when(situation) ? [a] : []));

/**
 * Cancellare una comanda aperta: vuota si fa subito (si annulla), con dei piatti
 * si chiede. pending: scelti su questo dispositivo e non ancora inviati.
 * → il testo della domanda, o null
 */
export function cancelQuestion(doc, pending = 0) {
  const sent = (doc.items || []).reduce((n, l) => n + (l.quantity || 0), 0);
  const dishes = (n) => (n === 1 ? "1 piatto" : `${n} piatti`);
  if (sent > 0) return `Ha già ${dishes(sent)} in comanda: il conto sparisce e non entra nello storico. Se hanno pagato, chiudi il conto dalla comanda.`;
  if (pending === 0) return null;
  return pending === 1 ? "C'è 1 piatto scelto e non ancora inviato." : `Ci sono ${pending} piatti scelti e non ancora inviati.`;
}
