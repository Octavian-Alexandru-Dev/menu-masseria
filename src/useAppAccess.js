// L'arrivo da un'altra app, o da un collegamento per la password: cosa mostrare
// prima dell'area staff. → { step, … } o { step: null } se non c'è niente da fare.
import { useCallback, useEffect, useRef, useState } from "react";
import { cameFromOurApps, enterWithCode, followSharedLogout, openApp, takeIncoming, whoseCode } from "./appAccess";
import { LINKED_APPS, accessStep } from "./core/appAccess.js";
import { haccpLink } from "./haccpLink";
import { assistantLink } from "./assistantLink";

const HREF = { haccp: haccpLink, assistente: assistantLink };
let incoming; // una volta per caricamento, anche se la pagina si ridisegna

export function useAppAccess(session) {
  if (incoming === undefined) incoming = takeIncoming();
  const [state, setState] = useState(() => {
    if (!incoming) return { step: null };
    if (incoming.kind === "reimposta") return { step: "reset", code: incoming.code };
    return { step: incoming.kind === "link" ? "link" : "enter", ...incoming };
  });
  const uid = session.user?.uid || null;
  const known = session.status !== "loading";
  const done = useCallback(() => { incoming = null; setState({ step: null }); }, []);

  const enter = useCallback(async (code) => {
    setState({ step: "opening" });
    try { await enterWithCode(code); done(); } catch (err) { setState({ step: "failed", message: err.message }); }
  }, [done]);

  const started = useRef(false);
  useEffect(() => {
    if (state.step !== "enter" || !known || started.current) return;
    started.current = true;
    (async () => {
      try {
        const trusted = cameFromOurApps();
        const who = trusted && !uid ? { uid: null, name: "" } : await whoseCode(state.code);
        const step = accessStep({ currentUid: uid, codeUid: who.uid, trusted });
        if (step === "ignore") done();
        else if (step === "enter") await enter(state.code);
        else setState({ step: "ask", name: who.name, code: state.code });
      } catch (err) {
        // Già dentro: un codice scaduto non interessa a nessuno.
        if (uid) done(); else setState({ step: "failed", message: err.message });
      }
    })();
  }, [state, known, uid, enter, done]);

  // Mandati qui da un'altra app per entrarci con questo account.
  const ready = session.status === "ready" && !session.member.mustChangePassword;
  const email = session.user?.email;
  const linking = state.step === "link" && ready;
  useEffect(() => { if (linking) openApp(state.app, HREF[state.app](email)); }, [linking, state.app, email]);

  useEffect(() => {
    if (!uid) return undefined;
    const check = () => { if (!document.hidden) followSharedLogout(); };
    check();
    document.addEventListener("visibilitychange", check);
    return () => document.removeEventListener("visibilitychange", check);
  }, [uid]);

  if (state.step === "link") return ready ? { step: "leaving", appName: LINKED_APPS[state.app] } : { step: null };
  return { ...state, enter: () => enter(state.code), done };
}
