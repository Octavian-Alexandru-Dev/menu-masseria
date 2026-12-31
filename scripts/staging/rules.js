// Le decisioni dell'ambiente di prova (docs/ambiente-di-prova.md): pure, senza
// git, Docker o rete. Le azioni stanno in machine.js, il ciclo in supervisor.js.
import { BASE_PROJECT_ID, portsFor } from "../../tests/helpers/emulatorPorts.js";

/* ------------------------------ impostazioni ------------------------------ */

export const DEFAULTS = { offset: 1200, minutes: 5 };
const OPTIONS = { "--offset": "offset", "--web-port": "webPort", "--minutes": "minutes" };

/** Le porte: `offset` le sposta tutte, `webPort` solo quella che si apre dal telefono. */
export function stagingPorts({ offset, webPort }) {
  const ports = portsFor(offset);
  return webPort ? { ...ports, web: webPort } : ports;
}

// Porte che i browser si rifiutano di aprire, tra quelle raggiungibili qui.
const BLOCKED_PORTS = [5060, 5061, 6000, 6566, 6665, 6666, 6667, 6668, 6669, 6697, 10080];

/** Dalle opzioni di «prepare» alle impostazioni: { value } oppure { error }. */
export function readOptions(args) {
  const value = { ...DEFAULTS };
  for (let i = 0; i < args.length; i += 2) {
    const key = OPTIONS[args[i]];
    const number = Number(args[i + 1]);
    if (!key) return { error: `Opzione sconosciuta: ${args[i]}. Ci sono: ${Object.keys(OPTIONS).join(", ")}.` };
    if (!Number.isInteger(number) || number < (key === "offset" ? 0 : 1)) return { error: `${args[i]} vuole un numero intero.` };
    value[key] = number;
  }
  const ports = Object.values(stagingPorts(value));
  if (ports.some((p) => p < 1024 || p > 65535) || new Set(ports).size < ports.length) return { error: `Porte non valide: ${ports.join(", ")}.` };
  const blocked = ports.find((p) => BLOCKED_PORTS.includes(p));
  return blocked ? { error: `I browser non aprono la porta ${blocked}: scegli un altro --offset.` } : { value };
}

/* ------------------------- la cartella è solo sua? ------------------------- */

const list = (names) => `${names.slice(0, 5).join(", ")}${names.length > 5 ? ` e altri ${names.length - 5}` : ""}`;

/** Perché non si può lavorare in questa cartella, in parole; null = si può. */
export function refusal({ folder, preparedFor, worktree, changed, foreignCommits, envFiles }) {
  if (worktree) return "Questa è una copia di lavoro (worktree), o ne ha di collegate: non è una cartella tutta sua. Serve un «git clone» a parte.";
  if (!preparedFor) return "Questa cartella non è stata preparata per l'ambiente di prova. In una cartella appena scaricata: npm run prova prepare";
  if (preparedFor !== folder) return `La cartella è stata spostata o copiata (era ${preparedFor}). Scaricane una nuova e preparala.`;
  if (changed.length) return `Ci sono modifiche non salvate (${list(changed)}): non tocco niente. Portale nella cartella dove si sviluppa.`;
  if (foreignCommits) return "Qui ci sono commit che su main non ci sono, oppure main è stato riscritto: non tocco niente. Scarica una cartella nuova.";
  if (envFiles.length) return `Qui non devono esserci credenziali: togli ${list(envFiles)}.`;
  return null;
}

/** Si prepara solo una cartella appena scaricata: in una dove si è lavorato resta sempre qualcosa. */
export function cannotPrepare({ worktree, leftovers, branches, stashes }) {
  if (worktree) return "Questa è una copia di lavoro (worktree), o ne ha di collegate: serve un «git clone» a parte.";
  const files = leftovers.filter((f) => !f.endsWith(".DS_Store"));
  if (files.length) return `Si prepara solo una cartella appena scaricata: qui c'è già dell'altro (${list(files)}).`;
  if (branches > 1 || stashes) return "Si prepara solo una cartella appena scaricata: qui ci sono altri rami o lavori messi da parte.";
  return null;
}

/* --------------------------------- quando --------------------------------- */

export const MAX_TRIES = 3;

/** Cosa fare con l'ultima versione di main. Una che non va si riprova poche volte (poteva essere la rete), poi si aspetta la prossima. */
export function nextStep({ target, good, failed, asked = false }) {
  if (target === good) return "none";
  return failed?.sha === target && failed.tries >= MAX_TRIES && !asked ? "wait" : "update";
}

export const failedAgain = (failed, now) => ({ ...now, tries: failed?.sha === now.sha ? failed.tries + 1 : 1 });

/** Secondi fino al prossimo controllo: presto se qualcosa manca (Docker che parte, rete assente). */
export const secondsToNext = ({ minutes, problem }) => (problem ? Math.min(30, minutes * 60) : minutes * 60);

/* --------------------------- ambiente dei comandi --------------------------- */

// Mai quello che c'è nel terminale di chi lancia: né il progetto vero, né NODE_ENV.
const clean = (env) => Object.fromEntries(Object.entries(env).filter(([k]) => !/^(VITE_|MDP_|NODE_ENV$|COMPOSE_)/.test(k)));

/** Per costruire l'app: emulatore, dati finti, nessun servizio vero. */
export function buildEnv(settings, env) {
  const ports = stagingPorts(settings);
  return {
    ...clean(env),
    VITE_USE_FIREBASE_EMULATOR: "true",
    VITE_EMULATOR_FIRESTORE_PORT: String(ports.firestore),
    VITE_EMULATOR_AUTH_PORT: String(ports.auth),
    VITE_FIREBASE_API_KEY: "demo-key",
    VITE_FIREBASE_PROJECT_ID: BASE_PROJECT_ID,
    VITE_CLOUDINARY_CLOUD_NAME: "",
    VITE_CLOUDINARY_UPLOAD_PRESET: "",
    VITE_ASSISTANT_WIDGET_URL: "",
    VITE_WITHOUT_HACCP: "1", // qui c'è solo il menù
    VITE_ACCOUNT_URL: "http://127.0.0.1:9",
  };
}

/** Per gli emulatori. Solo IPv4 (in casa l'IPv6 può essere un indirizzo pubblico); il pannello che mostra e cambia tutto solo da questo computer. */
export function emulatorEnv(settings, env) {
  const ports = stagingPorts(settings);
  return {
    ...clean(env),
    MDP_EMULATOR_OFFSET: String(settings.offset),
    MDP_FIRESTORE_PORT: `0.0.0.0:${ports.firestore}`,
    MDP_AUTH_PORT: `0.0.0.0:${ports.auth}`,
    MDP_UI_PORT: `127.0.0.1:${ports.ui}`,
  };
}
export const composeProject = ({ offset }) => `mdp-prova-${offset}`;

/* ---------------------------------- rete ---------------------------------- */

const HOME = /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.|169\.254\.)/;
const VIRTUAL = /^(bridge|br-|docker|veth|virbr|vmnet|vmenet|utun|tun|tap|lo)/;
const ipv4 = (interfaces) => Object.entries(interfaces).flatMap(([name, all]) => (all || []).filter((a) => !a.internal && ["IPv4", 4].includes(a.family)).map((a) => ({ name, address: a.address })));

/** Gli indirizzi a cui un telefono in casa trova questo computer (os.networkInterfaces()). */
export const homeAddresses = (interfaces) => ipv4(interfaces).filter((a) => HOME.test(a.address) && !a.address.startsWith("169.254.") && !VIRTUAL.test(a.name)).map((a) => a.address);
/** Un computer attaccato direttamente a Internet non deve servire la prova: la vedrebbe chiunque. */
export const publicAddress = (interfaces) => ipv4(interfaces).find((a) => !HOME.test(a.address))?.address || null;

/* --------------------------------- parole --------------------------------- */

const COLORS = new RegExp(`${String.fromCharCode(27)}\\[[0-9;]*m`, "g");
// Righe che non dicono niente da sole: percorso del codice, titoli prima dell'errore vero.
const NOISE = /^at |^Node\.js v|^\^+$|:$|^\S? ?Build failed/;
/** Dall'uscita di un comando fallito al perché, in poche righe (il resto è nel registro). */
export function reasonFrom(output) {
  const lines = output.replace(COLORS, "").split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !NOISE.test(l));
  const first = lines.findIndex((l) => /error|errore|failed|fallit|cannot|denied/i.test(l));
  const picked = first >= 0 ? lines.slice(first, first + 3) : lines.slice(-3);
  return picked.join(" · ").slice(0, 400) || "nessun messaggio";
}

const when = (ms) => new Date(ms).toLocaleString("it-IT", { dateStyle: "short", timeStyle: "short" });
const times = (n) => (n === 1 ? "provata una volta" : `provata ${n} volte`);

/** Tutto a posto: acceso, l'ultima versione in uso, niente in corso o da sistemare. */
export const allGood = ({ on, answers, state }) => Boolean(on && answers && state.good && !state.busy && !state.failed && !state.problem);

/** Cosa dice «status». `on`: il programma gira; `answers`: app ed emulatori rispondono davvero. */
export function statusText({ on, answers, state, ports, addresses, logFile }) {
  const { good, failed, problem, busy, checkedAt } = state;
  const lines = [`Ambiente di prova: ${on ? "acceso" : "spento"}${on && good && !answers ? ", ma l'app non risponde" : ""}`];
  if (on && good) {
    lines.push(...(addresses.length ? addresses.map((a) => `Dal telefono, sul Wi-Fi di casa: http://${a}:${ports.web}/cameriere`) : ["Questo computer non è collegato alla rete di casa: dal telefono non si apre."]));
    lines.push(`Da questo computer:             http://localhost:${ports.web}/cameriere`);
  }
  lines.push(good ? `Versione in uso: ${good.version}, dal ${when(good.at)}` : "Versione in uso: ancora nessuna");
  if (on && busy) lines.push(`In corso: ${busy}…`);
  if (failed) lines.push(`Versione nuova NON installata (${failed.version || failed.sha.slice(0, 7)}, ${times(failed.tries)}, ultima ${when(failed.at)}). Si è fermata qui: ${failed.step}. Perché: ${failed.reason}`);
  if (problem) lines.push(`Da sistemare: ${problem}`);
  if (checkedAt) lines.push(`Ultimo controllo delle novità: ${when(checkedAt)}`);
  lines.push(`Registro completo: ${logFile}`);
  return lines.join("\n");
}
