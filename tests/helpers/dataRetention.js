// L'ultima pulizia dei dati scaduti (src/dataRetention.js), segnata come da un altro dispositivo.
import { doc, serverTimestamp, setDoc } from "firebase/firestore";
import { waiterDb } from "./emulatorApp.js";

export const cleanupDoneOn = async (day) => setDoc(doc(await waiterDb(), "printRuns", "pulizia-dati"), { day, at: serverTimestamp() });
