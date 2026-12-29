// Collegamento all'assistente (repo Automation-BOT, Cloudflare Workers):
// chat che prepara comande, prenotazioni e registrazioni HACCP da
// confermare con un tocco. Stessi account; come per l'HACCP (haccpLink.js)
// il link porta il nome utente, così il login lo trova già scritto.
import site from "../site.config.js";
import { loginName } from "./staffUsername";

// VITE_ASSISTANT_URL lo cambia (prove con un assistente in locale).
export const ASSISTANT_URL = import.meta.env?.VITE_ASSISTANT_URL || site.assistantUrl;

export function assistantLink(email) {
  const user = loginName(email);
  return user ? `${ASSISTANT_URL}?utente=${encodeURIComponent(user)}` : ASSISTANT_URL;
}
