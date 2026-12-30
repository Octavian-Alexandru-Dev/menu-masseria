// Il riassunto da incollare a chi sviluppa (anche a Claude): errori aperti e
// richieste senza risposta, in testo. Puro. Senza i nomi di chi ha scritto.
import { byImportance, errorState, ERROR_KINDS, ERROR_STATES, isOpenError } from "./errorReports.js";
import { demandByTopic, isOpen, kindOf, newestFirst } from "./feedback.js";
import { topicOf } from "./topics.js";

export function devBrief({ errors, feedback, version, now = Date.now() }) {
  const open = byImportance(errors, now).filter((e) => isOpenError(e, now));
  const waiting = newestFirst(feedback).filter(isOpen);
  const lines = [`# Situazione dell'app (versione ${version})`, "", `## Errori aperti: ${open.length}`];
  for (const e of open) {
    lines.push("", `### ${ERROR_KINDS[e.kind] || e.kind} · ${e.count} volte · ${ERROR_STATES[errorState(e, now)].label}`, e.message,
      `Dove: ${[e.screen, e.place, e.device, e.role, e.version].filter(Boolean).join(" · ")}`);
    if (e.stack) lines.push("```", e.stack, "```");
  }
  lines.push("", `## Richieste aperte: ${waiting.length}`);
  for (const f of waiting) lines.push(`- [${kindOf(f.kind).label} · ${topicOf(f.topic).label}] ${f.text || `(solo voce, ${f.audioSeconds} secondi)`}`);
  const demand = demandByTopic(feedback, now);
  if (demand.length > 0) lines.push("", "## Cosa chiedono di più", ...demand.map((d) => `- ${d.topic.label}: ${d.total} da ${d.people} ${d.people === 1 ? "persona" : "persone"}`));
  return lines.join("\n");
}
