// L'HACCP (repo HACCP-Control): stessi account, stesso progetto Firebase. È
// pubblicato anche dentro questo sito (site.config.js > haccpPath,
// scripts/build-site.js): così l'accesso e i dati salvati sul telefono sono
// gli stessi, e passando di là non si rifà il login. Se un locale lo tiene
// solo sul suo sito, il collegamento porta il nome utente (?utente=marco) e lì
// basta la password. Nessun dato sensibile: il nome compare già sullo schermo
// di accesso («Rientra come …»).
import site from "../site.config.js";
import { loginName } from "./staffUsername";

export const STAFF_URL = "/?area=staff";
export const HACCP_URL = site.haccpUrl; // il suo indirizzo, da scrivere sugli scontrini

export function haccpLink(email) {
  if (import.meta.env.VITE_WITHOUT_HACCP) return null; // un sito di prova senza l'HACCP accanto
  if (site.haccpPath) return site.haccpPath;
  const user = loginName(email);
  return user && HACCP_URL ? `${HACCP_URL}?utente=${encodeURIComponent(user)}` : HACCP_URL;
}
