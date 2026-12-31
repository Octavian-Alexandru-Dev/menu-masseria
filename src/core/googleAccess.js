// Entrare con Google (docs/accesso-unico.md, «Entrare con Google»). Puro.
export const GOOGLE_PROVIDER = "google.com";
export const NOT_LINKED = "google/not-linked";

/** Come può entrare questa persona: { google: email o null, password }. */
export function accessMethods(providers = []) {
  const google = providers.find((p) => p.providerId === GOOGLE_PROVIDER);
  return { google: google ? google.email || "Account Google" : null, password: providers.some((p) => p.providerId === "password") };
}

/** Si propone di collegare Google a chi è stato aggiunto da poco (staff/{uid}.inviteGoogle), finché non risponde. */
export const shouldInviteGoogle = ({ member, methods, answered }) => member?.inviteGoogle === true && !methods.google && methods.password && !answered;

const JUST_NOW = 10 * 60_000;
/** Ha appena scritto la password: inutile richiederla. */
export const signedInJustNow = (lastSignIn, now) => Math.abs(now - Date.parse(lastSignIn)) < JUST_NOW;

// Chiudere la finestra è una scelta, non un errore: nessun messaggio.
const CHANGED_MIND = new Set(["auth/popup-closed-by-user", "auth/cancelled-popup-request", "auth/user-cancelled"]);
const TEXTS = {
  [NOT_LINKED]: "Questo account Google non è collegato a nessuno. Entra con nome utente e password, poi collegalo da Profilo › Il mio account.",
  "auth/credential-already-in-use": "Questo account Google è già collegato a un'altra persona.",
  "auth/email-already-in-use": "Questo account Google è già collegato a un'altra persona.",
  "auth/provider-already-linked": "Hai già un account Google collegato.",
  "auth/popup-blocked": "Il browser ha bloccato la finestra di Google: consentila e riprova.",
  "auth/network-request-failed": "Nessuna risposta: controlla la connessione e riprova.",
  "auth/user-disabled": "Questo account è stato disattivato.",
};
export const googleErrorText = (code) => (CHANGED_MIND.has(code) ? "" : TEXTS[code] || "Google non ha risposto come previsto. Riprova, o usa nome utente e password.");
