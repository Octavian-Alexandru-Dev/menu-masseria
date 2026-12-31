// Chi siede dove, su Firestore: cambia i tavoli di una prenotazione o di una
// comanda aperta. Le decisioni (cosa succede separando, unendo, assegnando)
// sono in core/seating.js; qui si scrive solo se nel frattempo nessun altro
// dispositivo ha cambiato la stessa cosa.
import { doc, runTransaction, serverTimestamp, updateDoc } from "firebase/firestore";
import { db } from "./firebase-db";
import { auth } from "./firebase-auth";
import { sameDayTables } from "./core/dayRoom.js";
import { isBooked } from "./core/reservations.js";
import { tablesOf, tableFields } from "./core/tables.js";
import { BY_HAND, changeFields, changesOf } from "./core/tablePlanner.js";

/** Errore con un messaggio già pronto per il personale. */
export class SeatingError extends Error { forPeople = true; }

const COLLECTION = { order: "orders", reservation: "reservations" };
const ACTIVE = { order: (d) => d.status === "open", reservation: isBooked };
const GONE = {
  order: "Il conto di questo tavolo nel frattempo è stato chiuso.",
  reservation: "La prenotazione nel frattempo è stata avviata, annullata o eliminata.",
};

/**
 * changes: [{ party, tables }], tutti insieme o nessuno. `party` com'era a
 * video quando si è deciso (core/seating.js > partiesOf).
 */
export function changeTables(changes) {
  return runTransaction(db, async (tx) => {
    const refs = changes.map(({ party }) => doc(db, COLLECTION[party.kind], party.id));
    const snaps = await Promise.all(refs.map((ref) => tx.get(ref)));
    changes.forEach(({ party, tables }, i) => {
      const snap = snaps[i];
      if (!snap.exists() || !ACTIVE[party.kind](snap.data())) throw new SeatingError(GONE[party.kind]);
      if (tablesOf(snap.data()).join() !== party.tables.join()) throw new SeatingError("Un altro dispositivo ha appena cambiato questi tavoli: controlla e riprova.");
      if (party.kind === "order" && tables.length === 0) throw new SeatingError("Una comanda aperta deve avere almeno un tavolo.");
      // Da qui in poi quel tavolo l'ha scelto una persona: l'app non lo cambia più.
      tx.update(refs[i], { ...tableFields(tables), ...(party.kind === "reservation" ? BY_HAND : null) });
    });
  });
}

const CHANGED = "Nel frattempo un collega ha cambiato i tavoli: riprova.";

/**
 * Quello che una proposta (core/tablePlanner.js, core/roomArrangement.js) cambia
 * oltre alla prenotazione che si salva: chi cambia tavolo o numero, e la sala di
 * quel giorno. Dentro la transazione di chi la salva; le letture vanno prima
 * delle scritture: restituisce la funzione che scrive.
 */
export async function readChanges(tx, date, spot) {
  const changes = changesOf(spot);
  const dayRef = spot?.day ? doc(db, "floorDays", date) : null;
  const [room, ...snaps] = await Promise.all([dayRef && tx.get(dayRef), ...changes.map(({ party }) => tx.get(doc(db, COLLECTION.reservation, party.id)))]);
  if (room && !sameDayTables(room.data()?.tables || {}, spot.day.before)) throw new SeatingError(CHANGED);
  changes.forEach(({ party }, i) => {
    const now = snaps[i].data();
    if (!now || !isBooked(now) || Boolean(now.tablesAuto) !== Boolean(party.doc.tablesAuto) || tablesOf(now).join() !== party.tables.join()) throw new SeatingError(CHANGED);
  });
  return () => {
    changes.forEach((change, i) => tx.update(snaps[i].ref, change.fields || changeFields(change)));
    if (dayRef) tx.set(dayRef, { tables: spot.day.tables, updatedAt: serverTimestamp(), updatedBy: { uid: auth.currentUser?.uid || null } }, { mergeFields: ["tables", "updatedAt", "updatedBy"] }); // le panche del giorno restano
  };
}

/** «Disponi i tavoli»: tutta la proposta insieme, o niente. */
export const saveArrangement = (date, spot) => runTransaction(db, async (tx) => (await readChanges(tx, date, spot))());

/** La proposta al contrario, per «Annulla». */
export const reverseArrangement = (spot) => ({
  day: spot.day && { before: spot.day.tables, tables: spot.day.before }, shifts: [],
  renamed: changesOf(spot).map(({ party, tables, reasons }) => ({
    party: { ...party, tables, doc: { ...party.doc, tablesAuto: reasons ? true : party.doc.tablesAuto } }, tables: party.tables,
    fields: { ...tableFields(party.tables), tablesAuto: Boolean(party.doc.tablesAuto), tablesWhy: party.doc.tablesWhy || "" },
  })),
});

/** Chi sono le persone di un gruppo (core/seatKinds.js). Si vede subito, prima della risposta del server. */
export const saveGuestMarks = (party, guestMarks) => updateDoc(doc(db, COLLECTION[party.kind], party.id), { guestMarks });

export function seatingErrorText(err) {
  if (err instanceof SeatingError) return err.message;
  console.error("[sala] Cambio tavoli non riuscito:", err);
  return "Non salvato: controlla la connessione e riprova.";
}
