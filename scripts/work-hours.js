// `npm run ore`: quanto si è lavorato sull'app, giorno per giorno, letto dalle
// conversazioni con Claude Code salvate su questo computer. Il file che ne esce
// si carica in «Come va l'app» › Ore. Legge solo orari, conteggi e titoli dei
// commit: mai il testo delle conversazioni, e niente esce dal computer.
//
//   npm run ore                    ultimi 31 giorni
//   npm run ore -- --da=2026-12-01 da un giorno in poi; dove le conversazioni non
//                                  ci sono più, le ore si stimano dai commit
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import readline from "node:readline";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { workByDay, workTotals, mergeDays, readWorkFile, tokensText, allTokens, dayOf } from "../src/core/workLog.js";
import { dollarText } from "../src/core/workBilling.js";
import { modelName } from "../src/core/modelPrices.js";

// La cartella principale, anche quando si lancia da un worktree.
const HERE = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const ROOT = path.dirname(execFileSync("git", ["rev-parse", "--path-format=absolute", "--git-common-dir"], { cwd: HERE, encoding: "utf8" }).trim());
// L'app e le due che lavorano con lei, nella stessa cartella madre (masseria/). Fino al
// 30/12/2026 erano sparse in quella sopra: le ore di prima si leggono ancora da lì.
const PARENT = path.dirname(ROOT);
const REPOS = [ROOT, path.join(PARENT, "assistente"), path.join(PARENT, "haccp")].filter((dir) => fs.existsSync(dir));
const PREFIXES = [PARENT, ...["masseria-menu", "Automation-BOT", "HACCP-Control"].map((name) => path.join(path.dirname(PARENT), name))].map((dir) => dir.replace(/[^a-zA-Z0-9]/g, "-"));

const from = process.argv.find((a) => a.startsWith("--da="))?.slice(5) || dayOf(new Date(Date.now() - 31 * 24 * 3600_000));
if (!/^\d{4}-\d{2}-\d{2}$/.test(from)) { console.error("Il giorno va scritto così: --da=2026-12-01"); process.exit(1); }

function transcripts() {
  const home = path.join(os.homedir(), ".claude", "projects");
  if (!fs.existsSync(home)) return [];
  const since = Date.parse(`${from}T00:00:00`) - 24 * 3600_000;
  return fs.readdirSync(home).filter((dir) => PREFIXES.some((p) => dir.startsWith(p)))
    .flatMap((dir) => fs.readdirSync(path.join(home, dir), { recursive: true }).filter((f) => f.endsWith(".jsonl")).map((f) => path.join(home, dir, f)))
    .filter((file) => fs.statSync(file).mtimeMs >= since);
}

const fromPerson = (line) => (line.type === "user" && line.origin?.kind === "human")
  || (line.type === "attachment" && line.attachment?.type === "queued_command" && line.attachment.origin?.kind === "human");

function tokensOf(model, usage) {
  const hour = usage.cache_creation?.ephemeral_1h_input_tokens || 0;
  return {
    model, fast: usage.speed === "fast", input: usage.input_tokens || 0, output: usage.output_tokens || 0,
    read: usage.cache_read_input_tokens || 0, write5: Math.max(0, (usage.cache_creation_input_tokens || 0) - hour), write1h: hour,
  };
}

async function readEvents() {
  const events = [], replies = new Map(); // una risposta è divisa in più righe con lo stesso conteggio
  for (const file of transcripts()) {
    for await (const text of readline.createInterface({ input: fs.createReadStream(file), crlfDelay: Infinity })) {
      if (!/"type":"(user|assistant|attachment)"/.test(text)) continue;
      let line;
      try { line = JSON.parse(text); } catch { continue; }
      const at = Date.parse(line.timestamp);
      if (!["user", "assistant", "attachment"].includes(line.type) || !at || dayOf(at) < from) continue;
      const usage = line.type === "assistant" ? line.message?.usage : null;
      if (line.type === "attachment" && !fromPerson(line)) continue;
      const who = { at, session: line.sessionId, agent: line.agentId || null };
      events.push({ ...who, person: fromPerson(line) });
      if (usage && line.message.id && line.message.model !== "<synthetic>") replies.set(line.message.id, { ...who, person: false, usage: tokensOf(line.message.model, usage) });
    }
  }
  return [...events, ...replies.values()];
}

const commits = () => REPOS.flatMap((cwd) => execFileSync("git", ["log", "--all", "--no-merges", `--since=${from}T00:00:00`, "--format=%at%x09%s"], { cwd, encoding: "utf8" })
  .split("\n").filter(Boolean).map((line) => { const [at, title] = line.split("\t"); return { at: Number(at) * 1000, title }; }))
  .filter((c) => dayOf(c.at) >= from);

const folder = path.join(ROOT, "demo", ".recordings");
fs.mkdirSync(folder, { recursive: true });
const file = path.join(folder, "ore-di-lavoro.json");
// Le giornate già contate restano, anche quando le conversazioni non ci sono più.
const before = fs.existsSync(file) ? readWorkFile(fs.readFileSync(file, "utf8")) : { days: [], error: null };
if (before.error) { console.error(`Il file di prima non si legge: spostalo e riprova, così non si perde.\n${file}`); process.exit(1); }
const days = mergeDays(before.days, workByDay(await readEvents(), commits()));
fs.writeFileSync(file, JSON.stringify({ type: "ore-di-lavoro", days }, null, 2));

const h = (m) => `${(m / 60).toFixed(1)} h`.padStart(7);
const row = (name, t) => console.log(`${name}  ${h(t.minutes)}  ${h(t.agentMinutes)}  ${h(t.crewMinutes)}  ${String(t.mostAgents).padStart(6)}  ${tokensText(t.tokens).padStart(12)}  ${dollarText(t.cost).padStart(8)}${t.unpriced ? "  (una parte senza prezzo)" : ""}${t.estimated ? `  (${t.days > 1 ? `${t.estimated} giornate ` : ""}stimate dai commit)` : ""}`);
console.log("giorno      persona   claude   agenti uno per uno (quanti)   token   valore di listino");
for (const d of days) row(d.day, workTotals([d]));
const total = workTotals(days);
row("in tutto  ", total);
for (const m of total.models) console.log(`  ${modelName(m.model)}: ${m.cost === null ? "prezzo non noto, aggiungilo in src/core/modelPrices.js" : dollarText(m.cost)}`);
if (days.every((d) => allTokens(d) === 0)) console.log("Nessun token trovato: le conversazioni sono su un altro computer?");
console.log(`\nFile da caricare in «Come va l'app» › Ore e costi:\n${file}`);
