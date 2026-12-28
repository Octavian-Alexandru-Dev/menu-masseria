// Le stampe automatiche (core/printSchedules.js) su Firestore:
//  - config/printSchedules: cosa, quando e su quale stampante; le scrive un
//    amministratore, la cassa le scarica e le segue da sola;
//  - printRuns/{id della stampa}: l'ultimo giorno in cui è uscita.
import { doc, onSnapshot, runTransaction, serverTimestamp } from "firebase/firestore";
import { db } from "./firebase-db";
import { normalizeSchedules, schedulePayload, withSchedule, withoutSchedule } from "./core/printSchedules.js";
import { newPrintJob, queueInTransaction } from "./printJobs";

const schedulesRef = () => doc(db, "config", "printSchedules");
const runRef = (id) => doc(db, "printRuns", id);

export function subscribePrintSchedules(onChange, onError) {
  return onSnapshot(schedulesRef(), (snap) => onChange(normalizeSchedules(snap.exists() ? snap.data() : null)), onError);
}

const change = (edit) => runTransaction(db, async (tx) => {
  const snap = await tx.get(schedulesRef());
  tx.set(schedulesRef(), { schedules: edit(normalizeSchedules(snap.exists() ? snap.data() : null)) });
});
export const savePrintSchedule = (schedule) => change((list) => withSchedule(list, schedule));
export const removePrintSchedule = (id) => change((list) => withoutSchedule(list, id));

/**
 * Accoda la stampa di `day` se nessuna cassa l'ha già fatto. Il giorno segnato
 * e la stampa in coda si scrivono insieme: o tutte e due, o nessuna.
 */
export function queueScheduledPrint(schedule, day) {
  return runTransaction(db, async (tx) => {
    const run = await tx.get(runRef(schedule.id));
    if (run.exists() && run.data().day === day) return false;
    tx.set(runRef(schedule.id), { day, at: serverTimestamp() });
    queueInTransaction(tx, `auto-${schedule.id}-${day}`, newPrintJob("report", schedulePayload(schedule), { auto: true, printerId: schedule.printerId }));
    return true;
  });
}
