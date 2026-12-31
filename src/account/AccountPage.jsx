// Profilo › Il mio account: password, email personale, uscire ovunque.
import React, { useEffect, useState } from "react";
import { Check, KeyRound, LogOut, Mail, Trash2 } from "lucide-react";
import { Field, Notice, SectionTitle, SidePanel, TillButton, tillInputStyle } from "../TillUi";
import { PanelHeader } from "../settings/SettingsUi";
import { confirmAction } from "../confirmDialog";
import { MIN_PASSWORD_LENGTH } from "../staffData";
import { loginName } from "../staffUsername";
import { staffLogout } from "../staffSession";
import { rememberStaffPassword } from "../lastStaffAccount";
import { changeMyPassword, wrongPassword } from "../passwordData";
import { CONTACT_AVAILABLE, confirmContact, leaveEverywhere, loadContact, removeContact, saveContact } from "../accountData";
import { googleAvailable } from "../googleAccessData";
import { MyGoogle } from "./GoogleAccess";
import { useAccountService } from "./useAccountService";

const errorText = (err) => (wrongPassword(err) ? "La password di adesso non è giusta." : err.code?.startsWith?.("auth/") || !err.code ? "Non riuscito: controlla la connessione e riprova." : err.message);

function useAction() {
  const [state, setState] = useState({ busy: false, notice: null });
  const run = async (work, okText = null) => {
    setState({ busy: true, notice: null });
    try { await work(); setState({ busy: false, notice: okText && { tone: "ok", text: okText } }); return true; } catch (err) { console.error("[account]", err); setState({ busy: false, notice: { tone: "error", text: errorText(err) } }); return false; }
  };
  return { ...state, run };
}
const box = (t) => ({ display: "grid", gap: 12, padding: 14, borderRadius: 14, border: `1.5px solid ${t.line}` });

function MyPassword({ t, email }) {
  const [open, setOpen] = useState(false);
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const action = useAction();
  const save = async (e) => {
    e.preventDefault();
    if (await action.run(async () => { await changeMyPassword(current, next); await rememberStaffPassword(email, next); }, "Password cambiata.")) { setOpen(false); setCurrent(""); setNext(""); }
  };
  return (
    <section aria-label="Password" style={{ display: "grid", gap: 10 }}>
      <SectionTitle t={t}>Password</SectionTitle>
      {!open ? <TillButton t={t} icon={KeyRound} onClick={() => setOpen(true)}>Cambia la password</TillButton> : (
        <form onSubmit={save} style={box(t)}>
          <Field t={t} label="Password di adesso"><input type="password" autoComplete="current-password" style={tillInputStyle(t)} value={current} onChange={(e) => setCurrent(e.target.value)} /></Field>
          <Field t={t} label="Password nuova" hint={`Almeno ${MIN_PASSWORD_LENGTH} caratteri.`}><input type="password" autoComplete="new-password" style={tillInputStyle(t)} value={next} onChange={(e) => setNext(e.target.value)} /></Field>
          <TillButton t={t} type="submit" variant="primary" size={56} icon={Check} disabled={action.busy || !current || next.length < MIN_PASSWORD_LENGTH || next === current}>Salva</TillButton>
        </form>
      )}
      <Notice notice={action.notice} />
    </section>
  );
}

function MyEmail({ t }) {
  const [saved, setSaved] = useState(undefined); // undefined: non si sa ancora
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [step, setStep] = useState("show"); // show | edit | code
  const action = useAction();
  useEffect(() => { loadContact().then(setSaved, (err) => { console.error("[account]", err); setSaved(null); }); }, []);
  if (saved === undefined) return null;
  const send = async (e) => { e.preventDefault(); if (await action.run(() => saveContact(email, password))) { setPassword(""); setStep("code"); } };
  const confirm = async (e) => { e.preventDefault(); if (await action.run(async () => setSaved(await confirmContact(code)), "Email confermata.")) { setCode(""); setStep("show"); } };
  const remove = async () => {
    if (await confirmAction({ title: "Togliere la tua email?", message: "Non riceverai più i riassunti e non potrai rimettere la password da solo.", confirmLabel: "Togli", danger: true })) await action.run(async () => { await removeContact(); setSaved(null); });
  };
  return (
    <section aria-label="La tua email" style={{ display: "grid", gap: 10 }}>
      <SectionTitle t={t}>La tua email</SectionTitle>
      {step === "show" && (
        <>
          <div style={{ fontSize: 16, lineHeight: 1.45, overflowWrap: "anywhere" }}>{saved || "Serve a rimettere la password da solo e a ricevere i riassunti. I colleghi non la vedono."}</div>
          <TillButton t={t} icon={Mail} onClick={() => setStep("edit")}>{saved ? "Cambia email" : "Aggiungi la tua email"}</TillButton>
          {saved && <TillButton t={t} variant="danger" icon={Trash2} disabled={action.busy} onClick={remove}>Togli l'email</TillButton>}
        </>
      )}
      {step === "edit" && (
        <form onSubmit={send} style={box(t)}>
          <Field t={t} label="Email"><input type="email" inputMode="email" autoComplete="email" style={tillInputStyle(t)} value={email} onChange={(e) => setEmail(e.target.value)} /></Field>
          <Field t={t} label="La tua password" hint="Per essere sicuri che sei tu."><input type="password" autoComplete="current-password" style={tillInputStyle(t)} value={password} onChange={(e) => setPassword(e.target.value)} /></Field>
          <TillButton t={t} type="submit" variant="primary" size={56} disabled={action.busy || !email || !password}>Mandami il codice</TillButton>
        </form>
      )}
      {step === "code" && (
        <form onSubmit={confirm} style={box(t)}>
          <Field t={t} label="Codice" hint={`Sei cifre, mandate a ${email}.`}><input inputMode="numeric" autoComplete="one-time-code" maxLength={7} style={tillInputStyle(t)} value={code} onChange={(e) => setCode(e.target.value)} /></Field>
          <TillButton t={t} type="submit" variant="primary" size={56} icon={Check} disabled={action.busy || code.replace(/\D/g, "").length < 6}>Conferma</TillButton>
          <TillButton t={t} type="button" onClick={() => setStep("edit")}>Non è arrivato</TillButton>
        </form>
      )}
      <Notice notice={action.notice} />
    </section>
  );
}

export default function AccountPage({ t, session, backLabel, onBack }) {
  const service = useAccountService();
  const action = useAction();
  const leave = async () => {
    if (!(await confirmAction({ title: "Uscire da tutti i dispositivi?", message: "Serve se hai perso il telefono. Gli altri dispositivi escono entro un'ora, questo subito.", confirmLabel: "Esci ovunque", danger: true }))) return;
    if (await action.run(leaveEverywhere)) await staffLogout();
  };
  return (
    <SidePanel t={t} sheet label="Il mio account" header={<PanelHeader t={t} title="Il mio account" subtitle={`${session.name} · ${loginName(session.user.email)}`} onBack={onBack} backLabel={backLabel} />}>
      <div style={{ display: "grid", gap: 26, paddingTop: 6 }}>
        <MyPassword t={t} email={session.user.email} />
        {googleAvailable() && <MyGoogle t={t} />}
        {CONTACT_AVAILABLE && service.email && <MyEmail t={t} />}
        {service.accesso && <TillButton t={t} icon={LogOut} disabled={action.busy} onClick={leave}>Esci da tutti i dispositivi</TillButton>}
        <Notice notice={action.notice} />
      </div>
    </SidePanel>
  );
}
