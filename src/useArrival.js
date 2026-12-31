// Entrata automatica: quando guardare la rete e cosa ricordare sul dispositivo.
// Le regole sono in core/arrival.js, i dati in workplaceData.js e shiftsData.js.
import { useCallback, useEffect, useRef, useState } from "react";
import { arrivalStep, atWorkplace, nextSeen, nextUse } from "./core/arrival.js";
import { timeText, workDay } from "./core/shifts.js";
import { ARRIVAL_AVAILABLE, readNetwork, saveWorkplaceNetwork, subscribeWorkplace, subscribeWorkplaceNetwork } from "./workplaceData";
import { clockIn, clockOut, shiftErrorText, undoClockIn } from "./shiftsData";
import { useClocks, useNow, useRota, useShifts } from "./useStaffHours";

const CHECK_EVERY = 5 * 60_000;
const failed = (what) => (err) => console.error(`[entrata automatica] ${what}:`, err);

/** Guarda la rete adesso, ogni pochi minuti e quando si torna sull'app. Solo ad app aperta. */
function useNetworkCheck(active, onSeen) {
  const latest = useRef(onSeen);
  latest.current = onSeen;
  useEffect(() => {
    if (!active) return undefined;
    let gone = false;
    const check = () => { if (!document.hidden) readNetwork().then((seen) => { if (!gone) latest.current(seen); }); };
    check();
    const id = setInterval(check, CHECK_EVERY);
    document.addEventListener("visibilitychange", check);
    window.addEventListener("online", check);
    return () => { gone = true; clearInterval(id); document.removeEventListener("visibilitychange", check); window.removeEventListener("online", check); };
  }, [active]);
}

// `active`: solo da entrati. Prima il database rifiuta, e chi è rifiutato non riceve più niente.
export function useWorkplaceEnabled(active = true) {
  const [enabled, setEnabled] = useState(false);
  useEffect(() => (ARRIVAL_AVAILABLE && active ? subscribeWorkplace((c) => setEnabled(c.enabled), failed("Impostazione non letta")) : undefined), [active]);
  return enabled;
}
export function useWorkplaceNetwork(active = true) {
  const [network, setNetwork] = useState(null);
  useEffect(() => (active ? subscribeWorkplaceNetwork(setNetwork, failed("Rete non letta")) : undefined), [active]);
  return network;
}

/** Alla cassa: tiene scritta la rete del locale. */
export function useWorkplaceBeacon(active) {
  const on = useWorkplaceEnabled(active) && active;
  const saved = useRef({ code: null, at: 0 });
  useNetworkCheck(on, (seen) => {
    if (!seen || (saved.current.code === seen.code && Date.now() - saved.current.at < 3_600_000)) return;
    saveWorkplaceNetwork(seen).then(() => { saved.current = { code: seen.code, at: Date.now() }; }, failed("Rete non salvata"));
  });
}

// Quello che ricorda questo telefono, per persona: la scelta, l'ultima volta al
// locale, i «no» di oggi. Non va nel database.
const memoryKey = (uid) => `mdp.arrival.${uid}`;
const readMemory = (uid) => { try { return JSON.parse(localStorage.getItem(memoryKey(uid))) || {}; } catch { return {}; } };
export function useArrivalMemory(uid) {
  const [memory, setMemory] = useState(() => readMemory(uid));
  const remember = useCallback((fields) => {
    const next = { ...readMemory(uid), ...fields };
    try { localStorage.setItem(memoryKey(uid), JSON.stringify(next)); } catch { /* si ricorda finché l'app è aperta */ }
    setMemory(next);
    window.dispatchEvent(new CustomEvent("mdp-arrival", { detail: uid }));
  }, [uid]);
  useEffect(() => {
    const reread = (e) => { if (e.detail === uid) setMemory(readMemory(uid)); };
    window.addEventListener("mdp-arrival", reread);
    return () => window.removeEventListener("mdp-arrival", reread);
  }, [uid]);
  return [memory, remember];
}

/** Quando la persona tocca l'app, al più una volta al minuto. Resta sul telefono. */
function useAppUse(active, onUse) {
  const latest = useRef(onUse);
  latest.current = onUse;
  useEffect(() => {
    if (!active) return undefined;
    let last = 0;
    const touched = () => { if (Date.now() - last > 60_000) { last = Date.now(); latest.current(); } };
    document.addEventListener("click", touched, true);
    return () => document.removeEventListener("click", touched, true);
  }, [active]);
}

/** Per il telefono di una persona → { step, done, busy, error, … } da mostrare (ArrivalCard.jsx). */
export function useArrival({ uid, name }) {
  const [memory, remember] = useArrivalMemory(uid);
  const now = useNow();
  const day = workDay(now);
  const network = useWorkplaceNetwork();
  const clocks = useClocks(uid);
  const shifts = useShifts({ from: day, to: day, uid });
  const rota = useRota({ from: day, to: day });
  const [seen, setSeen] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [done, setDone] = useState(null); // { text, undo }
  const entering = useRef(false);
  const clock = clocks?.[0] || null;
  const ready = Boolean(clocks && shifts && rota);
  const here = atWorkplace(network, seen, now);

  useNetworkCheck(memory.choice !== "no", setSeen);
  useAppUse(ready && memory.choice !== "no", () => remember({ used: nextUse({ used: memory.used, clock, now: Date.now() }) }));
  // Prima si decide con l'ultima volta di prima, poi si aggiorna.
  const lastSeen = memory.lastSeen ? new Date(memory.lastSeen) : null;
  const step = ready ? arrivalStep({ uid, here, choice: memory.choice || null, clock, shifts, rota, skipped: memory.skipped, lastSeen, used: memory.used, stayed: memory.stayed, now }) : null;
  const kind = step?.kind || null;
  useEffect(() => {
    if (!ready || memory.choice !== "yes") return;
    const next = nextSeen({ here, clock, lastSeen, now });
    if (next && Number(next) !== Number(lastSeen)) remember({ lastSeen: Number(next) });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, here, now, clock?.shift]);

  const run = async (action, after) => {
    setBusy(true); setError(null);
    try { await action(); setDone(after); return true; } catch (err) { setError(shiftErrorText(err)); return false; } finally { setBusy(false); }
  };
  const enter = () => run(() => clockIn({ uid, name, source: "wifi" }), { text: `Buon lavoro, ${name}! Entrata segnata alle ${timeText(new Date())}.`, undo: true });
  useEffect(() => {
    if (kind !== "enter" || entering.current) return;
    entering.current = true;
    enter().then((ok) => { if (ok) entering.current = false; else remember({ skipped: day }); });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kind]);
  useEffect(() => { if (!done) return undefined; const id = setTimeout(() => setDone(null), done.undo ? 20_000 : 6000); return () => clearTimeout(id); }, [done]);

  return {
    step, done, busy, error, name,
    accept: () => remember({ choice: "yes" }),
    refuse: () => remember({ choice: "no" }),
    enter,
    enterThen: () => run(() => clockIn({ uid, name, source: "phone", start: step.at }), { text: `Buon lavoro, ${name}! Entrata segnata alle ${timeText(step.at)}.` }),
    skip: () => remember({ skipped: day }),
    leave: () => run(() => clockOut({ uid, name }, step.at), { text: `Uscita segnata alle ${timeText(step.at)}.` }),
    stay: () => remember({ stayed: clock.shift, lastSeen: Date.now(), used: null }),
    undo: async () => { remember({ skipped: day }); await run(() => undoClockIn(uid), { text: "Fatto: entrata tolta." }); },
    close: () => { setDone(null); setError(null); },
  };
}
