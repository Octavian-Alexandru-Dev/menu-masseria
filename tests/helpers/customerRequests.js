// L'assistente dei clienti sull'emulatore: il suo account (ruolo "assistant",
// creato dal proprietario come farebbe Impostazioni › Assistente clienti), le
// richieste che lascia e la sua configurazione.
import { createUserWithEmailAndPassword, signInWithEmailAndPassword, getAuth, connectAuthEmulator, signOut } from "firebase/auth";
import { getApps, initializeApp } from "firebase/app";
import { addDoc, collection, deleteDoc, doc, getDoc, getDocs, query, serverTimestamp, setDoc, Timestamp, where } from "firebase/firestore";
import { buildCustomerRequest } from "../../src/core/customerRequests.js";
import { PROJECT_ID, AUTH_URL } from "./emulatorPorts.js";
import { adminDb, dbAs } from "./emulatorApp.js";

export const TEST_ASSISTANT = { email: "assistente-clienti-test@test.local", password: "Test1234!" };

// L'account (Auth) è comune a tutti i worker; il ruolo sta nel database del
// worker, che torna ai dati di partenza a ogni file: si riscrive ogni volta.
async function ensureAssistant() {
  const name = "helpers-assistant-creator";
  let app = getApps().find((a) => a.name === name);
  if (!app) {
    app = initializeApp({ apiKey: "demo-key", projectId: PROJECT_ID }, name);
    connectAuthEmulator(getAuth(app), AUTH_URL, { disableWarnings: true }); // una volta sola per app
  }
  const auth = getAuth(app);
  const { email, password } = TEST_ASSISTANT;
  try {
    const { user } = await createUserWithEmailAndPassword(auth, email, password).catch((err) => {
      if (err.code !== "auth/email-already-in-use") throw err;
      return signInWithEmailAndPassword(auth, email, password);
    });
    await setDoc(doc(await adminDb(), "staff", user.uid), { name: "Assistente di test", role: "assistant", email });
  } finally {
    await signOut(auth);
  }
}
/** Firestore come l'assistente. */
export async function assistantDb() {
  await ensureAssistant();
  return dbAs(TEST_ASSISTANT);
}

export const inDays = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };

/** Una richiesta come la lascia l'assistente. → id */
export async function seedRequest(fields) {
  const db = await assistantDb();
  const build = () => addDoc(collection(db, "customerRequests"), buildCustomerRequest(
    { kind: "booking", channel: "whatsapp", phone: "333 1234567", date: inDays(20), time: "20:30", covers: { adults: 4, children: 0 }, notes: "", ...fields },
    { serverTime: serverTimestamp(), expireAt: Timestamp.fromMillis(Date.now() + 30 * 86400_000) },
  ));
  return (await build()).id;
}

export async function requestByName(name) {
  const snap = await getDocs(query(collection(await adminDb(), "customerRequests"), where("name", "==", name)));
  return snap.empty ? null : { id: snap.docs[0].id, ...snap.docs[0].data() };
}
export async function deleteRequestsByName(name) {
  try {
    const snap = await getDocs(query(collection(await adminDb(), "customerRequests"), where("name", "==", name)));
    await Promise.all(snap.docs.map((d) => deleteDoc(d.ref)));
  } catch (err) {
    console.warn("[test] pulizia richieste non riuscita:", err?.message);
  }
}
export const savedAssistantConfig = async () => (await getDoc(doc(await adminDb(), "config", "customerAssistant"))).data();
export const setAssistantConfig = async (config) => setDoc(doc(await adminDb(), "config", "customerAssistant"), config);
