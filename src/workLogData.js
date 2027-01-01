// Le ore di lavoro sull'app (collezione workLog, un documento al giorno). Le
// scrive chi sviluppa; chi amministra vede solo le giornate confermate. Tariffa e
// cambio per il preventivo stanno in config/workBilling: chi amministra li legge
// solo se chi sviluppa ha scelto di mostrarli.
import { collection, doc, limit, onSnapshot, query, serverTimestamp, setDoc, updateDoc, where, writeBatch } from "firebase/firestore";
import { db } from "./firebase-db";
import { daysToComplete, daysToSave, proposedMinutes } from "./core/workLog.js";

export function subscribeWorkLog({ all }, onChange, onError) {
  const ref = collection(db, "workLog");
  return onSnapshot(all ? query(ref, limit(400)) : query(ref, where("confirmed", "==", true), limit(400)), (snap) => onChange(snap.docs.map((d) => ({ ...d.data(), day: d.id }))), onError);
}
/** Le giornate del file di `npm run ore`. → quante ne sono state scritte. */
export async function importWorkDays(fileDays, saved) {
  const days = daysToSave(fileDays, saved);
  const batch = writeBatch(db);
  for (const { day, minutes, agentMinutes, sessions, tokens, done, crew = null, models = null, estimated = false } of days) {
    batch.set(doc(db, "workLog", day), { minutes, agentMinutes, sessions, tokens, done, crew, models, estimated, confirmed: false, billedMinutes: 0, note: "", updatedAt: serverTimestamp() });
  }
  const completed = daysToComplete(fileDays, saved);
  for (const { day, crew, models } of completed) batch.update(doc(db, "workLog", day), { crew, models, updatedAt: serverTimestamp() });
  await batch.commit();
  return days.length + completed.length;
}
/** Conferma insieme più giornate, con le ore proposte. */
export async function confirmWorkDays(days) {
  const batch = writeBatch(db);
  for (const d of days) batch.update(doc(db, "workLog", d.day), { billedMinutes: proposedMinutes(d), confirmed: true, updatedAt: serverTimestamp() });
  await batch.commit();
}
export const confirmWorkDay = (day, { billedMinutes, note }) => updateDoc(doc(db, "workLog", day), { billedMinutes, note: note.trim(), confirmed: true, updatedAt: serverTimestamp() });
export const reopenWorkDay = (day) => updateDoc(doc(db, "workLog", day), { confirmed: false, updatedAt: serverTimestamp() });

const billingRef = () => doc(db, "config", "workBilling");
export const subscribeBilling = (onChange, onError) => onSnapshot(billingRef(), (snap) => onChange(snap.data() || null),
  (err) => (err.code === "permission-denied" ? onChange(null) : onError(err))); // non mostrata: per chi guarda è come se non ci fosse
export const saveBilling = (billing) => setDoc(billingRef(), billing);
