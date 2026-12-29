// Se chi è entrato deve ancora confermare condizioni d'uso o informativa
// privacy: "loading" (non si sa ancora), "pending" (documenti da confermare),
// "ok". Senza rete (il server non risponde entro WAIT), o se la lettura
// fallisce, si entra lo stesso: il servizio non si ferma per questo, lo si
// chiede alla prossima apertura.
import { useEffect, useRef, useState } from "react";
import { pendingDocuments } from "./core/legal";
import { DOCUMENTS, subscribeMyAcceptances } from "./legalData";

const WAIT = 5_000;

export function useLegalStatus(uid, enabled) {
  const active = Boolean(enabled && uid && DOCUMENTS.length > 0);
  const [state, setState] = useState({ uid: null, status: "loading", acceptances: [] });
  const passed = useRef(null); // chi è già entrato: non lo si interrompe a metà servizio

  useEffect(() => {
    if (!active) return undefined;
    let answered = false; // il server ha detto che manca una conferma
    const letIn = (acceptances = []) => {
      if (passed.current === uid) return;
      passed.current = uid;
      setState({ uid, status: "ok", acceptances });
    };
    const timer = setTimeout(() => { if (!answered) letIn(); }, WAIT);
    const unsubscribe = subscribeMyAcceptances(uid, (acceptances, { known }) => {
      if (passed.current === uid) return;
      if (pendingDocuments(DOCUMENTS, acceptances).length === 0) letIn(acceptances);
      else if (known) { answered = true; setState({ uid, status: "pending", acceptances }); }
    }, (err) => {
      console.error("[legale] Lettura conferme fallita:", err);
      letIn();
    });
    return () => { clearTimeout(timer); unsubscribe(); };
  }, [uid, active]);

  if (!active) return { status: "ok", acceptances: [] };
  return state.uid === uid ? state : { status: "loading", acceptances: [] };
}
