// Ambiente di prova sempre acceso (docs/ambiente-di-prova.md): un computer di
// casa che serve l'ultima versione di main con dati finti, sull'emulatore.
//   npm run prova prepare | start | update | status | stop
// Lavora solo in una cartella tutta sua, mai in quella dove si sviluppa.
import os from "node:os";
import process from "node:process";
import * as machine from "./staging/machine.js";
import { allGood, cannotPrepare, homeAddresses, publicAddress, readOptions, refusal, stagingPorts, statusText } from "./staging/rules.js";
import { supervise } from "./staging/supervisor.js";

const HELP = `npm run prova <comando>
  prepare   prepara questa cartella, appena scaricata (una volta sola)
  start     accende: l'app di prova, i dati finti, il controllo delle novità
  update    controlla subito se c'è una versione nuova
  status    dice se è acceso, a quale indirizzo, con quale versione
  stop      spegne tutto
Opzioni di prepare: --offset N (sposta le porte), --web-port N (porta dell'app), --minutes N (ogni quanto controlla).`;

const wait = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });
const settings = () => machine.readSettings() || { ...readOptions([]).value };

async function prepare(args) {
  const { value, error } = readOptions(args);
  const no = error || cannotPrepare(await machine.newFolderFacts());
  if (no) throw new Error(no);
  machine.writeSettings(value);
  console.log(`Cartella preparata. Porte: ${Object.values(stagingPorts(value)).join(", ")}. Ora: npm run prova start`);
}

async function start() {
  const no = refusal(await machine.folderFacts());
  if (no) throw new Error(no);
  if (machine.isOn()) throw new Error("È già acceso. Per vedere come va: npm run prova status");
  const exposed = publicAddress(os.networkInterfaces());
  if (exposed) throw new Error(`Questo computer è collegato direttamente a Internet (${exposed}): la prova la vedrebbe chiunque. Collegalo dietro il router di casa.`);
  await supervise(settings());
}

async function status() {
  const on = machine.isOn();
  const ports = stagingPorts(settings());
  const answers = on && (await machine.answers(ports.web)) && (await machine.emulatorsAnswer(settings()));
  const state = machine.readState();
  console.log(statusText({ on, answers, state, ports, addresses: homeAddresses(os.networkInterfaces()), logFile: machine.LOG_FILE }));
  process.exitCode = allGood({ on, answers, state }) ? 0 : 1;
}

async function update() {
  if (!machine.isOn()) throw new Error("È spento. Accendilo con: npm run prova start");
  const id = machine.ask("update");
  let shown = null;
  for (;;) {
    const { busy, answered } = machine.readState();
    if (answered === id) break;
    if (!machine.isOn()) throw new Error("Si è spento mentre controllava. Vedi: npm run prova status");
    if (busy && busy !== shown) console.log(`In corso: ${(shown = busy)}…`);
    await wait(500);
  }
  await status();
}

async function stop() {
  if (machine.isOn()) {
    machine.ask("stop");
    for (let i = 0; machine.isOn(); i++) {
      if (i > 240) throw new Error(`Non si spegne. Guarda ${machine.LOG_FILE}`);
      await wait(500);
    }
  } else if (machine.readSettings()) await machine.stopEmulators(settings()); // rimasti accesi dopo un'interruzione
  console.log("Ambiente di prova spento.");
}

const COMMANDS = { prepare, start, update, status, stop, help: () => console.log(HELP) };
const [name = "help", ...args] = process.argv.slice(2);
try {
  if (!COMMANDS[name]) throw new Error(`Comando sconosciuto: ${name}\n${HELP}`);
  await COMMANDS[name](args);
} catch (err) {
  console.error(err.message);
  machine.log(`${err.stack}\n`);
  process.exitCode = 1;
}
