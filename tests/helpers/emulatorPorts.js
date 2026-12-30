// Porte degli emulatori Firebase locali. Di solito quelle predefinite; con
// MDP_EMULATOR_OFFSET=100 si spostano tutte (8180, 9199…) insieme a quella
// dell'app, così due cartelle dello stesso progetto lavorano senza disturbarsi.
import process from "node:process";

export const portsFor = (offset) => ({ firestore: 8080 + offset, auth: 9099 + offset, ui: 4000 + offset, web: 4173 + offset });
export const { firestore: FIRESTORE_PORT, auth: AUTH_PORT, ui: UI_PORT, web: WEB_PORT } = portsFor(Number(process.env.MDP_EMULATOR_OFFSET) || 0);
export const AUTH_URL = `http://localhost:${AUTH_PORT}`;
export const FIRESTORE_URL = `http://localhost:${FIRESTORE_PORT}`;
// Nella suite E2E ogni worker di Playwright lavora su un progetto Firestore
// suo (stesso emulatore, dati separati): l'app lo capisce dall'indirizzo
// w<n>.localhost (src/firebase-db.js), gli helper da PROJECT_ID. Fuori dalla
// suite (dev, demo, video) resta il progetto di sempre.
export const BASE_PROJECT_ID = "demo-masseria-test";
export const WORKER = process.env.MDP_E2E_ISOLATE ? process.env.TEST_PARALLEL_INDEX : undefined;
export const PROJECT_ID = WORKER === undefined ? BASE_PROJECT_ID : `${BASE_PROJECT_ID}-w${WORKER}`;
export const DOCUMENTS_URL = `${FIRESTORE_URL}/v1/projects/${PROJECT_ID}/databases/(default)/documents`;
/** Ambiente per `npm run emulators:up` (docker-compose.emulator.yml). */
export const emulatorEnv = { ...process.env, MDP_FIRESTORE_PORT: String(FIRESTORE_PORT), MDP_AUTH_PORT: String(AUTH_PORT), MDP_UI_PORT: String(UI_PORT) };
