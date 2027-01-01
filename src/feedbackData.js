// Le segnalazioni nel database: `feedback` (testo, stato, risposta) e
// `feedbackAudio` (la voce, stesso id: si scarica solo se si ascolta). Regole di
// cosa è valido in core/feedback.js, accessi in firestore.rules.
import { Bytes, collection, deleteDoc, doc, getDoc, limit, onSnapshot, query, serverTimestamp, updateDoc, where, writeBatch } from "firebase/firestore";
import { db } from "./firebase-db";
import { auth } from "./firebase-auth";
import { buildFeedback, expiredAudio, newestFirst } from "./core/feedback.js";
import { APP_VERSION, currentScreen, deviceName } from "./appInfo";
import { alertDeveloper } from "./developerAlert";

const feedbackRef = () => collection(db, "feedback");
const read = (onChange) => (snap) => onChange(newestFirst(snap.docs.map((d) => ({ id: d.id, ...d.data() }))));

/** audio: { blob, seconds } o null. */
export async function sendFeedback({ kind, text, audio, authorName }) {
  const { value, error } = buildFeedback({ kind, text, audio: audio && { size: audio.blob.size, seconds: audio.seconds }, screen: currentScreen(), device: deviceName(), version: APP_VERSION });
  if (error) throw new Error(error);
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error("Accesso scaduto: rientra e riprova.");
  const ref = doc(feedbackRef());
  const batch = writeBatch(db);
  batch.set(ref, { ...value, createdAt: serverTimestamp(), updatedAt: serverTimestamp(), createdBy: { uid, name: authorName || "" } });
  if (audio) batch.set(doc(db, "feedbackAudio", ref.id), { uid, type: audio.blob.type || "audio/webm", data: Bytes.fromUint8Array(new Uint8Array(await audio.blob.arrayBuffer())), createdAt: serverTimestamp() });
  await batch.commit();
  alertDeveloper("segnalazione");
}

export const subscribeMyFeedback = (uid, onChange, onError) => onSnapshot(query(feedbackRef(), where("createdBy.uid", "==", uid), limit(100)), read(onChange), onError);
export const subscribeFeedback = (onChange, onError) => onSnapshot(query(feedbackRef(), limit(200)), read(onChange), onError);

/** La registrazione da ascoltare, o null se è stata cancellata. */
export async function loadAudio(id) {
  const snap = await getDoc(doc(db, "feedbackAudio", id));
  return snap.exists() ? new Blob([snap.data().data.toUint8Array()], { type: snap.data().type }) : null;
}

/** Solo chi sviluppa. fields: status, reply, topic, roadmapId. */
export const updateFeedback = (id, fields) => updateDoc(doc(db, "feedback", id), { ...fields, updatedAt: serverTimestamp() });

/** Le registrazioni vecchie si cancellano quando chi sviluppa apre la pagina. */
export async function removeExpiredAudio(list) {
  for (const f of expiredAudio(list)) {
    await deleteDoc(doc(db, "feedbackAudio", f.id));
    await updateDoc(doc(db, "feedback", f.id), { audioSeconds: 0 });
  }
}
