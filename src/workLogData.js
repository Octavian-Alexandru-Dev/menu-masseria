// Le ore di lavoro sull'app (collezione workLog, un documento al giorno). Le
// scrive chi sviluppa; chi amministra vede solo le giornate confermate.
import { collection, doc, onSnapshot, query, serverTimestamp, updateDoc, where, writeBatch } from "firebase/firestore";
import { db } from "./firebase-db";
import { daysToSave } from "./core/workLog.js";

export function subscribeWorkLog({ all }, onChange, onError) {
  const ref = collection(db, "workLog");
  return onSnapshot(all ? ref : query(ref, where("confirmed", "==", true)), (snap) => onChange(snap.docs.map((d) => ({ ...d.data(), day: d.id }))), onError);
}
/** Le giornate del file di `npm run ore`. → quante ne sono state scritte. */
export async function importWorkDays(fileDays, saved) {
  const days = daysToSave(fileDays, saved);
  const batch = writeBatch(db);
  for (const { day, minutes, agentMinutes, sessions, tokens, done } of days) {
    batch.set(doc(db, "workLog", day), { minutes, agentMinutes, sessions, tokens, done, confirmed: false, billedMinutes: 0, note: "", updatedAt: serverTimestamp() });
  }
  await batch.commit();
  return days.length;
}
export const confirmWorkDay = (day, { billedMinutes, note }) => updateDoc(doc(db, "workLog", day), { billedMinutes, note: note.trim(), confirmed: true, updatedAt: serverTimestamp() });
export const reopenWorkDay = (day) => updateDoc(doc(db, "workLog", day), { confirmed: false, updatedAt: serverTimestamp() });
