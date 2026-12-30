// Il programma sempre acceso dell'ambiente di prova: tiene in piedi l'ultima
// versione buona e ogni pochi minuti guarda se su main ce n'è una nuova. La
// nuova si costruisce e si prova a parte; se qualcosa non va resta quella di
// prima, con scritto il perché (npm run prova status).
import os from "node:os";
import process from "node:process";
import * as machine from "./machine.js";
import { failedAgain, homeAddresses, nextStep, refusal, secondsToNext, stagingPorts } from "./rules.js";

const wait = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });

export async function supervise(settings) {
  const ports = stagingPorts(settings);
  let state = { ...machine.readState(), busy: "accensione", problem: null };
  let web = null; // l'app servita: machine.serve
  let emulatorsOf = null; // versione con cui girano gli emulatori
  let stopping = false;
  let request = { what: "update" }; // appena acceso si controlla subito, anche una versione che non andava

  const save = (patch) => { state = { ...state, ...patch }; machine.writeState(state); };
  const say = (text) => { console.log(text); machine.log(`\n=== ${new Date().toISOString()} ${text}\n`); };

  const watch = setInterval(() => {
    machine.beat();
    const asked = machine.takeRequest();
    if (asked?.what === "stop") stop();
    else if (asked) request = asked;
  }, 1000);
  function stop() { stopping = true; machine.cancelCommands(); }
  for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"]) process.on(signal, stop);

  async function switchWeb(sha) {
    await web?.stop();
    web = null;
    web = await machine.serve(sha, { host: "0.0.0.0", port: ports.web });
  }
  async function useEmulators(sha, options) {
    emulatorsOf = null;
    await machine.startEmulators(settings, options);
    emulatorsOf = sha;
  }

  /** Rimette tutto alla versione buona: cartella, librerie, app, emulatori. Non fa niente se è già così. */
  async function keepGood() {
    const { good } = state;
    if (!good) return;
    if (!machine.hasBuild(good.sha)) { save({ good: null }); return; }
    if ((await machine.headSha()) !== good.sha) await machine.checkout(good.sha);
    machine.restoreModules();
    await machine.installModules();
    machine.forgetOldModules();
    if (web?.sha !== good.sha || !web.on()) await switchWeb(good.sha);
    if (emulatorsOf !== good.sha || !(await machine.emulatorsAnswer(settings))) await useEmulators(good.sha, { strict: false });
  }

  async function tryVersion(sha) {
    const version = await machine.versionOf(sha);
    const { good } = state;
    let step, candidate;
    const doing = (text) => { step = text; save({ busy: `versione nuova ${version}, ${text}` }); };
    say(`Versione nuova: ${version}`);
    try {
      const newEmulators = !good || emulatorsOf !== good.sha || (await machine.emulatorFilesChanged(good.sha, sha));
      doing("scaricarla");
      await machine.checkout(sha);
      await machine.checkTool();
      doing("installare le librerie");
      await machine.installModules();
      doing("costruire l'app");
      await machine.build(sha, settings);
      doing("provare l'app");
      await machine.checkBuild(sha);
      candidate = await machine.serve(sha, { host: "127.0.0.1", port: 0 });
      await machine.check("app", `http://127.0.0.1:${candidate.port}`);
      doing("preparare i dati finti");
      if (newEmulators) await useEmulators(sha, { strict: true });
      await machine.check("data", ports.firestore, ports.auth);
      doing("metterla in uso");
      await switchWeb(sha);
      await machine.check("app", `http://127.0.0.1:${ports.web}`);
      emulatorsOf = sha;
      save({ good: { sha, version, at: Date.now() }, failed: null });
      machine.forgetOldModules();
      machine.keepOnlyBuild(sha);
      say(`In uso: ${version}`);
      for (const address of homeAddresses(os.networkInterfaces())) say(`Dal telefono, sul Wi-Fi di casa: http://${address}:${ports.web}/cameriere`);
    } catch (err) {
      if (stopping) return; // non è colpa della versione: alla prossima accensione si riparte da quella buona
      save({ failed: failedAgain(state.failed, { sha, version, step, reason: err.message, at: Date.now() }) });
      say(`Non installata: ${version}. Non è riuscito a ${step}: ${err.message}`);
      await candidate?.stop();
      candidate = null;
      if (good) say(`Resta in uso: ${good.version}`);
      await keepGood();
    } finally {
      await candidate?.stop();
    }
  }

  async function round({ asked }) {
    let problem = null;
    try {
      await machine.fetchMain().catch((err) => { problem = `non riesco a controllare le novità (${err.message})`; });
      const no = refusal(await machine.folderFacts());
      if (no) problem = no;
      else if (!(await machine.dockerReady())) problem = "Docker non risponde: aprilo, o aspetta che finisca di partire.";
      else {
        await keepGood();
        const target = await machine.mainSha();
        if (nextStep({ target, good: state.good?.sha, failed: state.failed, asked }) === "update") await tryVersion(target);
        else if (target === state.good?.sha && state.failed) save({ failed: null }); // main è tornato alla versione buona
      }
    } catch (err) { problem = err.message; }
    if (problem && problem !== state.problem && !stopping) say(`Da sistemare: ${problem}`);
    return problem;
  }

  machine.takeRequest(); // una richiesta rimasta da prima non vale più
  machine.beat();
  save({});
  say("Ambiente di prova acceso.");
  while (!stopping) {
    const now = request;
    request = null;
    const problem = await round({ asked: Boolean(now) });
    if (stopping) break;
    save({ busy: null, problem, checkedAt: Date.now(), answered: now?.id || state.answered });
    const next = Date.now() + secondsToNext({ minutes: settings.minutes, problem }) * 1000;
    // Se l'app servita si interrompe non si aspetta: si rimette su subito.
    while (!stopping && !request && Date.now() < next && web?.on() !== false) await wait(200);
  }

  say("Spengo…");
  await web?.stop();
  await machine.stopEmulators(settings).catch((err) => say(`Gli emulatori non si spengono: ${err.message}`));
  clearInterval(watch);
  save({ busy: null, problem: null });
  machine.stopBeating();
  say("Ambiente di prova spento.");
}
