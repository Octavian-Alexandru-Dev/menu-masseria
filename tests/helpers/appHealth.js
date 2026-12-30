// Errori, segnalazioni e ore scritti e puliti da fuori (credenziali "owner"
// dell'emulatore), e una persona con il ruolo sviluppatore.
import { FIRESTORE_URL } from "./emulatorPorts.js";
import { createNewStaff, markWelcomedRemotely, writeAcceptances } from "./newStaff.js";

const BASE = `${FIRESTORE_URL}/v1/projects/demo-masseria-test/databases/(default)/documents`;
const HEADERS = { Authorization: "Bearer owner", "Content-Type": "application/json" };

const value = (v) => {
  if (v === null) return { nullValue: null };
  if (v instanceof Date) return { timestampValue: v.toISOString() };
  if (Array.isArray(v)) return { arrayValue: { values: v.map(value) } };
  if (typeof v === "object") return { mapValue: { fields: Object.fromEntries(Object.entries(v).map(([k, x]) => [k, value(x)])) } };
  if (typeof v === "number") return { integerValue: String(v) };
  return typeof v === "boolean" ? { booleanValue: v } : { stringValue: v };
};
export async function writeRemotely(path, data) {
  const res = await fetch(`${BASE}/${path}`, { method: "PATCH", headers: HEADERS, body: JSON.stringify(value(data).mapValue) });
  if (!res.ok) throw new Error(`${path}: ${res.status} ${await res.text()}`);
}
export const removeRemotely = (path) => fetch(`${BASE}/${path}`, { method: "DELETE", headers: HEADERS });
export async function listRemotely(collection) {
  const res = await fetch(`${BASE}/${collection}?pageSize=300`, { headers: HEADERS });
  return ((await res.json()).documents || []).map((d) => ({ id: d.name.split("/").pop(), fields: d.fields }));
}

/** Chi sviluppa, già entrato almeno una volta (documenti e guida a posto). */
export async function createDeveloper() {
  const account = await createNewStaff({ role: "developer", name: "Chi sviluppa" });
  await writeAcceptances(account.uid);
  await markWelcomedRemotely(account.uid);
  return account;
}
