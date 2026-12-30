// Il tavolo proposto per una prenotazione: legge da Firestore sala, giorno,
// prenotazioni e comande aperte, e lo chiede a core/tablePlanner.js (le regole).
import { useEffect, useState } from "react";
import { collection, doc, getDoc, getDocs, query, where } from "firebase/firestore";
import { db } from "./firebase-db";
import { ordersRef } from "./orders";
import { serviceNow } from "./core/service.js";
import { autoTablesOn, tableForBooking } from "./core/tablePlanner.js";

const OFF = { status: "off", tables: [], reasons: [], shifts: [], renamed: [], day: null, plan: null, standard: null, parties: [] };
const docs = (snap) => snap.docs.map((d) => ({ id: d.id, ...d.data() }));

/** booking: { id?, name, date, time, covers } → la proposta di tableForBooking. Se non si riesce a leggere, nessuna proposta. */
export async function proposeTable(menu, booking) {
  if (!autoTablesOn(menu) || !booking.date) return OFF;
  try {
    const now = serviceNow();
    const [room, day, reservations, orders] = await Promise.all([
      getDoc(doc(db, "config", "floorPlan")),
      getDoc(doc(db, "floorDays", booking.date)),
      getDocs(query(collection(db, "reservations"), where("date", "==", booking.date))),
      booking.date === now.day ? getDocs(query(ordersRef(), where("status", "==", "open"))) : null,
    ]);
    return tableForBooking({ menu, booking, now, room: room.data() || null, dayDoc: day.data() || null, reservations: docs(reservations), orders: orders ? docs(orders) : [] });
  } catch (err) {
    console.error("[tavoli] Tavolo non proposto:", err);
    return OFF;
  }
}

const WAIT_MS = 250; // «+» premuto più volte: si calcola quando ci si ferma

/** La proposta mentre si compila la prenotazione; null finché si calcola. enabled: false = il tavolo lo sceglie la persona. */
export function useProposedTable(menu, { id = null, date, time, covers, enabled }) {
  const [found, setFound] = useState({ key: null, spot: null });
  const { adults, children } = covers;
  const key = [id, date, time, adults, children].join("|");
  useEffect(() => {
    if (!enabled) return undefined;
    let left = false;
    const timer = setTimeout(async () => {
      const spot = await proposeTable(menu, { id, date, time, covers: { adults, children } });
      if (!left) setFound({ key, spot });
    }, WAIT_MS);
    return () => { left = true; clearTimeout(timer); };
    // Il menù cambia oggetto a ogni aggiornamento: qui contano solo i dati della prenotazione.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, enabled]);
  return enabled && found.key === key ? found.spot : null;
}
