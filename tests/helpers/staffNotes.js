// Note per la sala (collezione staffNotes) sull'emulatore: scritte "da un
// altro dispositivo" e pulizia per prefisso del testo.
import { collection, getDocs, deleteDoc, doc, setDoc, serverTimestamp } from "firebase/firestore";
import { getAuth } from "firebase/auth";
import { waiterDb } from "./emulatorApp.js";

export async function addStaffNoteRemotely(text, { showUntil = null } = {}) {
  const db = await waiterDb();
  const by = { uid: getAuth(db.app).currentUser.uid, name: "Collega" };
  const ref = doc(collection(db, "staffNotes"));
  await setDoc(ref, { text, showUntil, createdAt: serverTimestamp(), createdBy: by, updatedAt: serverTimestamp(), updatedBy: by });
  return ref.id;
}

export async function findStaffNotes(prefix) {
  const db = await waiterDb();
  const snap = await getDocs(collection(db, "staffNotes"));
  return snap.docs.map((d) => ({ id: d.id, ...d.data() })).filter((n) => String(n.text || "").startsWith(prefix));
}

// Best-effort, come firestore-cleanup.js: non deve mai far fallire un test.
export async function deleteStaffNotesByPrefix(prefix) {
  try {
    const db = await waiterDb();
    await Promise.all((await findStaffNotes(prefix)).map((n) => deleteDoc(doc(db, "staffNotes", n.id))));
  } catch (err) {
    console.warn("[test] pulizia note per la sala non riuscita:", err?.message);
  }
}
