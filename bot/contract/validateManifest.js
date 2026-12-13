// Verifica che un manifest rispetti l'interfaccia comune del bot
// (contract/README.md) nelle regole che lo JSON Schema
// (tool-manifest.schema.json) non può esprimere.
//
// FONTE UNICA: questa cartella in Automation-BOT. Le app ne tengono una
// copia in bot/contract/ (per i loro test); `npm run plugins:sync` nel bot
// segnala se una copia è diversa da questa.
//
// Senza dipendenze, gira in Node, nel Worker e nei test Playwright.
export const INTERFACE_VERSION = "1.2";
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
  if (m.guides !== undefined) errors.push(...validateGuides(m.guides, names));
  return errors;
}

// Guide (1.2): istruzioni dettagliate ed esempi svolti per un tipo di
// richiesta, che il bot aggiunge al prompt solo quando servono (la frase
// corrisponde a `match`, o la persona è in uno spazio con quegli strumenti).
export function validateGuides(guides, toolNames) {
  const errors = [];
  if (!Array.isArray(guides)) return ["guides: deve essere un elenco"];
  const ids = new Set();
  for (const [i, g] of guides.entries()) {
    const p = `guides[${i}]`;
    if (!/^[a-z][a-z0-9_]{1,31}$/.test(g?.id || "")) errors.push(`${p}.id: minuscole, cifre e _`);
    else if (ids.has(g.id)) errors.push(`${p}.id: "${g.id}" ripetuto`);
    ids.add(g?.id);
    if (!g?.title || g.title.length < 3) errors.push(`${p}.title: troppo breve`);
    if (!Array.isArray(g?.match) || g.match.length === 0) errors.push(`${p}.match: almeno un'espressione regolare`);
    else for (const r of g.match) { try { new RegExp(r, "i"); } catch { errors.push(`${p}.match: "${r}" non è un'espressione regolare valida`); } }
    if (!Array.isArray(g?.tools) || g.tools.length === 0) errors.push(`${p}.tools: almeno uno strumento`);
    else for (const t of g.tools) if (!toolNames.has(t)) errors.push(`${p}.tools: "${t}" non è nel manifest`);
    if (!Array.isArray(g?.instructions) || g.instructions.length === 0 || g.instructions.some((x) => typeof x !== "string" || x.length < 10)) errors.push(`${p}.instructions: elenco di regole`);
    for (const [j, e] of (g?.examples || []).entries()) {
      if (typeof e?.frase !== "string" || e.frase.length < 3) errors.push(`${p}.examples[${j}].frase: manca`);
      if (!Array.isArray(e?.chiamate) || e.chiamate.length === 0) errors.push(`${p}.examples[${j}].chiamate: almeno una`);
      else for (const c of e.chiamate) if (!toolNames.has(c?.strumento)) errors.push(`${p}.examples[${j}]: strumento "${c?.strumento}" non è nel manifest`);
    }
  }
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
  // Dati pubblici facoltativi (GET /api/pubblico/<app>/<nome>): letture senza
  // account, per pagine pubbliche come il sito del locale.
  if (plugin.feeds != null) {
    if (typeof plugin.feeds !== "object") errors.push("feeds: deve essere un oggetto { nome: funzione }");
    else for (const [name, fn] of Object.entries(plugin.feeds)) {
      if (!/^[a-z][a-z0-9-]*$/.test(name)) errors.push(`feeds.${name}: nome non valido (minuscole, cifre, trattini)`);
      if (typeof fn !== "function") errors.push(`feeds.${name}: deve essere una funzione ({ db, clock }) => dati`);
    }
  }
  return errors;
}
