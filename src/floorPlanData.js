// Pianta della sala su Firestore (forma dei dati in core/floorPlan.js):
//  - config/floorPlan: la sala standard e gli arredi, li cambia un amministratore;
//  - floorDays/{AAAA-MM-GG}: i soli tavoli mossi quel giorno, li muove tutto il
//    personale. Il giorno dopo il documento non c'è: si riparte dalla standard.
import { collection, deleteDoc, deleteField, doc, documentId, getDocs, onSnapshot, query, serverTimestamp, setDoc, updateDoc, where } from "firebase/firestore";
import { db } from "./firebase-db";
import { auth } from "./firebase-auth";
import { dateKey } from "./core/reservations.js";
import { retentionStart } from "./core/retention.js";
import { dayEntry, normalizePlan, serializePlan } from "./core/floorPlan.js";

const planRef = () => doc(db, "config", "floorPlan");
const dayRef = (day) => doc(db, "floorDays", day);

/** onChange riceve la pianta, o null se la sala non è ancora stata configurata. */
export function subscribeFloorPlan(onChange, onError) {
  return onSnapshot(planRef(), (snap) => onChange(normalizePlan(snap.exists() ? snap.data() : null)), onError);
}
export const saveFloorPlan = (plan) => setDoc(planRef(), serializePlan(plan));
/** Solo gli arredi: i tavoli della sala standard non si toccano. */
export const saveFurniture = (furniture) => updateDoc(planRef(), { furniture });

export function subscribeFloorDay(day, onChange, onError) {
  return onSnapshot(dayRef(day), (snap) => onChange(snap.exists() ? snap.data() : null), onError);
}

/** benches: { [id]: panca | null }, come i tavoli: solo quelle mosse quel giorno.
 *  entries: { [numero]: tavolo | null } — null lo riporta al posto standard. Un tavolo alla volta: due persone che ne spostano due diversi non si annullano. */
export function saveDayTables(day, entries, benches = {}) {
  const tables = Object.fromEntries(Object.entries(entries).map(([n, t]) => [n, t ? dayEntry({ ...t, number: Number(n) }) : deleteField()]));
  const moved = Object.fromEntries(Object.entries(benches).map(([id, b]) => [id, b ? { ...b, aside: Boolean(b.aside) } : deleteField()]));
  return setDoc(dayRef(day), { tables, ...(Object.keys(moved).length > 0 ? { benches: moved } : null), updatedAt: serverTimestamp(), updatedBy: { uid: auth.currentUser?.uid || null } }, { merge: true });
}
export const resetFloorDay = (day) => deleteDoc(dayRef(day));
/** Le sale dei giorni passati da più di 30 giorni: dicono anche chi sedeva dove (allergie, seggiolone…). */
export async function deleteOldFloorDays(now) {
  const snap = await getDocs(query(collection(db, "floorDays"), where(documentId(), "<", dateKey(retentionStart(now)))));
  await Promise.all(snap.docs.map((d) => deleteDoc(d.ref)));
}
