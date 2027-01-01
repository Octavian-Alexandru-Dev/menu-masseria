// Stampa dello stato dei registri HACCP alla cassa (scontrino con la mucca,
// vedi src/haccpStatus.js e docs/stampa-scontrini.md §2.2).
//
// Impostazioni in config/haccpPrint (Menù › Impostazioni › Stampa stato
// HACCP, dal telefono e dalla cassa): acceso/spento, giorni della settimana,
// ora. Valori iniziali chiesti dal locale: alle 11:30 tutti i giorni tranne
// il lunedì.
//
// La programma la stazione di stampa della cassa (PrintStation.jsx), senza
// server: quando arriva l'ora di un giorno scelto (o appena la cassa si
// accende, se a quell'ora era spenta) mette in coda una stampa `type:
// "haccp"`. Una sola volta al giorno anche con più casse accese: il giorno
// stampato si "prenota" con una transazione su config/haccpPrintRun.
// Giorni e ore (funzioni pure): haccpPrintTimes.js.
import { collection, doc, onSnapshot, setDoc, runTransaction, serverTimestamp } from "firebase/firestore";
import { db } from "./firebase-db";
import { auth } from "./firebase-auth";
import { normalizeHaccpPrint, isValidTime } from "./haccpPrintTimes";

export {
  WEEKDAYS, HACCP_PRINT_DEFAULTS, normalizeHaccpPrint, isValidTime, dayKey, nextPrintAt, autoPrintDue, describePrintAt,
} from "./haccpPrintTimes";

const settingsRef = () => doc(db, "config", "haccpPrint");
const runRef = () => doc(db, "config", "haccpPrintRun");

export function subscribeHaccpPrint(onChange, onError) {
  return onSnapshot(settingsRef(), (snap) => onChange(normalizeHaccpPrint(snap.exists() ? snap.data() : null)), onError);
}

export async function saveHaccpPrint({ enabled, days, time }) {
  if (!isValidTime(time)) throw new Error("Ora non valida.");
  const sorted = [...new Set(days)].sort((a, b) => a - b);
  return setDoc(settingsRef(), { enabled: !!enabled, days: sorted, time });
}

// Prenota la stampa automatica di `day` (dayKey) e mette in coda il job in
// una sola transazione: niente stato a metà se cade la rete tra i due passi.
export async function claimAutoPrintDay(day, { enqueue = false } = {}) {
  return runTransaction(db, async (tx) => {
    const snap = await tx.get(runRef());
    if (snap.exists() && snap.data().day === day) return false;
    tx.set(runRef(), { day, at: serverTimestamp() });
    if (enqueue) {
      const user = auth.currentUser;
      tx.set(doc(collection(db, "printJobs")), {
        type: "haccp",
        payload: null,
        auto: true,
        status: "pending",
        createdAt: serverTimestamp(),
        requestedBy: { uid: user?.uid || null, email: user?.email || null },
        claimedBy: null,
        claimedAt: null,
        finishedAt: null,
        error: null,
      });
    }
    return true;
  });
}
