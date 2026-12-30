// Le schermate prima di entrare: arrivo da un'altra app e password nuova.
import React, { useState } from "react";
import { Check, LogIn, X } from "lucide-react";
import { THEMES } from "../shared";
import { CardTitle, StaffCard } from "../StaffCard";
import { StaffLoadingScreen } from "../staff-shared";
import { Field, Notice, TillButton, tillInputStyle } from "../TillUi";
import { MIN_PASSWORD_LENGTH } from "../staffData";
import { resetErrorText, resetPassword } from "../passwordData";

function ResetPassword({ t, code, onDone }) {
  const [next, setNext] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const save = async (e) => {
    e.preventDefault();
    setBusy(true); setError(null);
    try { await resetPassword(code, next); onDone(); } catch (err) { console.error("[account] Password non cambiata:", err); setError(resetErrorText(err)); setBusy(false); }
  };
  return (
    <StaffCard t={t}>
      <CardTitle t={t} title="Scegli una password nuova" subtitle="Poi entri subito." />
      <form onSubmit={save} style={{ display: "grid", gap: 14, marginTop: 20 }}>
        <Field t={t} label="Password nuova" hint={`Almeno ${MIN_PASSWORD_LENGTH} caratteri.`}><input type="password" autoComplete="new-password" style={tillInputStyle(t)} value={next} onChange={(e) => setNext(e.target.value)} /></Field>
        <Notice notice={error && { tone: "error", text: error }} />
        <TillButton t={t} type="submit" variant="primary" size={60} icon={Check} disabled={busy || next.length < MIN_PASSWORD_LENGTH}>{busy ? "Salvataggio…" : "Salva ed entra"}</TillButton>
        <TillButton t={t} type="button" icon={X} onClick={onDone}>Lascia stare</TillButton>
      </form>
    </StaffCard>
  );
}

/** access: useAppAccess. null se non c'è niente da mostrare. */
export default function AccessScreen({ theme, access }) {
  const t = THEMES[theme] || THEMES.minimal;
  if (access.step === "reset") return <ResetPassword t={t} code={access.code} onDone={access.done} />;
  if (access.step === "ask") {
    return (
      <StaffCard t={t}>
        <CardTitle t={t} title={`Vuoi entrare come ${access.name}?`} subtitle="Se non sei tu, premi No." />
        <div style={{ display: "grid", gap: 12, marginTop: 20 }}>
          <TillButton t={t} variant="primary" size={60} icon={LogIn} onClick={access.enter}>Entra come {access.name}</TillButton>
          <TillButton t={t} icon={X} onClick={access.done}>No</TillButton>
        </div>
      </StaffCard>
    );
  }
  if (access.step === "failed") {
    return (
      <StaffCard t={t}>
        <CardTitle t={t} title="Non sei ancora dentro" subtitle={access.message} />
        <TillButton t={t} variant="primary" size={60} icon={LogIn} onClick={access.done} style={{ width: "100%", marginTop: 20 }}>Entra con la password</TillButton>
      </StaffCard>
    );
  }
  return <StaffLoadingScreen theme={theme} />;
}
