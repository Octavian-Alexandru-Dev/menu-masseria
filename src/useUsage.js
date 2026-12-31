// Quando contare i tocchi, e i dati per la pagina «Uso» (core/usage.js).
import { useEffect, useState } from "react";
import { USAGE_AVAILABLE, removeExpiredUsage, subscribeUsage, subscribeUsageOn } from "./usageData";

const failed = (what) => (err) => console.error(`[uso] ${what}:`, err);

export function useUsageOn(active = true) {
  const [on, setOn] = useState(null);
  useEffect(() => (USAGE_AVAILABLE && active ? subscribeUsageOn(setOn, failed("Impostazione non letta")) : undefined), [active]);
  return on;
}

/** Nell'area del personale, da entrati. La raccolta si scarica solo se è accesa. */
export function useUsageTracking(active, { device, getScreen }) {
  const on = useUsageOn(active);
  useEffect(() => {
    if (!active || !on) return undefined;
    let stop = null;
    let gone = false;
    import("./usageTracking").then((m) => { if (!gone) stop = m.startUsageTracking({ device, getScreen }); }).catch(failed("Raccolta non avviata"));
    return () => { gone = true; stop?.(); };
  }, [active, on, device, getScreen]);
}

export function useUsage({ canClean }) {
  const [docs, setDocs] = useState(null);
  const [broken, setBroken] = useState(false);
  useEffect(() => subscribeUsage(setDocs, (err) => { failed("Lettura")(err); setBroken(true); }), []);
  const ready = Boolean(docs);
  useEffect(() => {
    if (ready && canClean) removeExpiredUsage(docs).catch(failed("Pulizia"));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, canClean]);
  return { docs, broken };
}
