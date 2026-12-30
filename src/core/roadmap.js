// La tabella di marcia: cosa si potrebbe fare, cosa viene dopo, cosa è fatto.
// I dati stanno in roadmap.json (radice del repo): li aggiorna chi sviluppa,
// alla fine di ogni lavoro o quando da una chiacchierata esce un'idea (regola in
// CLAUDE.md). Puro. Le regole di scrittura: docs/segnalazioni.md.
import { TOPICS } from "./topics.js";

export const STAGES = [
  { key: "doing", label: "In corso" },
  { key: "next", label: "Prossime" },
  { key: "idea", label: "Idee" },
  { key: "done", label: "Fatte" },
];
export const SIZES = { S: "Piccola", M: "Media", L: "Grande" };
export const TITLE_MAX = 50;
export const TEXT_MAX = 180;
export const STEP_MAX = 60;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

/** Errori di scrittura in roadmap.json, in parole. [] = a posto. */
export function roadmapProblems(items) {
  const seen = new Set();
  return items.flatMap((item) => {
    const bad = [];
    if (!/^[a-z0-9-]{3,60}$/.test(item.id || "")) bad.push("id mancante o con caratteri strani");
    if (seen.has(item.id)) bad.push("id ripetuto");
    seen.add(item.id);
    if (!TOPICS.some((topic) => topic.key === item.topic)) bad.push(`argomento sconosciuto: ${item.topic}`);
    if (!STAGES.some((s) => s.key === item.stage)) bad.push(`fase sconosciuta: ${item.stage}`);
    if (!SIZES[item.size]) bad.push("grandezza: S, M o L");
    if (!item.title || item.title.length > TITLE_MAX) bad.push(`titolo obbligatorio, al massimo ${TITLE_MAX} caratteri`);
    for (const key of ["what", "why"]) if (!item[key] || item[key].length > TEXT_MAX) bad.push(`${key}: obbligatorio, al massimo ${TEXT_MAX} caratteri`);
    if (!Array.isArray(item.steps) || item.steps.length < 2 || item.steps.length > 5 || item.steps.some((s) => !s || s.length > STEP_MAX)) bad.push(`steps: da 2 a 5 passi, al massimo ${STEP_MAX} caratteri`);
    if (!DATE.test(item.updated || "")) bad.push("updated: AAAA-MM-GG");
    return bad.map((text) => `${item.id || "?"}: ${text}`);
  });
}

/** Le cose di ogni fase, prima quelle chieste da più persone. Le fatte: le più recenti. */
export function roadmapByStage(items, votes = {}) {
  const asked = (item) => votes[item.id]?.people || 0;
  return STAGES.map((stage) => ({
    stage,
    items: items.filter((i) => i.stage === stage.key).sort((a, b) => (stage.key === "done" ? 0 : asked(b) - asked(a)) || b.updated.localeCompare(a.updated)),
  }));
}
