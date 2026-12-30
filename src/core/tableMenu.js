// Cosa si può fare a un tavolo della piantina: le voci della tendina che si apre
// tenendolo premuto (floor/TableMenu.jsx). Puro. Una voce nuova è una riga qui, con
// la sua azione in FloorScreen.jsx.
//
// Situazione: { party: "order" | "reservation" | null, live: è il turno in
// corso, today, joined: sono più tavoli uniti }
const order = (s) => s.party === "order";
const booked = (s) => s.party === "reservation";
const anyone = (s) => Boolean(s.party);
const nobody = (s) => !s.party;

export const TABLE_ACTIONS = [
  { key: "open", label: "Apri la comanda", main: true, when: order },
  { key: "arrived", label: "Sono arrivati", main: true, when: (s) => booked(s) && s.today },
  { key: "guests", label: "Apri il tavolo", main: true, when: (s) => nobody(s) && s.live },
  { key: "move", label: "Cambia tavolo", when: anyone },
  { key: "people", label: "Persone e sedie", when: () => true },
  { key: "booking", label: "Vedi la prenotazione", when: booked },
  { key: "turn", label: "Gira", when: () => true },
  { key: "number", label: "Cambia numero", when: () => true },
  { key: "split", label: "Separa", when: (s) => s.joined },
  { key: "unseat", label: "Togli dal tavolo", when: booked },
  { key: "cancel", label: "Cancella il tavolo", danger: true, when: order, needs: "tables.cancel" },
  { key: "remove", label: "Togli dalla sala", danger: true, when: nobody },
];

/** can: cosa può fare chi guarda (core/permissions.js). */
export const tableActions = (situation, can = () => true) => TABLE_ACTIONS.filter((a) => a.when(situation) && (!a.needs || can(a.needs)));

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
