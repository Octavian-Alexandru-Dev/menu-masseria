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
import { doc, onSnapshot, setDoc, runTransaction, serverTimestamp } from "firebase/firestore";
import { db } from "./firebase-db";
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

// Prenota la stampa automatica di `day` (dayKey): true solo per la prima
// cassa che ci arriva quel giorno.
export async function claimAutoPrintDay(day) {
  return runTransaction(db, async (tx) => {
    const snap = await tx.get(runRef());
    if (snap.exists() && snap.data().day === day) return false;
    tx.set(runRef(), { day, at: serverTimestamp() });
    return true;
  });
}
