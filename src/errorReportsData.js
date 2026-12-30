// Gli errori dell'app nel database (collezione errorReports, un documento per
// ogni errore diverso). Li scrive da solo il dispositivo di chi lavora
// (errorTracking.js), li legge chi ha il permesso «Come va l'app».
import { collection, deleteDoc, doc, increment, onSnapshot, serverTimestamp, setDoc, updateDoc } from "firebase/firestore";
import { db } from "./firebase-db";
import { auth } from "./firebase-auth";
import { errorDay, expiredErrors } from "./core/errorReports.js";
import { alertDeveloper } from "./developerAlert";

const ref = (id) => doc(db, "errorReports", id);

/** Uno in più se c'era già, altrimenti nuovo (e allora si avvisa chi sviluppa). */
export async function saveErrorReport({ id, fields }) {
  const { version, screen, device, role } = fields;
  const day = errorDay();
  try {
    await updateDoc(ref(id), { version, screen, device, role, count: increment(1), lastSeenAt: serverTimestamp(), [`days.${day}`]: increment(1) });
  } catch {
    await setDoc(ref(id), { ...fields, status: "new", statusAt: null, count: 1, days: { [day]: 1 }, firstSeenAt: serverTimestamp(), lastSeenAt: serverTimestamp() });
    alertDeveloper("errore");
  }
}

export function subscribeErrorReports(onChange, onError) {
  return onSnapshot(collection(db, "errorReports"), (snap) => onChange(snap.docs.map((d) => ({ id: d.id, ...d.data({ serverTimestamps: "estimate" }) }))), onError);
}
/** status: "new" | "doing" | "fixed". */
export const setErrorStatus = (id, status) => updateDoc(ref(id), { status, statusAt: serverTimestamp(), statusBy: auth.currentUser?.uid || "" });
/** Quelli che non si vedono da mesi: chi sviluppa li toglie aprendo la pagina. */
export const removeExpiredErrors = (reports) => Promise.all(expiredErrors(reports).map((r) => deleteDoc(ref(r.id)))).catch((err) => console.warn("[errori] Pulizia:", err?.message));
