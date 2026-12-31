// I tocchi sommati, nel database (forma dei dati in core/usage.js):
//  - config/usage: { enabled }, lo decide un amministratore;
//  - usage/{settimana}_{dispositivo}: { week, device, screens, updatedAt }.
import { collection, deleteDoc, doc, increment, onSnapshot, serverTimestamp, setDoc } from "firebase/firestore";
import { db } from "./firebase-db";
import { DOCUMENTS } from "./legalData";
import { expiredUsage, usageId, weekStart } from "./core/usage.js";

/** Come l'entrata automatica: prima l'informativa deve dirlo a chi lavora (docs/legale.md). */
export const USAGE_AVAILABLE = DOCUMENTS.length > 0;

const configRef = () => doc(db, "config", "usage");
export const subscribeUsageOn = (onChange, onError) => onSnapshot(configRef(), (snap) => onChange(snap.data()?.enabled === true), onError);
export const saveUsageOn = (enabled) => setDoc(configRef(), { enabled });

const added = (value) => (typeof value === "number" ? increment(value) : Object.fromEntries(Object.entries(value).map(([k, v]) => [k, added(v)])));
export function saveUsage(device, screens, now = new Date()) {
  const week = weekStart(now);
  return setDoc(doc(db, "usage", usageId(week, device)), { week, device, screens: added(screens), updatedAt: serverTimestamp() }, { merge: true });
}
export const subscribeUsage = (onChange, onError) => onSnapshot(collection(db, "usage"), (snap) => onChange(snap.docs.map((d) => ({ id: d.id, ...d.data() }))), onError);
export const removeExpiredUsage = (docs) => Promise.all(expiredUsage(docs, new Date()).map((d) => deleteDoc(doc(db, "usage", d.id))));
