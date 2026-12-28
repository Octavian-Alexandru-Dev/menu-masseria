// Porte degli emulatori Firebase locali. Di solito quelle predefinite; con
// MDP_EMULATOR_OFFSET=100 si spostano tutte (8180, 9199…) insieme a quella
// dell'app, così due cartelle dello stesso progetto lavorano senza disturbarsi.
import process from "node:process";

const offset = Number(process.env.MDP_EMULATOR_OFFSET) || 0;
export const FIRESTORE_PORT = 8080 + offset;
export const AUTH_PORT = 9099 + offset;
export const UI_PORT = 4000 + offset;
export const WEB_PORT = 4173 + offset;
export const AUTH_URL = `http://localhost:${AUTH_PORT}`;
export const FIRESTORE_URL = `http://localhost:${FIRESTORE_PORT}`;
/** Ambiente per `npm run emulators:up` (docker-compose.emulator.yml). */
export const emulatorEnv = { ...process.env, MDP_FIRESTORE_PORT: String(FIRESTORE_PORT), MDP_AUTH_PORT: String(AUTH_PORT), MDP_UI_PORT: String(UI_PORT) };
