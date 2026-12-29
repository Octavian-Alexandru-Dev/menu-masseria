// Cancellare un tavolo aperto (per sbaglio, o perché se ne sono andati): la
// comanda sparisce, senza passare dallo storico. Se veniva da una prenotazione,
// questa torna in attesa. «Annulla» rimette tutto com'era.
import { collection, doc, getDocs, query, runTransaction, where } from "firebase/firestore";
import { db } from "./firebase-db";
import { isBooked } from "./core/reservations.js";
import { marksOf } from "./core/seatKinds.js";
import { SeatingError } from "./seatingData";

const orderRef = (id) => doc(db, "orders", id);

/** order: com'era a video. → ciò che serve a restoreOrder */
export async function cancelOpenOrder(order) {
  const linked = (await getDocs(query(collection(db, "reservations"), where("orderId", "==", order.id)))).docs[0]?.ref || null;
  return runTransaction(db, async (tx) => {
    const snap = await tx.get(orderRef(order.id));
    const booking = linked ? await tx.get(linked) : null;
    if (!snap.exists() || snap.data().status !== "open") throw new SeatingError("Il conto di questo tavolo nel frattempo è stato chiuso.");
    if ((snap.data().items || []).length !== (order.items || []).length) throw new SeatingError("Nel frattempo la comanda è cambiata: controlla e riprova.");
    const started = booking?.exists() && booking.data().status === "started" ? booking.data() : null;
    tx.delete(snap.ref);
    if (started) tx.update(linked, { status: "confirmed", orderId: null, startedAt: null, guestMarks: marksOf(snap.data()) });
    return { id: order.id, data: snap.data(), booking: started && { id: linked.id, name: started.name || "", startedAt: started.startedAt } };
  });
}

export function restoreOrder({ id, data, booking }) {
  return runTransaction(db, async (tx) => {
    const ref = booking ? doc(db, "reservations", booking.id) : null;
    const [now, reserved] = [await tx.get(orderRef(id)), ref ? await tx.get(ref) : null];
    if (now.exists() || (ref && !isBooked(reserved.data()))) throw new SeatingError("Nel frattempo è cambiato qualcosa: non annullo.");
    tx.set(orderRef(id), data);
    if (ref) tx.update(ref, { status: "started", orderId: id, startedAt: booking.startedAt });
  });
}
