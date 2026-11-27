// Verifica che un manifest rispetti l'interfaccia comune del bot
// (contract/README.md) nelle regole che lo JSON Schema
// (tool-manifest.schema.json) non può esprimere.
//
// FONTE UNICA: questa cartella in Automation-BOT. Le app ne tengono una
// copia in bot/contract/ (per i loro test); `npm run plugins:sync` nel bot
// segnala se una copia è diversa da questa.
//
// Senza dipendenze, gira in Node, nel Worker e nei test Playwright.
export const INTERFACE_VERSION = "1.1";
export const VERBS = ["cerca", "leggi", "prepara", "conferma", "annulla", "riepilogo", "info"];
export const KINDS = ["read", "draft", "commit"];
export const STATUSES = ["planned", "implemented"];
const NAME_RE = /^[a-z][a-z0-9]*(_[a-z0-9]+)+$/;

// Compatibile = stessa major (1.0 e 1.1 vanno bene con un bot 1.x).
export function isCompatibleVersion(v) {
  return typeof v === "string" && /^\d+\.\d+$/.test(v) && v.split(".")[0] === INTERFACE_VERSION.split(".")[0];
}

export function validateManifest(m) {
  const errors = [];
  const err = (msg) => errors.push(msg);
  if (!m || typeof m !== "object") return ["Il manifest non è un oggetto."];
  if (!isCompatibleVersion(m.interfaceVersion)) err(`interfaceVersion: attesa una versione ${INTERFACE_VERSION.split(".")[0]}.x`);
  if (!/^[a-z][a-z0-9]{1,15}$/.test(m.app || "")) err("app: prefisso non valido");
  if (!/^\d+\.\d+\.\d+$/.test(m.appVersion || "")) err("appVersion: formato x.y.z");
  if (!m.description || m.description.length < 10) err("description: troppo breve");
  if (!Array.isArray(m.instructions) || m.instructions.length === 0) err("instructions: almeno una regola di dominio");
  if (!Array.isArray(m.roles) || m.roles.length === 0) err("roles: elenca i ruoli dell'app (es. operatore, admin)");
  if (!Array.isArray(m.tools)) return [...errors, "tools: deve essere un elenco"];

  const names = new Set();
  for (const [i, t] of m.tools.entries()) {
    const p = `tools[${i}]`;
    if (!NAME_RE.test(t.name || "") || t.name.length > 64) err(`${p}.name: "${t.name}" non rispetta <app>_<area>_<azione>`);
    else if (!t.name.startsWith(`${m.app}_`)) err(`${p}.name: "${t.name}" deve iniziare con "${m.app}_"`);
    else if (!VERBS.includes(t.name.split("_").pop())) err(`${p}.name: "${t.name}" deve finire con un verbo comune (${VERBS.join(", ")})`);
    if (names.has(t.name)) err(`${p}.name: "${t.name}" ripetuto`);
    names.add(t.name);
    if (!KINDS.includes(t.kind)) err(`${p}.kind: read, draft o commit`);
    if (!t.description || t.description.length < 20) err(`${p}.description: troppo breve`);
    if (!Array.isArray(t.roles) || t.roles.length === 0) err(`${p}.roles: almeno un ruolo`);
    else if (Array.isArray(m.roles)) {
      const unknown = t.roles.filter((r) => !m.roles.includes(r));
      if (unknown.length) err(`${p}.roles: ruoli non dichiarati nel manifest (${unknown.join(", ")})`);
    }
    if (t.inputSchema?.type !== "object") err(`${p}.inputSchema: deve essere un oggetto JSON Schema di tipo "object"`);
    if (t.status !== undefined && !STATUSES.includes(t.status)) err(`${p}.status: planned o implemented`);
    if (t.examples !== undefined && (!Array.isArray(t.examples) || t.examples.some((e) => typeof e !== "string" || e.length < 3))) {
      err(`${p}.examples: elenco di frasi d'esempio`);
    }
    // Regola d'oro: solo la conferma della bozza scrive.
    if (t.kind === "commit" && t.name !== `${m.app}_bozza_conferma`) err(`${p}: solo ${m.app}_bozza_conferma può essere "commit"`);
    if (t.name?.endsWith("_prepara") && t.kind !== "draft") err(`${p}: uno strumento "prepara" deve essere "draft"`);
    if ((t.name?.endsWith("_cerca") || t.name?.endsWith("_leggi") || t.name?.endsWith("_riepilogo")) && t.kind !== "read") {
      err(`${p}: uno strumento cerca/leggi/riepilogo deve essere "read"`);
    }
  }
  for (const required of ["info", "bozza_conferma", "bozza_annulla"]) {
    if (!names.has(`${m.app}_${required}`)) err(`manca lo strumento obbligatorio ${m.app}_${required}`);
  }
  const confirm = m.tools.find((t) => t.name === `${m.app}_bozza_conferma`);
  if (confirm && confirm.kind !== "commit") err(`${m.app}_bozza_conferma deve essere "commit"`);
  return errors;
}

// Coerenza tra manifest e codice: ogni strumento "implemented" ha il suo
// gestore nel plugin e nessun gestore è orfano. I tre obbligatori li
// fornisce il runtime del bot, non il plugin.
export const RUNTIME_TOOLS = ["info", "bozza_conferma", "bozza_annulla"];

export function validatePlugin(plugin) {
  const errors = validateManifest(plugin?.manifest);
  if (errors.length) return errors;
  const { manifest, handlers = {} } = plugin;
  const runtime = RUNTIME_TOOLS.map((t) => `${manifest.app}_${t}`);
  for (const t of manifest.tools) {
    if (runtime.includes(t.name)) continue;
    const has = typeof handlers[t.name] === "function";
    if (t.status === "implemented" && !has) errors.push(`${t.name}: dichiarato "implemented" ma senza gestore`);
    if (t.status !== "implemented" && has) errors.push(`${t.name}: ha un gestore ma è dichiarato "planned"`);
  }
  for (const name of Object.keys(handlers)) {
    if (!manifest.tools.some((t) => t.name === name)) errors.push(`${name}: gestore senza strumento nel manifest`);
  }
  if (typeof plugin.identify !== "function") errors.push("identify(ctx): manca (legge ruolo e nome della persona)");
  return errors;
}
