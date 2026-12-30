// Il servizio degli account comuni alle app (Automation-BOT/src/account): lo dà
// l'assistente, l'unico pezzo con un server. Se è spento o non risponde, le
// schermate nascondono quello che serve a lui.
import { EmailAuthProvider, reauthenticateWithCredential } from "firebase/auth";
import { USE_EMULATOR } from "./firebase-db";
import { auth } from "./firebase-auth";
import { ASSISTANT_URL } from "./assistantLink";
import { DOCUMENTS } from "./legalData";

// In prova si parla solo con un assistente in locale, mai con quello vero.
const SERVICE_URL = import.meta.env.VITE_ACCOUNT_URL || (USE_EMULATOR ? "http://localhost:8787" : ASSISTANT_URL);
const WAIT = 5_000;

/** L'email personale si chiede solo quando l'informativa la spiega (docs/legale.md). */
export const CONTACT_AVAILABLE = DOCUMENTS.length > 0;

export class AccountServiceError extends Error {
  constructor({ code = "OFFLINE", message = "Nessuna risposta: controlla la connessione e riprova." } = {}) { super(message); this.code = code; }
}
export async function accountCall(path, body = {}, { keepalive = false } = {}) {
  let data;
  try {
    const res = await fetch(new URL(`api/${path}`, SERVICE_URL), { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), keepalive, signal: AbortSignal.timeout(WAIT) });
    data = await res.json();
  } catch { throw new AccountServiceError(); }
  if (!data?.ok) throw new AccountServiceError(data?.error);
  return data;
}
export const myTokens = async (fresh = false) => ({ menu: await auth.currentUser.getIdToken(fresh) });
const asMe = async (path, body) => accountCall(path, { tokens: await myTokens(), ...body });

/** { accesso, email }: cosa è collegato. */
export async function accountService() {
  try { return await (await fetch(new URL("api/account/stato", SERVICE_URL), { signal: AbortSignal.timeout(WAIT) })).json(); } catch { return { accesso: false, email: false }; }
}

export const askPasswordEmail = (user) => accountCall("password/richiedi", { utente: user });
/** L'indirizzo con cui una persona sceglie una password nuova: lo ottiene solo chi la gestisce. */
export const passwordLinkFor = async (uid) => (await asMe("password/collega", { uid })).url;
export const leaveEverywhere = () => asMe("accesso/esci", { ovunque: true });

export const loadContact = async () => (await asMe("contatto/leggi")).email;
export const removeContact = () => asMe("contatto/elimina");
export const confirmContact = async (code) => (await asMe("contatto/verifica", { codice: code })).email;
export async function saveContact(email, password) {
  await reauthenticateWithCredential(auth.currentUser, EmailAuthProvider.credential(auth.currentUser.email, password));
  await accountCall("contatto/salva", { tokens: await myTokens(true), email });
}

/** { reports: [{ id, name, when, time, proposed }], email, active } */
export async function loadReports() {
  const { report, email, attivo } = await asMe("report/elenco");
  return { reports: report.map((r) => ({ id: r.id, name: r.nome, when: r.quando, time: r.ora, proposed: r.oraProposta })), email, active: attivo };
}
export const chooseReport = (id, time) => asMe("report/scegli", { report: id, ora: time });
export async function readReport(id) {
  const { titolo, righe } = await asMe("report/leggi", { report: id });
  return { title: titolo, lines: righe };
}
