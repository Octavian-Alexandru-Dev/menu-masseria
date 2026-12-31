// «Password dimenticata?» dal login.
import React, { useState } from "react";
import { ArrowLeft, Mail } from "lucide-react";
import { CardTitle } from "../StaffCard";
import { Field, Notice, TillButton, tillInputStyle } from "../TillUi";
import { sendPasswordHelp } from "../passwordData";
import { useBack } from "../common/backStack";

const ASK = "Chiedi a chi gestisce il personale: in Personale › Persone › il tuo nome ti mostra un codice da inquadrare con il telefono.";
const RESULT = {
  sent: { tone: "ok", text: `Se il tuo account ha un'email, tra poco arriva un messaggio: aprilo e scegli la password nuova. Non arriva? ${ASK}` },
  ask: { tone: "ok", text: ASK },
};

export default function ForgotPassword({ t, user: initial, onBack }) {
  const [user, setUser] = useState(initial);
  const [state, setState] = useState(null); // null | "busy" | "sent" | "ask" | "offline"
  useBack(onBack);
  const submit = async (e) => { e.preventDefault(); setState("busy"); setState(await sendPasswordHelp(user)); };
  const notice = state === "offline" ? { tone: "error", text: "Nessuna connessione: riprova." } : RESULT[state];
  return (
    <form onSubmit={submit} style={{ display: "grid", gap: 16 }}>
      <CardTitle t={t} title="Password dimenticata" subtitle="Scrivi il tuo nome utente." />
      <Field t={t} label="Nome utente"><input value={user} onChange={(e) => setUser(e.target.value)} autoComplete="username" autoCapitalize="off" autoCorrect="off" spellCheck={false} style={tillInputStyle(t)} /></Field>
      <Notice notice={notice} />
      {!RESULT[state] && <TillButton t={t} type="submit" variant="primary" size={56} icon={Mail} disabled={!user.trim() || state === "busy"}>{state === "busy" ? "Un attimo…" : "Mandami come cambiarla"}</TillButton>}
      <TillButton t={t} type="button" icon={ArrowLeft} onClick={onBack}>Torna all'accesso</TillButton>
    </form>
  );
}
