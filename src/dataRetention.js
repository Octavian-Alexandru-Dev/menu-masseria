// Pulizia giornaliera dei dati dei clienti (regole in core/retention.js). Nessun
// processo sul server: la fa, una volta al giorno, ogni dispositivo che apre l'area staff.
import { serverNow } from "./firebase-auth";
import { forgetExpiredOrders } from "./orders";
import { deleteExpiredReservations, forgetExpiredGuests } from "./reservationsData";
import { cleanupExpiredRequests } from "./customerRequestsData";
import { deleteOldFloorDays } from "./floorPlanData";
import { dateKey } from "./core/reservations.js";

const STORAGE_KEY = "mdp-daily-cleanup";
const TASKS = [deleteExpiredReservations, forgetExpiredGuests, forgetExpiredOrders, deleteOldFloorDays, cleanupExpiredRequests];

const doneToday = () => { try { return localStorage.getItem(STORAGE_KEY) === dateKey(); } catch { return false; } };
const markDone = () => { try { localStorage.setItem(STORAGE_KEY, dateKey()); } catch { /* si rifà alla prossima apertura */ } };

let running = false;
export async function runDailyCleanup() {
  if (running || doneToday()) return;
  running = true;
  try {
    const now = await serverNow();
    const results = await Promise.allSettled(TASKS.map((task) => task(now)));
    const failed = results.filter((r) => r.status === "rejected");
    failed.forEach((r) => console.error("[pulizia] Dati scaduti non cancellati:", r.reason));
    if (failed.length === 0) markDone();
  } catch (err) {
    console.error("[pulizia] Pulizia giornaliera fallita:", err);
  } finally {
    running = false;
  }
}
