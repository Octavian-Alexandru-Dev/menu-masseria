// L'assistente dei clienti sull'emulatore: il suo account (ruolo "assistant",
// creato dal proprietario come farebbe Impostazioni › Assistente clienti), le
// richieste che lascia e la sua configurazione.
import { createUserWithEmailAndPassword, getAuth, connectAuthEmulator, signOut } from "firebase/auth";
import { getApps, initializeApp } from "firebase/app";
import { addDoc, collection, deleteDoc, doc, getDoc, getDocs, query, serverTimestamp, setDoc, Timestamp, where } from "firebase/firestore";
import { buildCustomerRequest } from "../../src/core/customerRequests.js";
import { AUTH_URL } from "./emulatorPorts.js";
import { adminDb, dbAs } from "./emulatorApp.js";

export const TEST_ASSISTANT = { email: "assistente-clienti-test@test.local", password: "Test1234!" };

let ready = null;
async function createAccount() {
  const name = "helpers-assistant-creator";
  const app = getApps().find((a) => a.name === name) || initializeApp({ apiKey: "demo-key", projectId: "demo-masseria-test" }, name);
  const auth = getAuth(app);
  connectAuthEmulator(auth, AUTH_URL, { disableWarnings: true });
  try {
    const { user } = await createUserWithEmailAndPassword(auth, TEST_ASSISTANT.email, TEST_ASSISTANT.password);
    await setDoc(doc(await adminDb(), "staff", user.uid), { name: "Assistente di test", role: "assistant", email: TEST_ASSISTANT.email });
  } catch (err) {
    if (err.code !== "auth/email-already-in-use") throw err;
  } finally {
    await signOut(auth);
  }
}
/** Firestore come l'assistente. */
export async function assistantDb() {
  ready ||= createAccount();
  await ready;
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
  // Il ruolo può arrivare un attimo dopo, se l'account lo sta creando un altro worker.
  for (let i = 0; ; i += 1) {
    try { return (await build()).id; } catch (err) { if (err.code !== "permission-denied" || i >= 20) throw err; await new Promise((r) => { setTimeout(r, 250); }); }
  }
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
