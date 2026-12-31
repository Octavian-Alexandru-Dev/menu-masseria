// Entrata automatica: arrivando al locale l'app se ne accorge dalla rete e
// segna l'entrata, senza che nessuno ci pensi. Puro: dati, ora e quello che il
// dispositivo ricorda arrivano da chi chiama (src/useArrival.js).
//
// La cassa dice qual è la rete del locale; il telefono, quando l'app è aperta,
// guarda se è la stessa. Niente posizione, niente elenco dei dispositivi.
import { forgotten, plannedSpan, toDate, workDay } from "./shifts.js";

const MINUTE = 60_000;
export const EARLY = 45 * MINUTE; // prima del turno: è già arrivato per lavorare
export const AWAY = 30 * MINUTE; // fuori dalla rete da così tanto: forse è andato via
const JUST_LEFT = 60 * MINUTE; // ha appena finito: non si rientra da soli
const LONG_GAP = 4 * 60 * MINUTE; // di nuovo qui dopo tanto, senza essere mai uscito
const NETWORK_LASTS = 48 * 60 * MINUTE; // oltre, l'indirizzo può essere passato ad altri
const WORKING = 10 * MINUTE; // usa l'app da così tanto: non l'ha solo aperta
export const PAUSE = 90 * MINUTE; // senza toccarla da così tanto: prima era un altro pezzo di giornata
export const UNDO_WITHIN = 10 * MINUTE; // come in firestore.rules (shiftClocks)

/** network: { v4?, v6?, at } scritto dalla cassa · seen: { kind, code } del telefono → true | false | null (non si sa) */
export function atWorkplace(network, seen, now) {
  if (!seen?.code || !network?.[seen.kind]) return null;
  const at = toDate(network.at);
  if (!at || now - at > NETWORK_LASTS) return null;
  return network[seen.kind] === seen.code;
}

/** L'ultima volta visto al locale, da ricordare sul telefono. Un buco lungo si tiene: serve a chiedere quando è uscito. */
export function nextSeen({ here, clock, lastSeen, now }) {
  if (here !== true) return lastSeen;
  return clock && lastSeen && lastSeen > toDate(clock.start) && now - lastSeen > LONG_GAP ? lastSeen : now;
}

/**
 * Chi non ha il Wi-Fi del locale: da quando a quando ha usato l'app, { first, last }
 * in millisecondi. Resta sul telefono, serve solo a proporre un'ora da confermare.
 * Con l'entrata aperta una pausa lunga si tiene: serve a chiedere quando è uscito.
 */
export function nextUse({ used, clock, now }) {
  const t = Number(now);
  if (!used) return { first: t, last: t };
  if (t - used.last <= PAUSE) return { ...used, last: t };
  return clock && used.last > toDate(clock.start) ? used : { first: t, last: t };
}

/** Da quando lavora, a giudicare dall'app: solo dentro il suo turno, o se oggi nessuno ha turni previsti. */
function guessed({ used, mine, rota, ends, now }) {
  if (!used || used.last - used.first < WORKING || now - used.last > PAUSE) return null;
  if (workDay(used.first) !== workDay(now) || ends.some((end) => end >= used.first)) return null;
  const planned = mine.map(plannedSpan).some((p) => p.start && used.first >= p.start - EARLY && used.first < p.end);
  return planned || rota.length === 0 ? { kind: "guess", at: new Date(used.first) } : null;
}

/** L'uscita da proporre a chi risulta dentro ma non è più al locale, o null. */
function leaving({ here, clock, rota, lastSeen, used, stayed, now }) {
  const start = toDate(clock.start);
  if (clock.source === "phone" && here !== true) {
    const on = rota.some((r) => { const p = plannedSpan(r); return p.start <= now && p.end > now; });
    return used && stayed !== clock.shift && used.last > start && now - used.last > PAUSE && (!on || forgotten(clock, now)) ? { kind: "leave", at: new Date(used.last) } : null;
  }
  if (stayed === clock.shift || !lastSeen || lastSeen <= start) return null;
  const gap = now - lastSeen;
  if (here === true) return gap > LONG_GAP ? { kind: "leave", at: lastSeen } : null;
  if (here !== false || gap < AWAY) return null;
  const still = rota.some((r) => { const p = plannedSpan(r); return p.start <= now && p.end > now; });
  return still && !forgotten(clock, now) ? null : { kind: "leave", at: lastSeen };
}

/**
 * Cosa fare adesso: null, o { kind }
 *   "ask"     la prima volta: vuole che l'app segni l'entrata da sola?
 *   "enter"   segnala: ha un turno adesso (o oggi nessuno ha turni previsti)
 *   "suggest" è qui ma non era previsto: si chiede con un tocco
 *   "guess"   { at } non è sul Wi-Fi, ma usa l'app da quell'ora: ha cominciato allora?
 *   "leave"   { at } è andato via senza segnare l'uscita
 *
 * choice: "yes" | "no" | null · clock: la sua entrata aperta · shifts: i suoi turni
 * fatti oggi · rota: i turni previsti oggi di tutti · skipped: il giorno in cui ha
 * detto di no · used: quando ha usato l'app (nextUse) · stayed: l'entrata per cui ha detto «sono ancora al lavoro»
 */
export function arrivalStep({ uid, here, choice, clock, shifts, rota, skipped, lastSeen, used, stayed, now }) {
  if (choice === "no") return null;
  const mine = rota.filter((r) => r.uid === uid);
  if (clock) return choice === "yes" || clock.source === "phone" ? leaving({ here, clock, rota: mine, lastSeen, used, stayed, now }) : null;
  if (skipped === workDay(now)) return null;
  const ends = shifts.map((s) => toDate(s.end)).filter(Boolean);
  if (here !== true) return guessed({ used, mine, rota, ends, now });
  if (!choice) return { kind: "ask" };
  const due = mine.map(plannedSpan).some((p) => p.start && now >= p.start - EARLY && now < p.end && !ends.some((end) => end > p.start - EARLY));
  if (due) return { kind: "enter" };
  if (ends.some((end) => now - end < JUST_LEFT)) return null;
  return rota.length === 0 && ends.length === 0 ? { kind: "enter" } : { kind: "suggest" };
}

/** Un'entrata segnata da sola si può ancora togliere. */
export const canUndo = (clock, now) => clock?.source === "wifi" && now - toDate(clock.start) < UNDO_WITHIN;
