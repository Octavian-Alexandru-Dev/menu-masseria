// Entrata automatica sul telefono: un cartellino in basso che dice cosa ha
// fatto l'app, o chiede una cosa sola con due pulsanti (useArrival.js).
import React from "react";
import { Check, CircleCheck, Clock, CircleAlert, LogIn, LogOut, Undo2, Wifi, X } from "lucide-react";
import { FONT, STATUS, TillButton } from "./TillUi";
import { useArrival, useWorkplaceEnabled } from "./useArrival";
import { timeText } from "./core/shifts.js";

// Una domanda nuova è una voce qui.
const QUESTIONS = {
  ask: { icon: Wifi, title: "Sei arrivato al locale", text: () => "Vuoi che l'app segni da sola la tua entrata, quando arrivi?", yes: { label: "Sì, fai tu", icon: Check, act: "accept" }, no: { label: "No, grazie", icon: X, act: "refuse" } },
  suggest: { icon: LogIn, title: "Inizi a lavorare?", text: () => "Oggi non hai un turno previsto adesso.", yes: { label: "Entro", icon: LogIn, act: "enter" }, no: { label: "No", icon: X, act: "skip" } },
  guess: { icon: Clock, title: "Hai già cominciato a lavorare?", text: (step) => `Usi l'app dalle ${timeText(step.at)}, ma la tua entrata non è segnata.`, yes: { label: (step) => `Sì, dalle ${timeText(step.at)}`, icon: LogIn, act: "enterThen" }, no: { label: "No", icon: X, act: "skip" } },
  leave: { icon: LogOut, title: "Hai finito di lavorare?", text: (step) => `Alle ${timeText(step.at)} eri ancora al lavoro.`, yes: { label: (step) => `Esco alle ${timeText(step.at)}`, icon: LogOut, act: "leave" }, no: { label: "Lavoro ancora", icon: X, act: "stay" } },
};

function Card({ t, bottom, icon: Icon, color, title, children }) {
  return (
    <section aria-label="Entrata automatica" style={{
      position: "fixed", left: 12, right: 12, bottom: `calc(${bottom}px + env(safe-area-inset-bottom))`, zIndex: 45, maxWidth: 520, margin: "0 auto", padding: 16,
      borderRadius: 20, background: t.card, border: `1.5px solid ${t.line}`, boxShadow: "0 10px 34px rgba(0,0,0,.22)", color: t.ink, fontFamily: FONT, display: "grid", gap: 14,
    }}>
      <div role="status" style={{ display: "flex", gap: 12, alignItems: "center" }}>
        <span style={{ display: "grid", placeItems: "center", width: 48, height: 48, borderRadius: 48, background: color, color: "#fff", flexShrink: 0 }}><Icon size={26} aria-hidden="true" /></span>
        {title}
      </div>
      {children}
    </section>
  );
}
const Buttons = ({ children }) => <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>{children}</div>;

function Arrival({ t, person, bottom, hidden, onOpenChange }) {
  const a = useArrival(person);
  const question = a.step && QUESTIONS[a.step.kind];
  const open = Boolean(a.done || a.error || question);
  React.useEffect(() => { onOpenChange(open && !hidden); return () => onOpenChange(false); }, [open, hidden, onOpenChange]);
  if (!open || hidden) return null;
  const text = (v) => (typeof v === "function" ? v(a.step) : v);
  if (a.error || a.done) {
    return (
      <Card t={t} bottom={bottom} icon={a.error ? CircleAlert : CircleCheck} color={a.error ? STATUS.danger : STATUS.ok} title={<strong style={{ fontSize: 18, lineHeight: 1.3 }}>{a.error || a.done.text}</strong>}>
        {a.done?.undo && !a.error
          ? <Buttons><TillButton t={t} icon={Undo2} disabled={a.busy} onClick={a.undo}>Annulla</TillButton><TillButton t={t} variant="primary" icon={Check} onClick={a.close}>Va bene</TillButton></Buttons>
          : <TillButton t={t} icon={Check} onClick={a.close}>Va bene</TillButton>}
      </Card>
    );
  }
  return (
    <Card t={t} bottom={bottom} icon={question.icon} color={t.primary} title={(
      <span><strong style={{ display: "block", fontSize: 19, lineHeight: 1.2 }}>{question.title}</strong><span style={{ display: "block", marginTop: 4, fontSize: 16, lineHeight: 1.35, color: t.inkSoft }}>{question.text(a.step)}</span></span>
    )}>
      <Buttons>
        <TillButton t={t} icon={question.no.icon} disabled={a.busy} onClick={a[question.no.act]}>{question.no.label}</TillButton>
        <TillButton t={t} variant="primary" icon={question.yes.icon} disabled={a.busy} onClick={a[question.yes.act]}>{text(question.yes.label)}</TillButton>
      </Buttons>
    </Card>
  );
}

export default function ArrivalCard(props) {
  return useWorkplaceEnabled() ? <Arrival {...props} /> : null;
}
