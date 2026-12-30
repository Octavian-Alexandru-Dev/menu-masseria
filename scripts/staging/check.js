// Prove rapide di una versione appena costruita, prima di metterla in uso
// (docs/ambiente-di-prova.md). Pochi secondi, senza browser: la suite completa
// resta `npm run test:e2e`.
//   check.js build <cartella>          l'app parla con l'emulatore, non con il progetto vero
//   check.js app <indirizzo>           la pagina e i suoi file arrivano
//   check.js data <firestore> <auth>   menù leggibile da tutti, accesso di prova, regole caricate
import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import { BASE_PROJECT_ID } from "../../tests/helpers/emulatorPorts.js";
import { TEST_WAITER } from "../../tests/test-env.js";

const fail = (text) => { throw new Error(text); };
async function get(url, options) {
  const res = await fetch(url, { signal: AbortSignal.timeout(15_000), ...options });
  return { status: res.status, type: res.headers.get("content-type") || "", text: await res.text() };
}

function checkBuild(folder) {
  const { projects } = JSON.parse(fs.readFileSync(".firebaserc", "utf8"));
  const code = fs.readdirSync(path.join(folder, "assets")).filter((f) => f.endsWith(".js")).map((f) => fs.readFileSync(path.join(folder, "assets", f), "utf8"));
  if (!code.some((text) => text.includes(BASE_PROJECT_ID))) fail("Errore: l'app costruita non è collegata all'emulatore");
  if (code.some((text) => text.includes(projects.default))) fail("Errore: nell'app costruita compare il progetto vero");
}

async function checkApp(url) {
  const page = await get(url);
  if (page.status !== 200 || !page.text.includes('id="root"')) fail(`Errore: la pagina iniziale non va (${page.status})`);
  const assets = [...page.text.matchAll(/(?:src|href)="(\/assets\/[^"]+\.(?:js|css))"/g)].map((m) => m[1]);
  if (!assets.some((a) => a.endsWith(".js"))) fail("Errore: la pagina iniziale non carica l'app");
  for (const asset of assets) {
    const file = await get(new URL(asset, url));
    if (file.status !== 200 || /html/.test(file.type)) fail(`Errore: manca ${asset}`);
  }
  if ((await get(new URL("/cameriere", url))).text !== page.text) fail("Errore: /cameriere non apre l'app");
}

async function checkData(firestorePort, authPort) {
  const documents = `http://127.0.0.1:${firestorePort}/v1/projects/${BASE_PROJECT_ID}/databases/(default)/documents`;
  const menu = await get(`${documents}/menu/data`);
  if (menu.status !== 200 || !JSON.parse(menu.text).fields?.categories) fail(`Errore: il menù di prova non si legge (${menu.status})`);
  const login = await get(`http://127.0.0.1:${authPort}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=demo-key`, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...TEST_WAITER, returnSecureToken: true }),
  });
  if (login.status !== 200) fail(`Errore: l'accesso di prova non riesce (${login.status})`);
  const { idToken, localId } = JSON.parse(login.text);
  const asWaiter = await get(`${documents}/staff/${localId}`, { headers: { Authorization: `Bearer ${idToken}` } });
  const asNobody = await get(`${documents}/staff/${localId}`);
  if (asWaiter.status !== 200 || asNobody.status !== 403) fail(`Errore: le regole del database non sono quelle attese (${asWaiter.status}, ${asNobody.status})`);
}

const CHECKS = { build: checkBuild, app: checkApp, data: checkData };
const [kind, ...args] = process.argv.slice(2);
try {
  await CHECKS[kind](...args);
} catch (err) {
  console.error(err.message);
  process.exit(1);
}
