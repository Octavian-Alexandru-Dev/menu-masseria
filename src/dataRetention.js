// Pulizia giornaliera dei dati dei clienti, e dei nomi del personale dopo un anno (regole in core/retention.js). Nessun
// processo sul server: la fa il primo dispositivo che apre l'area staff, uno solo
// per tutto il locale, così non si rileggono gli stessi dati da ogni telefono.
// L'ultimo giorno fatto sta in printRuns/pulizia-dati, come per le stampe
// automatiche; se non riesce si libera il posto e ci prova un altro dispositivo.
import { doc, runTransaction, serverTimestamp, setDoc } from "firebase/firestore";
import { db } from "./firebase-db";
import { serverNow } from "./firebase-auth";
import { forgetExpiredOrders, forgetWaiters } from "./orders";
import { deleteExpiredReservations, forgetAuthors, forgetExpiredGuests } from "./reservationsData";
import { cleanupExpiredRequests } from "./customerRequestsData";
import { deleteOldFloorDays } from "./floorPlanData";
import { dateKey } from "./core/reservations.js";

const STORAGE_KEY = "mdp-daily-cleanup";
const TASKS = [deleteExpiredReservations, forgetExpiredGuests, forgetExpiredOrders, deleteOldFloorDays, cleanupExpiredRequests, forgetWaiters, forgetAuthors];
const NEVER = "2000-01-01";
const runRef = () => doc(db, "printRuns", "pulizia-dati");
const mark = (day) => ({ day, at: serverTimestamp() });

// Un tentativo al giorno per dispositivo, anche se va male.
function firstTryToday() {
  try {
    if (localStorage.getItem(STORAGE_KEY) === dateKey()) return false;
    localStorage.setItem(STORAGE_KEY, dateKey());
  } catch { /* senza memoria locale decide il segno in comune */ }
  return true;
}

/** Prende la pulizia di `day`: l'ultimo giorno fatto prima, o null se la fa (o l'ha fatta) un altro. */
const claim = (day) => runTransaction(db, async (tx) => {
  const run = await tx.get(runRef());
  const last = run.exists() ? run.data().day : NEVER;
  if (last >= day) return null;
  tx.set(runRef(), mark(day));
  return last;
});

let running = false;
export async function runDailyCleanup() {
  if (running || !firstTryToday()) return;
  running = true;
  try {
    const now = await serverNow();
    const last = await claim(dateKey(now));
    if (last === null) return;
    const results = await Promise.allSettled(TASKS.map((task) => task(now, last)));
    const failed = results.filter((r) => r.status === "rejected");
    failed.forEach((r) => console.error("[pulizia] Dati scaduti non cancellati:", r.reason));
    if (failed.length > 0) await setDoc(runRef(), mark(last));
  } catch (err) {
    console.error("[pulizia] Pulizia giornaliera fallita:", err);
  } finally {
    running = false;
  }
}
