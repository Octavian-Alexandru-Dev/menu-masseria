// I dati di «Come va l'app» (core/errorReports.js, core/feedback.js, core/workLog.js).
import { useEffect, useState } from "react";
import { subscribeErrorReports, removeExpiredErrors } from "./errorReportsData";
import { subscribeFeedback, removeExpiredAudio } from "./feedbackData";
import { subscribeBilling, subscribeWorkLog } from "./workLogData";
import { needsAttention } from "./core/errorReports.js";

const failed = (what, setFailed) => (err) => { console.error(`[come va l'app] Lettura ${what}:`, err); setFailed(true); };

export function useAppHealth({ isDeveloper }) {
  const [errors, setErrors] = useState(null);
  const [feedback, setFeedback] = useState(null);
  const [work, setWork] = useState(null);
  const [billing, setBilling] = useState(null);
  const [broken, setBroken] = useState(false);
  useEffect(() => subscribeErrorReports(setErrors, failed("errori", setBroken)), []);
  useEffect(() => subscribeFeedback(setFeedback, failed("segnalazioni", setBroken)), []);
  useEffect(() => subscribeWorkLog({ all: isDeveloper }, setWork, failed("ore", setBroken)), [isDeveloper]);
  useEffect(() => subscribeBilling(setBilling, failed("tariffa", setBroken)), []);
  // Pulizia di quello che è scaduto, una volta per apertura.
  const ready = Boolean(errors && feedback);
  useEffect(() => {
    if (!ready || !isDeveloper) return;
    removeExpiredErrors(errors);
    removeExpiredAudio(feedback).catch((err) => console.warn("[segnalazioni] Pulizia:", err?.message));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, isDeveloper]);
  return { errors, feedback, work, billing, broken };
}

/** Il numero sul pulsante di chi sviluppa: errori e segnalazioni nuovi. 0 per gli altri. */
export function useNewSignals(enabled) {
  const [errors, setErrors] = useState([]);
  const [feedback, setFeedback] = useState([]);
  useEffect(() => (enabled ? subscribeErrorReports(setErrors, (err) => console.error("[app] Lettura errori:", err)) : undefined), [enabled]);
  useEffect(() => (enabled ? subscribeFeedback(setFeedback, (err) => console.error("[app] Lettura segnalazioni:", err)) : undefined), [enabled]);
  return enabled ? errors.filter((e) => needsAttention(e)).length + feedback.filter((f) => f.status === "new").length : 0;
}
