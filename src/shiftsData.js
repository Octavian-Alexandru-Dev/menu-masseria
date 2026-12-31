// Turni e ore su Firestore (forma dei dati e conti in core/shifts.js).
// Chi timbra scrive l'ora del server, mai quella del telefono.
import { collection, deleteDoc, doc, getDocs, onSnapshot, query, runTransaction, serverTimestamp, setDoc, where, writeBatch } from "firebase/firestore";
import { db } from "./firebase-db";
import { auth } from "./firebase-auth";
import { workDay } from "./core/shifts.js";

const rows = (snap) => snap.docs.map((d) => ({ id: d.id, ...d.data({ serverTimestamps: "estimate" }) }));
const me = () => ({ uid: auth.currentUser?.uid || null });
const clockRef = (uid) => doc(db, "shiftClocks", uid);

/** Chi è al lavoro: tutti, o solo una persona (uid). */
export const subscribeClocks = (uid, onChange, onError) => (uid
  ? onSnapshot(clockRef(uid), (snap) => onChange(snap.exists() ? [{ id: snap.id, ...snap.data({ serverTimestamps: "estimate" }) }] : []), onError)
  : onSnapshot(collection(db, "shiftClocks"), (snap) => onChange(rows(snap)), onError));

// I totali non si mostrano a metà: la copia sul dispositivo ha solo i giorni già
// guardati. Si aspetta il server, tranne quando la rete non c'è.
const whole = (q, onChange, onError) => onSnapshot(q, { includeMetadataChanges: true }, (snap) => { if (!snap.metadata.fromCache || !globalThis.navigator.onLine) onChange(rows(snap)); }, onError);

/** Le ore fatte tra due giorni compresi. Le proprie si leggono mese per mese: senza un indice in più. */
export function subscribeShifts({ from, to, uid = null }, onChange, onError) {
  if (!uid) return whole(query(collection(db, "shifts"), where("day", ">=", from), where("day", "<=", to)), onChange, onError);
  const months = [...new Set([from.slice(0, 7), to.slice(0, 7)])];
  const parts = months.map(() => null);
  const stops = months.map((month, i) => whole(query(collection(db, "shifts"), where("uid", "==", uid), where("month", "==", month)), (list) => {
    parts[i] = list;
    if (parts.every(Boolean)) onChange(parts.flat().filter((s) => s.day >= from && s.day <= to));
  }, onError));
  return () => stops.forEach((stop) => stop());
}
export const subscribeRota = ({ from, to }, onChange, onError) => whole(query(collection(db, "rota"), where("day", ">=", from), where("day", "<=", to)), onChange, onError);
/** { uid: centesimi all'ora } */
export const subscribePay = (onChange, onError) => onSnapshot(collection(db, "staffPay"), (snap) => onChange(Object.fromEntries(snap.docs.map((d) => [d.id, d.data().hourlyCents || 0]))), onError);
export const savePay = (uid, hourlyCents) => setDoc(doc(db, "staffPay", uid), { hourlyCents, updatedAt: serverTimestamp(), updatedBy: me() });

export class ClockError extends Error { forPeople = true; }

/** Entra: premuto su due telefoni insieme vale una volta sola. source: "wifi" se l'ha segnata l'app da sola; "phone" con start: l'ora proposta dal telefono e confermata. */
export const clockIn = ({ uid, name, source = null, start = null }) => runTransaction(db, async (tx) => {
  if ((await tx.get(clockRef(uid))).exists()) throw new ClockError(`${name} è già al lavoro.`);
  tx.set(clockRef(uid), { uid, name, start: start || serverTimestamp(), shift: doc(collection(db, "shifts")).id, ...(source && { source }) });
});
/** Toglie la propria entrata segnata da sola, nei primi minuti (canUndo in core/arrival.js). */
export const undoClockIn = (uid) => deleteDoc(clockRef(uid));
/** Esce: nasce il turno fatto e si libera l'orologio, insieme o niente. at: era uscito prima, senza segnarlo. */
export const clockOut = ({ uid, name }, at = null) => runTransaction(db, async (tx) => {
  const snap = await tx.get(clockRef(uid));
  if (!snap.exists()) throw new ClockError(`${name} risulta già uscito.`);
  const { start, shift, source = "clock" } = snap.data();
  const day = workDay(start.toDate());
  tx.set(doc(db, "shifts", shift), { uid, name, day, month: day.slice(0, 7), start, end: at || serverTimestamp(), breakMinutes: 0, note: "", source, updatedAt: serverTimestamp(), updatedBy: me() });
  tx.delete(clockRef(uid));
});

export const saveShift = (id, shift) => setDoc(id ? doc(db, "shifts", id) : doc(collection(db, "shifts")), { ...shift, updatedAt: serverTimestamp(), updatedBy: me() });
export const deleteShift = (id) => deleteDoc(doc(db, "shifts", id));

export const saveRota = (id, { uid, name, day, from, to }) => setDoc(id ? doc(db, "rota", id) : doc(collection(db, "rota")), { uid, name, day, from, to });
export const deleteRota = (id) => deleteDoc(doc(db, "rota", id));
/** Copia i turni di una settimana nella successiva, dove non c'è già lo stesso. → quanti */
export async function copyRota(list, toDay) {
  const batch = writeBatch(db);
  const days = list.map((r) => toDay(r.day));
  if (days.length === 0) return 0;
  const there = rows(await getDocs(query(collection(db, "rota"), where("day", ">=", [...days].sort()[0]), where("day", "<=", [...days].sort().at(-1)))));
  const fresh = list.map(({ uid, name, from, to }, i) => ({ uid, name, from, to, day: days[i] })).filter((r) => !there.some((x) => x.uid === r.uid && x.day === r.day && x.from === r.from));
  fresh.forEach((r) => batch.set(doc(collection(db, "rota")), r));
  await batch.commit();
  return fresh.length;
}

export function shiftErrorText(err) {
  if (err?.forPeople) return err.message;
  console.error("[personale] Non salvato:", err);
  return err?.code === "permission-denied" ? "Non hai il permesso di farlo." : "Non salvato: controlla la connessione e riprova.";
}
