// Google come secondo modo di entrare, accanto alla password
// (docs/accesso-unico.md, «Entrare con Google»; regole in core/googleAccess.js).
import { EmailAuthProvider, GoogleAuthProvider, getAdditionalUserInfo, linkWithPopup, reauthenticateWithCredential, signInWithPopup, signOut, unlink } from "firebase/auth";
import { auth } from "./firebase-auth";
import { getDesktopBridge } from "./desktop";
import { inAndroidApp } from "./common/androidApp";
import { isOn } from "./features";
import { GOOGLE_PROVIDER, NOT_LINKED, accessMethods, shouldInviteGoogle, signedInJustNow } from "./core/googleAccess";

/** Non alla cassa (l'account è di tutti) né nell'app Android (Google rifiuta le pagine aperte dentro un'app). */
export const googleAvailable = () => isOn("googleLogin") && !getDesktopBridge() && !inAndroidApp();

const provider = () => {
  const google = new GoogleAuthProvider();
  google.setCustomParameters({ prompt: "select_account" }); // telefoni usati da più persone
  return google;
};

// Mentre si guarda se l'account è collegato la schermata del login viene
// smontata (la sessione cambia per un attimo): il motivo del rifiuto resta qui.
let refusal = null;
const REFUSAL_SHOWN = 60_000;
export const recentRefusal = () => (refusal && Date.now() - refusal.at < REFUSAL_SHOWN ? refusal.code : null);

/**
 * Entra solo chi ha già collegato Google. Firebase creerebbe un account a
 * chiunque: quello appena nato si cancella subito (e senza scheda in `staff`
 * le regole non gli fanno leggere niente).
 */
export async function signInWithGoogle() {
  refusal = null;
  const result = await signInWithPopup(auth, provider());
  if (!getAdditionalUserInfo(result)?.isNewUser) return;
  refusal = { code: NOT_LINKED, at: Date.now() };
  await result.user.delete().catch(async (err) => {
    console.error("[google] Account non collegato rimasto senza ruolo:", err.code);
    await signOut(auth);
  });
  throw Object.assign(new Error("Google account not linked"), { code: NOT_LINKED });
}

export const myAccessMethods = () => accessMethods(auth.currentUser?.providerData);
/** Prima di collegare Google: chi trova un telefono aperto non può agganciarci il suo. */
export const confirmItsMe = (password) => reauthenticateWithCredential(auth.currentUser, EmailAuthProvider.credential(auth.currentUser.email, password));
export async function linkGoogle() { await linkWithPopup(auth.currentUser, provider()); return myAccessMethods(); }
export async function unlinkGoogle() { await unlink(auth.currentUser, GOOGLE_PROVIDER); return myAccessMethods(); }

const answeredKey = (uid) => `mdp.googleInvite.${uid}`;
const answered = (uid) => { try { return localStorage.getItem(answeredKey(uid)) === "no"; } catch { return false; } };
export const inviteToGoogle = (uid, member) => googleAvailable() && shouldInviteGoogle({ member, methods: myAccessMethods(), answered: answered(uid) });
export function declineGoogleInvite(uid) { try { localStorage.setItem(answeredKey(uid), "no"); } catch { /* senza memoria lo si chiede di nuovo */ } }
export const passwordJustTyped = () => signedInJustNow(auth.currentUser?.metadata.lastSignInTime, Date.now());
