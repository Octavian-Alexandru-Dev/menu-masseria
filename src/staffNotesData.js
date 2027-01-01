// Note per la sala (collezione staffNotes): lettura e scrittura dall'area
// staff. Le regole su cosa è valido e fino a quando si vede stanno in
// src/core/staffNotes.js; le scrive tutto il personale (firestore.rules).
import { collection, deleteDoc, doc, limit, onSnapshot, query, serverTimestamp, setDoc, updateDoc } from "firebase/firestore";
import { db } from "./firebase-db";
import { auth } from "./firebase-auth";
import { normalizeStaffNote, expiredStaffNotes, serviceDay } from "./core/staffNotes";

const notesRef = () => collection(db, "staffNotes");

export function subscribeStaffNotes(onChange, onError) {
  let cleaned = false;
  return onSnapshot(query(notesRef(), limit(50)), (snap) => {
    const notes = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    onChange(notes);
    // Pulizia delle note scadute da giorni, una volta per apertura (chi arriva prima).
    if (cleaned || snap.metadata.fromCache) return;
    cleaned = true;
    expiredStaffNotes(notes).forEach((n) => deleteStaffNote(n.id).catch(() => {}));
  }, onError);
}

/** Salva una nota (nuova se manca `existing`). onlyToday: sparisce a fine giornata. */
export async function saveStaffNote({ text, onlyToday, authorName }, existing = null) {
  const { value, error } = normalizeStaffNote(text);
  if (error) throw new Error(error);
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error("Accesso scaduto: rientra e riprova.");
  const by = { uid, name: authorName || "" };
  const fields = { text: value, showUntil: onlyToday ? serviceDay() : null, updatedAt: serverTimestamp(), updatedBy: by };
  if (existing) await updateDoc(doc(db, "staffNotes", existing.id), fields);
  else await setDoc(doc(notesRef()), { ...fields, createdAt: serverTimestamp(), createdBy: by });
}

export function deleteStaffNote(id) {
  return deleteDoc(doc(db, "staffNotes", id));
}
