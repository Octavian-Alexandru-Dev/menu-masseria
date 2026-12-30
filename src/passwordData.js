// Password del personale (docs/personale.md, «Password»):
//  - ognuno cambia la sua (changeMyPassword);
//  - chi l'ha dimenticata riceve un collegamento per email (sendPasswordHelp) o
//    lo inquadra dal telefono di chi gestisce il personale (accountData.js >
//    passwordLinkFor), e ne sceglie una nuova (resetPassword);
//  - chi amministra può obbligare a cambiarla al prossimo accesso (askNewPassword).
// Nessuno sceglie, vede o detta la password di un altro.
import { EmailAuthProvider, confirmPasswordReset, reauthenticateWithCredential, sendPasswordResetEmail, updatePassword, verifyPasswordResetCode } from "firebase/auth";
import { doc, serverTimestamp, updateDoc } from "firebase/firestore";
import { db } from "./firebase-db";
import { auth } from "./firebase-auth";
import { askPasswordEmail } from "./accountData";
import { staffSignIn } from "./staffSession";

const memberRef = (uid) => doc(db, "staff", uid);
const chosen = (uid) => updateDoc(memberRef(uid), { mustChangePassword: false, passwordChangedAt: serverTimestamp() });

export const askNewPassword = (uid, asked = true) => updateDoc(memberRef(uid), { mustChangePassword: asked });

export async function changeMyPassword(current, next) {
  const user = auth.currentUser;
  await reauthenticateWithCredential(user, EmailAuthProvider.credential(user.email, current));
  await updatePassword(user, next);
  await chosen(user.uid);
}
export const wrongPassword = (err) => ["auth/invalid-credential", "auth/wrong-password"].includes(err?.code);

/** "sent" | "ask" (serve chi gestisce il personale) | "offline". Non dice mai se l'account esiste. */
export async function sendPasswordHelp(user) {
  const name = user.trim();
  try { await askPasswordEmail(name); return "sent"; } catch (err) {
    if (!navigator.onLine) return "offline";
    // Un account con un'email vera la riceve da Firebase anche senza il nostro servizio.
    if (err.code === "LIMIT" || !name.includes("@")) return "ask";
  }
  try { await sendPasswordResetEmail(auth, name); return "sent"; } catch (err) { return err.code === "auth/network-request-failed" ? "offline" : "ask"; }
}

/** Con il codice del collegamento: password nuova e si entra. */
export async function resetPassword(code, next) {
  const email = await verifyPasswordResetCode(auth, code);
  await confirmPasswordReset(auth, code, next);
  const { user } = await staffSignIn(email, next);
  await chosen(user.uid).catch((err) => console.warn("[account] Password cambiata, ma non segnata:", err.code)); // account senza ruolo
}
export const resetErrorText = (err) => (["auth/expired-action-code", "auth/invalid-action-code"].includes(err?.code)
  ? "Questo collegamento è scaduto o già usato: chiedine un altro." : "Password non cambiata: controlla la connessione e riprova.");
