// Dalla frase («i Rossi di stasera») alla prenotazione giusta. Nessuna o più
// di una: un errore con i candidati, mai una scelta a caso.
import { coversLabel, isBooked } from "../src/core/reservations.js";
import { closestNames, soundIndex } from "../src/core/soundMatch.js";
import { dmy, normalize } from "./text.js";

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const SMALL_WORDS = new Set(["i", "il", "la", "gli", "le", "lo", "dei", "di", "della", "famiglia", "fam", "signor", "signora", "signori", "tavolo", "prenotazione"]);
const words = (t) => normalize(t).split(/[^a-z0-9]+/).filter((w) => w && !SMALL_WORDS.has(w));

/** "Rossi · 28/11/2026 20:30 · 4 adulti" */
export const reservationText = (r) => [r.name || "senza nome", `${dmy(r.date)}${r.time ? ` ${r.time}` : ""}`, coversLabel(r.covers)].join(" · ");
const candidates = (list) => list.slice(0, 8).map((r) => ({ id: r.id, nome: reservationText(r) }));

/** Quelle con quel nome, anche detto senza «famiglia»; se nessuna è scritta così, quella che suona uguale. */
export function byName(list, name) {
  const said = words(name);
  if (said.length === 0) return { found: [], sounds: false };
  const has = (all, some) => some.length > 0 && some.every((w) => all.includes(w));
  const same = list.filter((r) => words(r.name).join(" ") === said.join(" "));
  if (same.length) return { found: same, sounds: false };
  const near = list.filter((r) => has(words(r.name), said) || has(said, words(r.name)));
  if (near.length) return { found: near, sounds: false };
  return { found: closestNames(said.join(" "), soundIndex(list.map((r) => words(r.name).join(" ")))).maybe.map((n) => list[n]), sounds: true };
}

/** → { r, updateTime, sounds }: una prenotazione ancora da venire. sounds: il nome era scritto in un altro modo. */
export async function findReservation(ctx, { prenotazioneId, nome, giorno, ora_attuale: ora }) {
  const load = async (id, sounds = false) => {
    const { doc, updateTime } = await ctx.db.get(`reservations/${id}`, { meta: true });
    if (!doc) throw new ctx.ToolError("NOT_FOUND", "Questa prenotazione non c'è più: cercala di nuovo con nome e giorno.");
    if (doc.status === "started") throw new ctx.ToolError("CONFLICT", `${doc.name || "Questa prenotazione"}: sono già a tavola, la prenotazione non si cambia più.`);
    if (!isBooked(doc)) throw new ctx.ToolError("CONFLICT", `La prenotazione di ${doc.name || "questo cliente"} è già stata disdetta o chiusa.`);
    return { r: { ...doc, id }, updateTime, sounds };
  };
  if (prenotazioneId) return load(prenotazioneId);
  if (!String(nome || "").trim()) throw new ctx.ToolError("INVALID_INPUT", "Serve il nome della prenotazione (nome) o il suo id (prenotazioneId, da menu_prenotazioni_cerca).");
  if (giorno && !DAY.test(giorno)) throw new ctx.ToolError("INVALID_INPUT", "giorno va nel formato AAAA-MM-GG.");
  const where = giorno ? [["date", ">=", giorno], ["date", "<=", giorno]] : [["date", ">=", ctx.clock.today]];
  const all = await ctx.db.query("reservations", { where, orderBy: [["date", "asc"]] });
  const match = byName(all.filter(isBooked), nome);
  const time = ora ? String(ora).padStart(5, "0") : null;
  const found = time ? match.found.filter((r) => r.time === time) : match.found;
  if (found.length === 1) return load(found[0].id, match.sounds);
  if (found.length > 1) throw new ctx.ToolError("AMBIGUOUS", `Ci sono ${found.length} prenotazioni che corrispondono a "${nome}": quale? Poi richiama con prenotazioneId.`, { candidates: candidates(found) });
  const seated = byName(all.filter((r) => r.status === "started"), nome).found[0];
  if (seated) return load(seated.id);
  const others = match.found.length ? match.found : all.filter(isBooked);
  throw new ctx.ToolError("NOT_FOUND", `Nessuna prenotazione da venire a nome "${nome}"${giorno ? ` il ${dmy(giorno)}` : ""}${time ? ` alle ${time}` : ""}.`, { candidates: candidates(others) });
}
