// Password del personale. Firebase lascia cambiare la password solo a chi è
// dentro il proprio account: la persona sceglie la sua (changeMyPassword), chi
// amministra può obbligarla a farlo al prossimo accesso (askNewPassword).
// Darne una nuova a un altro (setPasswordFor) si può soltanto da un server con
// la chiave del progetto: per ora funziona solo in prova, sull'emulatore. Vedi
// docs/personale.md, «Password».
import { EmailAuthProvider, reauthenticateWithCredential, updatePassword } from "firebase/auth";
import { doc, serverTimestamp, updateDoc } from "firebase/firestore";
import { db, USE_EMULATOR } from "./firebase-db";
import { auth } from "./firebase-auth";

export const canSetPasswords = USE_EMULATOR;
const memberRef = (uid) => doc(db, "staff", uid);

export const askNewPassword = (uid, asked = true) => updateDoc(memberRef(uid), { mustChangePassword: asked });

export async function setPasswordFor(uid, password) {
  if (!canSetPasswords) throw new Error("Serve il servizio sul server");
  // Gli account sono comuni a tutti i dati di prova: qui il progetto è quello di partenza.
  const res = await fetch(`http://localhost:${import.meta.env.VITE_EMULATOR_AUTH_PORT || 9099}/identitytoolkit.googleapis.com/v1/projects/${import.meta.env.VITE_FIREBASE_PROJECT_ID}/accounts:update`, {
    method: "POST", headers: { Authorization: "Bearer owner", "Content-Type": "application/json" }, body: JSON.stringify({ localId: uid, password }),
  });
  if (!res.ok) throw new Error(`accounts:update ${res.status}`);
  await askNewPassword(uid);
}

export async function changeMyPassword(current, next) {
  const user = auth.currentUser;
  await reauthenticateWithCredential(user, EmailAuthProvider.credential(user.email, current));
  await updatePassword(user, next);
  await updateDoc(memberRef(user.uid), { mustChangePassword: false, passwordChangedAt: serverTimestamp() });
}
export const wrongPassword = (err) => ["auth/invalid-credential", "auth/wrong-password"].includes(err?.code);
