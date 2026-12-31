// Una persona appena aggiunta al personale: account creato adesso, nessun
// documento legale confermato, guida mai aperta. Pulizia con le credenziali
// "owner" dell'emulatore: dall'app le conferme non si possono togliere.
import { PROJECT_ID, AUTH_URL, DOCUMENTS_URL } from "./emulatorPorts.js";
import { deleteApp, initializeApp } from "firebase/app";
import { connectAuthEmulator, createUserWithEmailAndPassword, getAuth } from "firebase/auth";
import { collection, deleteDoc, doc, getDocs, query, setDoc, where } from "firebase/firestore";
import { adminDb, ownerDb } from "./emulatorApp.js";
import { LEGAL_DOCUMENTS } from "../../src/core/legalTexts.js";
import { acceptanceId } from "../../src/core/legal.js";

const BASE = DOCUMENTS_URL;
const OWNER = { Authorization: "Bearer owner", "Content-Type": "application/json" };

export async function createNewStaff({ role = "waiter", name = "Persona nuova" } = {}) {
  const tag = `${Date.now()}-${Math.floor(Math.random() * 1e6)}`;
  const account = { email: `nuovo-${tag}@test.local`, password: "Test1234!", name };
  const app = initializeApp({ apiKey: "demo-key", projectId: PROJECT_ID }, `new-${tag}`);
  const auth = getAuth(app);
  connectAuthEmulator(auth, AUTH_URL, { disableWarnings: true });
  account.uid = (await createUserWithEmailAndPassword(auth, account.email, account.password)).user.uid;
  await deleteApp(app);
  await setDoc(doc(await ownerDb(), "staff", account.uid), { name, role });
  return account;
}

export async function acceptancesOf(uid) {
  const snap = await getDocs(query(collection(await adminDb(), "legalAcceptances"), where("uid", "==", uid)));
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}

/** Come se avesse confermato in passato (versions: { terms: "0" }). */
export async function writeAcceptances(uid, versions = Object.fromEntries(LEGAL_DOCUMENTS.map((d) => [d.key, d.version]))) {
  for (const [key, version] of Object.entries(versions)) {
    const fields = { uid, name: "", document: key, version, textHash: "0".repeat(64) };
    const body = { fields: { ...Object.fromEntries(Object.entries(fields).map(([k, v]) => [k, { stringValue: v }])), acceptedAt: { timestampValue: new Date().toISOString() } } };
    const res = await fetch(`${BASE}/legalAcceptances/${acceptanceId(uid, { key, version })}`, { method: "PATCH", headers: OWNER, body: JSON.stringify(body) });
    if (!res.ok) throw new Error(`legalAcceptances: ${res.status}`);
  }
}

/** Benvenuto già chiuso; `seen`: video già visti ({ id: versione }). */
export async function markWelcomedRemotely(uid, seen = {}) {
  const versions = Object.fromEntries(Object.entries(seen).map(([id, v]) => [id, { integerValue: String(v) }]));
  const res = await fetch(`${BASE}/onboarding/${uid}`, { method: "PATCH", headers: OWNER, body: JSON.stringify({ fields: { welcomed: { booleanValue: true }, seen: { mapValue: { fields: versions } } } }) });
  if (!res.ok) throw new Error(`onboarding: ${res.status}`);
}

export async function removeNewStaff(account) {
  try {
    await deleteDoc(doc(await ownerDb(), "staff", account.uid));
    const docs = (await acceptancesOf(account.uid)).map((a) => `legalAcceptances/${a.id}`);
    await Promise.all([...docs, `onboarding/${account.uid}`].map((path) => fetch(`${BASE}/${path}`, { method: "DELETE", headers: OWNER })));
  } catch (err) {
    console.warn("[test] pulizia persona nuova non riuscita:", err?.message);
  }
}

/** Primo accesso di una persona nuova: le due conferme, poi la guida rimandata. */
export async function passFirstAccess(page, { invited = false } = {}) {
  await page.getByRole("checkbox", { name: /accetto le condizioni d'uso/i }).check();
  await page.getByRole("checkbox", { name: /ho letto l'informativa privacy/i }).check();
  await page.getByRole("button", { name: "Conferma e continua" }).click();
  if (invited) await page.getByRole("button", { name: "Non ora" }).click(); // l'invito a collegare Google
  await page.getByRole("dialog", { name: "Video guida" }).getByRole("button", { name: "Più tardi" }).click();
}

/** Il documento onboarding/{uid}, o null. */
export async function progressOf(uid) {
  const res = await fetch(`${BASE}/onboarding/${uid}`, { headers: OWNER });
  return res.status === 404 ? null : res.json();
}
