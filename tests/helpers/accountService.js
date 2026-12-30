// Il servizio degli account comuni (Automation-BOT/src/account) simulato: il
// vero è provato là. Qui il codice d'accesso e quello per la password sono
// quelli dell'emulatore, così l'app entra davvero.
import { AUTH_URL, BASE_PROJECT_ID } from "./emulatorPorts.js";

export const SERVICE = "http://127.0.0.1:9";
export const CODE = "codice-di-prova-abcdefghijklmnopqrstuvwxyz";
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
export const customToken = (uid) => `${b64({ alg: "none", typ: "JWT" })}.${b64({ iss: "e", sub: "e", uid, aud: "https://identitytoolkit.googleapis.com/google.identity.identitytoolkit.v1.IdentityToolkit", iat: Math.floor(Date.now() / 1000), exp: Math.floor(Date.now() / 1000) + 300 })}.`;

/** answers: { "accesso/codice": corpo | (richiesta) => corpo }. Ritorna le richieste arrivate: [{ path, body }]. */
export async function fakeAccountService(target, answers = {}) {
  const calls = [];
  const all = { "account/stato": { ok: true, accesso: true, email: true }, "accesso/aperta": { ok: true, aperta: true }, "accesso/esci": { ok: true }, ...answers };
  await target.route(`${SERVICE}/api/**`, async (route) => {
    const path = new URL(route.request().url()).pathname.slice("/api/".length);
    const body = route.request().method() === "POST" ? route.request().postDataJSON() : null;
    if (body) calls.push({ path, body });
    const answer = Object.hasOwn(all, path) ? all[path] : { ok: false, error: { code: "NOT_FOUND", message: "Non simulato" } };
    await route.fulfill({ headers: { "access-control-allow-origin": "*", "access-control-allow-headers": "content-type" }, json: typeof answer === "function" ? await answer(body) : answer });
  });
  return calls;
}
/** Il codice vero dell'emulatore per scegliere una password nuova. */
export async function resetCode(email) {
  const res = await fetch(`${AUTH_URL}/identitytoolkit.googleapis.com/v1/projects/${BASE_PROJECT_ID}/accounts:sendOobCode`, {
    method: "POST", headers: { Authorization: "Bearer owner", "Content-Type": "application/json" }, body: JSON.stringify({ requestType: "PASSWORD_RESET", email, returnOobLink: true }),
  });
  return new URL((await res.json()).oobLink).searchParams.get("oobCode");
}
