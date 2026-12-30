// Passare da un'app all'altra senza password (core/appAccess.js,
// docs/accesso-unico.md): si parte con un codice, si arriva cambiandolo con
// l'accesso. Mai dalla cassa: il suo account è di tutti.
import { signInWithCustomToken } from "firebase/auth";
import site from "../site.config.js";
import { auth, signOut } from "./firebase-auth";
import { ASSISTANT_URL } from "./assistantLink";
import { accountCall, myTokens } from "./accountData";
import { isOurSite, linkedApp, readHash } from "./core/appAccess.js";
import { getDesktopBridge } from "./desktop";

const SESSION = "mdp.access";
const session = {
  get() { try { return localStorage.getItem(SESSION) || ""; } catch { return ""; } },
  set(id) { try { if (id) localStorage.setItem(SESSION, id); else localStorage.removeItem(SESSION); } catch { /* si entra lo stesso */ } },
};

/** Cosa porta l'indirizzo, letto una volta e tolto subito dalla cronologia: { kind, code } | { kind: "link", app } | null */
export function takeIncoming() {
  const { pathname, search, hash } = window.location;
  const params = new URLSearchParams(search);
  const app = linkedApp(params.get("collega"));
  const found = readHash(hash) || (app ? { kind: "link", app } : null);
  if (!found) return null;
  params.delete("collega");
  const rest = params.toString();
  window.history.replaceState(window.history.state, "", `${pathname}${rest ? `?${rest}` : ""}`);
  return getDesktopBridge() ? null : found;
}
export const cameFromOurApps = () => isOurSite(document.referrer, [site.haccpUrl, ASSISTANT_URL, window.location.href]);

export async function whoseCode(code) {
  const { uid, nome } = await accountCall("accesso/chi", { codice: code, per: "menu" });
  return { uid, name: nome };
}
export async function enterWithCode(code) {
  const { token, sessione } = await accountCall("accesso/scambio", { codice: code, per: "menu" });
  await signInWithCustomToken(auth, token);
  session.set(sessione);
}

/** Apre un'altra app già dentro; se non si può, il collegamento di sempre (href). */
export async function openApp(app, href) {
  let url = href;
  try {
    const out = await accountCall("accesso/codice", { tokens: await myTokens(), per: app, sessione: session.get() });
    session.set(out.sessione);
    url = out.url;
  } catch (err) { console.warn("[accesso] Si apre senza accesso:", err.code || err); }
  window.location.assign(url);
}

/** Uscendo di qui si esce anche dalle altre app aperte così: non si aspetta la risposta. */
export async function leaveSharedAccess() {
  const id = session.get();
  if (!id || !auth.currentUser) return;
  session.set("");
  try {
    const tokens = await Promise.race([myTokens(), new Promise((_, no) => { setTimeout(no, 1_000); })]);
    accountCall("accesso/esci", { tokens, sessione: id }, { keepalive: true }).catch(() => {});
  } catch { /* senza rete: le altre restano aperte */ }
}
/** Se nel frattempo si è usciti da un'altra app, si esce anche qui. */
export async function followSharedLogout() {
  const id = session.get();
  if (!id || !auth.currentUser) return;
  try {
    const { aperta } = await accountCall("accesso/aperta", { tokens: await myTokens(), sessione: id });
    if (aperta === false && session.get() === id) { session.set(""); await signOut(auth); }
  } catch { /* si riprova la prossima volta */ }
}
