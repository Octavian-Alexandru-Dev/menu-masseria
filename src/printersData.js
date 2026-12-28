// Le stampanti registrate (core/printers.js) su Firestore: config/printers. Le
// legge tutto il personale (la cassa ci stampa), le cambia un amministratore.
import { doc, onSnapshot, runTransaction } from "firebase/firestore";
import { db } from "./firebase-db";
import { normalizePrinters, withPrinter, withoutPrinter } from "./core/printers.js";

const printersRef = () => doc(db, "config", "printers");

export function subscribePrinters(onChange, onError) {
  return onSnapshot(printersRef(), (snap) => onChange(normalizePrinters(snap.exists() ? snap.data() : null)), onError);
}

const change = (edit) => runTransaction(db, async (tx) => {
  const snap = await tx.get(printersRef());
  tx.set(printersRef(), { printers: edit(normalizePrinters(snap.exists() ? snap.data() : null)) });
});
export const savePrinter = (printer) => change((list) => withPrinter(list, printer));
export const removePrinter = (id) => change((list) => withoutPrinter(list, id));
