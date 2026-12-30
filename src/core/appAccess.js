// Passare tra menù, HACCP e assistente senza riscrivere la password. Puro: qui
// si decide, src/appAccess.js parla con l'assistente e con Firebase. Come
// funziona: docs/accesso-unico.md.
const CODE = /^[\w%-]{20,400}$/;

/** Cosa porta l'indirizzo: #accesso=<codice> da un'altra app, #reimposta=<codice> per la password. */
export function readHash(hash) {
  const [, kind, value] = /^#(accesso|reimposta)=(.+)$/.exec(hash || "") || [];
  if (!kind || !CODE.test(value)) return null;
  return { kind, code: decodeURIComponent(value) };
}

/** Le app a cui si può essere rimandati (?collega=…): nessun indirizzo libero. */
export const LINKED_APPS = { haccp: "HACCP", assistente: "Assistente" };
export const linkedApp = (id) => (Object.hasOwn(LINKED_APPS, id || "") ? id : null);

const originOf = (url) => { try { return new URL(url).origin; } catch { return null; } };
export const isOurSite = (referrer, urls) => Boolean(originOf(referrer)) && urls.some((u) => originOf(u) === originOf(referrer));

/**
 * Cosa fare con un codice: "ignore" (è già la persona giusta), "enter" (da solo)
 * o "ask". Si chiede se non si arriva da una nostra app, o se si è già dentro
 * come un altro: un collegamento ricevuto non deve far entrare nel posto di chi l'ha mandato.
 */
export function accessStep({ currentUid, codeUid, trusted }) {
  if (currentUid && currentUid === codeUid) return "ignore";
  return trusted && !currentUid ? "enter" : "ask";
}
