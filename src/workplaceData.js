// La rete del locale, per l'entrata automatica (core/arrival.js):
//  - config/workplace: { enabled }, lo decide un amministratore;
//  - config/workplaceNetwork: { v4?, v6?, at }, scritto dalla cassa.
// Il codice della rete da cui si è collegati lo dà l'assistente
// (Automation-BOT, GET /api/rete): una pagina web non può saperlo da sola. È
// cifrato, non è l'indirizzo, e l'assistente non lo conserva.
import { doc, onSnapshot, serverTimestamp, setDoc } from "firebase/firestore";
import { db, USE_EMULATOR } from "./firebase-db";
import { ASSISTANT_URL } from "./assistantLink";
import { DOCUMENTS } from "./legalData";

/** Solo dopo che l'informativa la spiega e il personale può leggerla (docs/legale.md). */
export const ARRIVAL_AVAILABLE = DOCUMENTS.length > 0;

const configRef = () => doc(db, "config", "workplace");
const networkRef = () => doc(db, "config", "workplaceNetwork");
const URL_NETWORK = import.meta.env.VITE_WORKPLACE_NETWORK_URL ?? (USE_EMULATOR ? "" : new URL("api/rete", ASSISTANT_URL).href);

export const subscribeWorkplace = (onChange, onError) => onSnapshot(configRef(), (snap) => onChange({ enabled: snap.data()?.enabled === true }), onError);
export const saveWorkplace = ({ enabled }) => setDoc(configRef(), { enabled });
export const subscribeWorkplaceNetwork = (onChange, onError) => onSnapshot(networkRef(), (snap) => onChange(snap.data({ serverTimestamps: "estimate" }) || null), onError);
export const saveWorkplaceNetwork = ({ kind, code }) => setDoc(networkRef(), { [kind]: code, at: serverTimestamp() }, { merge: true });

/** { kind: "v4" | "v6", code } della rete di questo dispositivo, o null. */
export async function readNetwork() {
  // In prova non c'è l'assistente: la rete è finta, e si cambia dal dispositivo.
  if (!URL_NETWORK) return { kind: "v4", code: localStorage.getItem("mdp.network") || "locale" };
  try {
    const res = await fetch(URL_NETWORK, { cache: "no-store" });
    const { tipo, codice } = res.ok ? await res.json() : {};
    return codice ? { kind: tipo, code: codice } : null;
  } catch { return null; } // senza rete non si sa: si riprova dopo
}
