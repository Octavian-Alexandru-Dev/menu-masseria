// Cosa rispondere a un comando a voce in sala: il riquadro di VoiceCommand.jsx
// con ciò che è stato fatto, le domande e i pulsanti. Le azioni le dà chi lo
// usa (WaiterPanel, OrderDetail). Aggiungere piatti si fa subito e si annulla;
// inviare, aprire o chiudere un tavolo vogliono sempre un tocco.
import { hasPrivateData, spokenLinesText } from "../core/voiceCommands";
import { tableIdentity } from "../shared";

/** dishes: i piatti che si possono dire (orderableDishes): l'esempio è uno vero del menù. */
export const notUnderstood = (heard, dishes = [], askAssistant = null) => ({
  text: `Non ho capito «${heard}», o non è nel menù.${dishes.length ? ` Prova con «${dishes[0].item.name} al tavolo 5».` : ""}`, tone: "error",
  actions: askAssistant ? [{ label: "Chiedi all'assistente", onClick: () => askAssistant() }] : [],
});

/**
 * Una richiesta che qui non si fa passa intera all'assistente, che la riceve con
 * le altre ipotesi del telefono e dov'era la persona: niente da ripetere.
 * Salute delle persone e telefoni non partono mai: li scrive chi è in sala.
 * assistant: { ask(richiesta) → presa?, open() }. → il riquadro
 */
export function assistantCard(heard, others, where, assistant) {
  if (!assistant) return notUnderstood(heard);
  if ([heard, ...others].some(hasPrivateData)) return { text: `«${heard}»: non l'ho mandata all'assistente, perché parla della salute di una persona o contiene un telefono. Scrivila tu nella prenotazione o nella nota del piatto.`, tone: "error" };
  const ask = () => (assistant.ask({ testo: heard, alternative: others, contesto: where })
    ? { text: `Ci pensa l'assistente: «${heard}»`, tone: "ok" }
    : { text: `«${heard}»: serve l'assistente, che ora non risponde. Controlla la connessione.`, tone: "error", actions: [{ label: "Riprova", primary: true, onClick: ask }, { label: "Apri l'assistente", onClick: () => { assistant.open(); } }] });
  return ask();
}

/**
 * Dov'è chi parla dentro una comanda: il numero del tavolo e i piatti non ancora
 * inviati. Senza il nome del tavolo (spesso un cognome) né le note (a volte allergie).
 */
export const whereInOrder = (order, draft) => ({
  schermata: "Comanda", tavolo: order.tableNumber,
  righe: draft.map((l) => spokenLinesText([{ item: l, quantity: l.quantity }])),
});

/** Ciò che non è un comando di sala → il riquadro. Poche parole possono essere rumore: si passa solo con un tocco. */
export function otherRequestCard(command, heard, others, where, assistant, dishes) {
  const pass = () => assistantCard(heard, others, where, assistant);
  return command.type === "assistant" ? pass() : notUnderstood(heard, dishes, assistant ? pass : null);
}

/** Dentro una comanda: i piatti aggiunti, quelli in dubbio (un pulsante per ognuno), «Annulla». d: useOrderDraft. */
export function dishesCard({ lines, unclear }, d) {
  const add = (more) => { d.addDishes(more); };
  const show = (added, open) => ({
    text: added.length ? `Aggiunto: ${spokenLinesText(added)}` : "Quale di questi?",
    tone: "ok",
    groups: open.map((u) => (u.choices.length
      ? {
        label: `«${u.text}»: quale?`,
        actions: u.choices.map((c) => ({
          label: c.item.name,
          onClick: () => {
            const line = { ...c, quantity: u.quantity, notes: u.notes };
            add([line]);
            return show([...added, line], open.filter((x) => x !== u));
          },
        })),
      }
      : { label: `«${u.text}»: non lo trovo nel menù`, actions: [] })),
    actions: added.length ? [{ label: "Annulla", onClick: () => { d.takeBackDishes(added); } }] : [],
  });
  if (lines.length) add(lines);
  return show(lines, unclear);
}

/** Nell'elenco dei tavoli: piatti detti senza un tavolo, o per uno non aperto. */
export function whichTableCard(command, openOrders, { onOrder, onNew }) {
  const what = [spokenLinesText(command.lines), ...command.unclear.filter((u) => u.choices.length).map((u) => u.text)].filter(Boolean).join(", ");
  if (command.tableNumber) {
    return { text: `Il tavolo ${command.tableNumber} non è aperto. ${what}`, tone: "info", actions: [{ label: `Apri il tavolo ${command.tableNumber}`, primary: true, onClick: () => onNew(command.tableNumber, command) }] };
  }
  if (openOrders.length === 0) return { text: `Nessun tavolo aperto: aprine uno, poi ripeti. (${what})`, tone: "info" };
  const tables = [...openOrders].sort((a, b) => (a.tableNumber || 0) - (b.tableNumber || 0));
  return { text: what, tone: "info", groups: [{ label: "A quale tavolo?", actions: tables.map((o) => ({ label: tableIdentity(o).primary, onClick: () => onOrder(o.id, command) })) }] };
}
