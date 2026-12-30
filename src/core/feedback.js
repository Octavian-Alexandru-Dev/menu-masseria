// Le segnalazioni del personale (un errore, una domanda, un'idea), scritte o a
// voce, e la risposta di chi sviluppa. Puro: letture e scritture in
// ../feedbackData.js, accessi in firestore.rules, spiegazione in
// docs/segnalazioni.md.
import { guessTopic, TOPICS } from "./topics.js";

export const FEEDBACK_KINDS = [
  { key: "error", label: "Non funziona", hint: "Cosa hai toccato e cosa è successo" },
  { key: "question", label: "Una domanda", hint: "Cosa vuoi sapere" },
  { key: "idea", label: "Un'idea", hint: "Cosa vorresti poter fare" },
];
// open: aspetta ancora qualcosa.
export const FEEDBACK_STATES = [
  { key: "new", label: "Inviata", open: true },
  { key: "doing", label: "Ci stiamo lavorando", open: true },
  { key: "done", label: "Fatto", open: false },
  { key: "declined", label: "Non si fa", open: false },
];
export const FEEDBACK_TEXT_MAX = 1000;
export const REPLY_MAX = 1000;

// La voce si salva nel database, dove un documento arriva al massimo a 1 MB.
export const AUDIO_MAX_SECONDS = 60;
export const AUDIO_MAX_BYTES = 900_000;
export const AUDIO_BITS_PER_SECOND = 32_000;
/** Dopo tanti giorni da una segnalazione chiusa la registrazione si cancella (la scritta resta). */
export const AUDIO_KEEP_DAYS = 60;

export const kindOf = (key) => FEEDBACK_KINDS.find((k) => k.key === key) || FEEDBACK_KINDS[0];
export const stateOf = (key) => FEEDBACK_STATES.find((s) => s.key === key) || FEEDBACK_STATES[0];
export const isOpen = (feedback) => stateOf(feedback.status).open;

/** → { value, error }: i campi da salvare, senza ora né autore (li mette chi scrive). */
export function buildFeedback({ kind, text, audio = null, screen = "", device = "", version = "" }) {
  const clean = String(text || "").trim();
  if (!FEEDBACK_KINDS.some((k) => k.key === kind)) return { value: null, error: "Scegli di cosa si tratta." };
  if (!clean && !audio) return { value: null, error: "Scrivi qualcosa, o registra la voce." };
  if (clean.length > FEEDBACK_TEXT_MAX) return { value: null, error: `Troppo lungo: al massimo ${FEEDBACK_TEXT_MAX} caratteri. Puoi dirlo a voce.` };
  if (audio && audio.size > AUDIO_MAX_BYTES) return { value: null, error: "La registrazione è troppo lunga: rifalla più breve." };
  return {
    value: {
      kind, text: clean, topic: guessTopic(clean, screen), audioSeconds: audio ? Math.max(1, Math.round(audio.seconds)) : 0,
      screen, device, version, status: "new", reply: "", roadmapId: null,
    },
    error: null,
  };
}

const ms = (at) => (at?.toMillis ? at.toMillis() : at instanceof Date ? at.getTime() : null);
const DAY = 24 * 3600_000;

/** Le più recenti in cima; quella appena inviata (senza ora del server) prima di tutte. */
export const newestFirst = (list) => [...list].sort((a, b) => (ms(b.createdAt) ?? Infinity) - (ms(a.createdAt) ?? Infinity) || 0);

/** Registrazioni da cancellare: segnalazione chiusa da più di AUDIO_KEEP_DAYS. */
export const expiredAudio = (list, now = Date.now()) => list.filter((f) => f.audioSeconds > 0 && !isOpen(f) && ms(f.updatedAt) !== null && now - ms(f.updatedAt) > AUDIO_KEEP_DAYS * DAY);

/**
 * Cosa chiedono di più: per ogni argomento quante segnalazioni, di quante
 * persone diverse, quante ancora aperte e quante negli ultimi `recentDays`.
 * In cima chi interessa più persone (una sola che insiste non fa una maggioranza).
 */
export function demandByTopic(list, now = Date.now(), recentDays = 7) {
  return TOPICS.map((topic) => {
    const mine = list.filter((f) => f.topic === topic.key);
    return {
      topic,
      total: mine.length,
      people: new Set(mine.map((f) => f.createdBy?.uid)).size,
      open: mine.filter(isOpen).length,
      recent: mine.filter((f) => ms(f.createdAt) === null || now - ms(f.createdAt) < recentDays * DAY).length,
    };
  }).filter((row) => row.total > 0).sort((a, b) => b.people - a.people || b.total - a.total || b.recent - a.recent);
}

/** { [id della cosa da fare]: { total, people } }: quante segnalazioni la chiedono. */
export function votesByRoadmap(list) {
  const votes = {};
  for (const f of list) {
    if (!f.roadmapId) continue;
    const v = (votes[f.roadmapId] ||= { total: 0, uids: new Set() });
    v.total += 1;
    v.uids.add(f.createdBy?.uid);
  }
  return Object.fromEntries(Object.entries(votes).map(([id, v]) => [id, { total: v.total, people: v.uids.size }]));
}
