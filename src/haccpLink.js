// Collegamento all'HACCP (repo HACCP-Control): stessa app Firebase, stessi
// account, sito separato. Le due app hanno origini diverse, quindi la
// sessione non passa da una all'altra: il link porta il nome utente
// (?utente=marco) e l'HACCP lo trova già scritto, basta la password.
// Nessun dato sensibile nell'indirizzo: il nome utente compare già sullo
// schermo di login ("Rientra come …").
import site from "../site.config.js";
import { loginName } from "./staffUsername";

export const HACCP_URL = site.haccpUrl;

export function haccpLink(email) {
  const user = loginName(email);
  return user ? `${HACCP_URL}?utente=${encodeURIComponent(user)}` : HACCP_URL;
}
