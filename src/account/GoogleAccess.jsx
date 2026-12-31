// Entrare con Google: il pulsante del login e, in «Il mio account», collegare e scollegare; l'invito ai nuovi.
import React, { useState } from "react";
import { Link2Off, LogIn, X } from "lucide-react";
import { THEMES } from "../shared";
import { CardTitle, StaffCard } from "../StaffCard";
import { Field, Notice, SectionTitle, TillButton, tillInputStyle } from "../TillUi";
import { confirmAction } from "../confirmDialog";
import { googleErrorText } from "../core/googleAccess";
import { wrongPassword } from "../passwordData";
import { confirmItsMe, linkGoogle, myAccessMethods, passwordJustTyped, recentRefusal, signInWithGoogle, unlinkGoogle } from "../googleAccessData";

function GoogleIcon({ size = 20 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden="true" style={{ flexShrink: 0 }}>
      <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
      <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
      <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24s.92 7.54 2.56 10.78l7.97-6.19z" />
      <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
    </svg>
  );
}

/** Nel login. Se va bene la schermata cambia da sola (useStaffSession). */
export function GoogleSignIn({ t, disabled }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(() => (recentRefusal() ? googleErrorText(recentRefusal()) : ""));
  const enter = async () => {
    setBusy(true);
    setError("");
    try { await signInWithGoogle(); } catch (err) { console.warn("[google] Accesso:", err.code); setError(googleErrorText(err.code)); } finally { setBusy(false); }
  };
  return (
    <>
      <TillButton t={t} type="button" size={56} icon={GoogleIcon} disabled={disabled || busy} onClick={enter}>{busy ? "Accesso…" : "Entra con Google"}</TillButton>
      <Notice notice={error ? { tone: "error", text: error } : null} />
    </>
  );
}

/** Collegare Google: prima la password (se non è stata appena scritta), poi la scelta dell'account. */
function LinkGoogle({ t, label, variant, trusted = false, onLinked }) {
  const [step, setStep] = useState(trusted ? "choose" : "start"); // start | password | choose
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const run = async (work) => {
    setBusy(true);
    setError("");
    try { await work(); } catch (err) {
      console.warn("[google] Collegamento:", err.code);
      setError(wrongPassword(err) && step === "password" ? "La password di adesso non è giusta." : googleErrorText(err.code));
    } finally { setBusy(false); }
  };
  const confirm = (e) => { e.preventDefault(); run(async () => { await confirmItsMe(password); setPassword(""); setStep("choose"); }); };
  // Un tocco a parte: aperta dopo un'attesa, la finestra di Google verrebbe bloccata.
  const link = () => run(async () => onLinked(await linkGoogle()));
  return (
    <>
      {step === "start" && <TillButton t={t} variant={variant} icon={GoogleIcon} onClick={() => setStep("password")}>{label}</TillButton>}
      {step === "password" && (
        <form onSubmit={confirm} style={{ display: "grid", gap: 12, padding: 14, borderRadius: 14, border: `1.5px solid ${t.line}` }}>
          <Field t={t} label="La tua password" hint="Per essere sicuri che sei tu."><input type="password" autoComplete="current-password" style={tillInputStyle(t)} value={password} onChange={(e) => setPassword(e.target.value)} /></Field>
          <TillButton t={t} type="submit" variant="primary" size={56} icon={LogIn} disabled={busy || !password}>Continua</TillButton>
        </form>
      )}
      {step === "choose" && <TillButton t={t} size={60} icon={GoogleIcon} disabled={busy} onClick={link}>Scegli l'account Google</TillButton>}
      <Notice notice={error ? { tone: "error", text: error } : null} />
    </>
  );
}

/** In «Il mio account». */
export function MyGoogle({ t }) {
  const [methods, setMethods] = useState(myAccessMethods);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState(null);
  const linked = (next) => { setMethods(next); setNotice({ tone: "ok", text: "Fatto: la prossima volta puoi toccare «Entra con Google»." }); };
  const remove = async () => {
    if (!(await confirmAction({ title: "Scollegare Google?", message: "Per entrare userai solo nome utente e password.", confirmLabel: "Scollega", danger: true }))) return;
    setBusy(true);
    try { setMethods(await unlinkGoogle()); setNotice({ tone: "ok", text: "Account Google scollegato." }); } catch (err) { console.warn("[google] Scollegare:", err.code); setNotice({ tone: "error", text: googleErrorText(err.code) }); } finally { setBusy(false); }
  };
  return (
    <section aria-label="Entrare con Google" style={{ display: "grid", gap: 10 }}>
      <SectionTitle t={t}>Entrare con Google</SectionTitle>
      <div style={{ fontSize: 16, lineHeight: 1.45, overflowWrap: "anywhere" }}>{methods.google || "Entri con un tocco, senza scrivere la password. Nome utente e password continuano a funzionare."}</div>
      {!methods.google && <LinkGoogle t={t} label="Collega il tuo account Google" onLinked={linked} />}
      {methods.google && methods.password && <TillButton t={t} variant="danger" icon={Link2Off} disabled={busy} onClick={remove}>Scollega Google</TillButton>}
      <Notice notice={notice} />
    </section>
  );
}

/** Dopo il primo accesso di una persona nuova, prima dell'app. */
export function GoogleInvite({ theme, name, onDone, onDecline }) {
  const t = THEMES[theme] || THEMES.minimal;
  return (
    <StaffCard t={t}>
      <CardTitle t={t} title={`Ciao, ${name}`} subtitle="Vuoi entrare con Google? La prossima volta basta un tocco, senza scrivere la password." />
      <div style={{ display: "grid", gap: 12, marginTop: 20 }}>
        <LinkGoogle t={t} label="Collega Google" trusted={passwordJustTyped()} onLinked={onDone} />
        <TillButton t={t} icon={X} onClick={onDecline}>Non ora</TillButton>
        <div style={{ fontSize: 15, color: t.inkSoft, lineHeight: 1.4, textAlign: "center" }}>Puoi farlo anche dopo, da Profilo › Il mio account.</div>
      </div>
    </StaffCard>
  );
}
