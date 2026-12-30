// Prima di entrare: chi amministra ha chiesto una password nuova (passwordData.js).
import React, { useState } from "react";
import { Check, LogOut } from "lucide-react";
import { THEMES } from "../shared";
import { StaffCard, CardTitle } from "../staff-shared";
import { staffLogout } from "../staffSession";
import { rememberStaffPassword } from "../lastStaffAccount";
import { MIN_PASSWORD_LENGTH } from "../staffData";
import { changeMyPassword, wrongPassword } from "../passwordData";
import { Field, Notice, TillButton, tillInputStyle } from "../TillUi";

export default function NewPasswordScreen({ theme, session }) {
  const t = THEMES[theme] || THEMES.minimal;
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [notice, setNotice] = useState(null);
  const [busy, setBusy] = useState(false);
  const ready = current && next.length >= MIN_PASSWORD_LENGTH && next !== current;
  const save = async (e) => {
    e.preventDefault();
    setBusy(true); setNotice(null);
    try {
      await changeMyPassword(current, next);
      await rememberStaffPassword(session.user.email, next);
    } catch (err) {
      console.error("[personale] Password non cambiata:", err);
      setNotice({ tone: "error", text: wrongPassword(err) ? "La password di adesso non è giusta." : "Password non cambiata: controlla la connessione e riprova." });
      setBusy(false);
    }
  };
  return (
    <StaffCard t={t}>
      <CardTitle t={t} title="Scegli una password nuova" subtitle={`${session.name}, chi gestisce il personale ti chiede di cambiarla.`} />
      <form onSubmit={save} style={{ display: "grid", gap: 14, marginTop: 20 }}>
        <Field t={t} label="Password di adesso"><input type="password" autoComplete="current-password" style={tillInputStyle(t)} value={current} onChange={(e) => setCurrent(e.target.value)} /></Field>
        <Field t={t} label="Password nuova" hint={next && next === current ? "Deve essere diversa da quella di adesso." : `Almeno ${MIN_PASSWORD_LENGTH} caratteri.`}><input type="password" autoComplete="new-password" style={tillInputStyle(t)} value={next} onChange={(e) => setNext(e.target.value)} /></Field>
        <Notice notice={notice} />
        <TillButton t={t} type="submit" variant="primary" size={60} icon={Check} disabled={busy || !ready}>{busy ? "Salvataggio…" : "Salva ed entra"}</TillButton>
        <TillButton t={t} type="button" icon={LogOut} onClick={staffLogout}>Esci</TillButton>
      </form>
    </StaffCard>
  );
}
