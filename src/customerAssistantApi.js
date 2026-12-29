// Le chiamate all'assistente per i clienti (Automation-BOT, /api/canali/…):
// cosa è collegato, la chat di prova, la risposta su WhatsApp. L'accesso è il
// token dell'utente dell'area staff; le regole le controlla l'assistente.
import { auth } from "./firebase-auth";
import { ASSISTANT_URL } from "./assistantLink";

const OFFLINE = "L'assistente non risponde. Verifica la connessione e riprova.";
const forPeople = (message) => Object.assign(new Error(message), { forPeople: true });

async function call(path, body) {
  let res;
  try {
    res = await fetch(new URL(`api/canali/${path}`, ASSISTANT_URL), body
      ? { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ...body, tokens: { menu: await auth.currentUser?.getIdToken() } }) }
      : {});
  } catch {
    throw forPeople(OFFLINE);
  }
  const out = await res.json().catch(() => null);
  if (!res.ok || !out?.ok) throw forPeople(out?.error?.message || OFFLINE);
  return out;
}

/** { account, modello, canali: { whatsapp, phone } }: cosa è già collegato (sì/no). */
export const channelStatus = () => call("stato");

/** messages: [{ role, content }] → { reply, richieste } */
export const tryAssistant = (messages) => call("prova", { messages });

/** Manda al cliente la risposta alla sua richiesta, nella stessa chat WhatsApp. */
export const sendAssistantReply = (requestId) => call("rispondi", { requestId });
