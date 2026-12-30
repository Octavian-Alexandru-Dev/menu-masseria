// `npm run errori`: gli errori e le segnalazioni raccolti nella prova in locale
// (emulatore), in poche righe. Serve durante lo sviluppo: dopo aver usato l'app
// o lanciato i test si legge qui cosa si è rotto, senza cercare nei log.
//   MDP_EMULATOR_OFFSET=400 npm run errori      l'emulatore di un worktree
//   npm run errori -- --svuota                  poi li cancella
import { FIRESTORE_URL } from "../tests/helpers/emulatorPorts.js";
import { devBrief } from "../src/core/devBrief.js";

const BASE = `${FIRESTORE_URL}/v1/projects/demo-masseria-test/databases/(default)/documents`;
const HEADERS = { Authorization: "Bearer owner" }; // l'emulatore: nessun dato vero

const plain = (v) => {
  if ("mapValue" in v) return fields(v.mapValue.fields);
  if ("integerValue" in v) return Number(v.integerValue);
  if ("timestampValue" in v) return new Date(v.timestampValue);
  return Object.values(v)[0];
};
const fields = (map = {}) => Object.fromEntries(Object.entries(map).map(([k, v]) => [k, plain(v)]));

async function read(collection) {
  const res = await fetch(`${BASE}/${collection}?pageSize=300`, { headers: HEADERS });
  if (!res.ok) throw new Error(`${collection}: ${res.status}`);
  return ((await res.json()).documents || []).map((d) => ({ name: d.name, ...fields(d.fields) }));
}

try {
  const [errors, feedback] = await Promise.all([read("errorReports"), read("feedback")]);
  console.log(devBrief({ errors, feedback, version: "in locale" }));
  if (process.argv.includes("--svuota")) await Promise.all(errors.map((e) => fetch(`${FIRESTORE_URL}/v1/${e.name}`, { method: "DELETE", headers: HEADERS })));
} catch (err) {
  console.error(err.cause ? "L'emulatore non risponde. Avvialo con «npm run dev», o indica MDP_EMULATOR_OFFSET." : err.message);
  process.exit(1);
}
