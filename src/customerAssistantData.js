// Impostazioni dell'assistente per i clienti (config/customerAssistant,
// core/customerAssistant.js): le legge il personale e il bot, le scrive un
// amministratore (firestore.rules).
import { doc, onSnapshot, setDoc } from "firebase/firestore";
import { db } from "./firebase-db";
import { normalizeCustomerAssistant } from "./core/customerAssistant.js";

const ref = () => doc(db, "config", "customerAssistant");

export const subscribeCustomerAssistant = (onChange, onError) => onSnapshot(ref(),
  (snap) => onChange(normalizeCustomerAssistant(snap.exists() ? snap.data() : null)), onError);

export const saveCustomerAssistant = (config) => setDoc(ref(), normalizeCustomerAssistant(config));
