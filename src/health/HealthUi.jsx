// Pezzi comuni a «Come va l'app» e alle segnalazioni.
import React, { useEffect, useRef, useState } from "react";
import { CalendarDays, Printer, LayoutGrid, UtensilsCrossed, BookOpen, UsersRound, BarChart3, Sparkles, ClipboardCheck, Smartphone, Play, ChevronRight } from "lucide-react";
import { FONT, TillButton } from "../TillUi";
import { topicOf } from "../core/topics.js";
import { loadAudio } from "../feedbackData";

const ICONS = { calendar: CalendarDays, printer: Printer, tables: LayoutGrid, dishes: UtensilsCrossed, menu: BookOpen, people: UsersRound, chart: BarChart3, sparkles: Sparkles, clipboard: ClipboardCheck, phone: Smartphone };

export function TopicMark({ t, topic, size = 44 }) {
  const Icon = ICONS[topicOf(topic).icon] || Smartphone;
  return (
    <span aria-hidden="true" style={{ width: size, height: size, borderRadius: size * 0.3, flexShrink: 0, display: "grid", placeItems: "center", background: `color-mix(in srgb, ${t.primary} 12%, ${t.card})`, color: t.primary }}>
      <Icon size={size * 0.5} />
    </span>
  );
}

const when = (at) => (at?.toDate ? at.toDate() : null);
/** «oggi 14:05», «28 dic 09:12». */
export function momentText(at) {
  const d = when(at);
  if (!d) return "adesso";
  const time = d.toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit" });
  return d.toDateString() === new Date().toDateString() ? `oggi ${time}` : `${d.toLocaleDateString("it-IT", { day: "numeric", month: "short" })} ${time}`;
}

/** Una riga che si apre: disegno, titolo, sotto, stato a destra. */
export function Row({ t, mark, title, detail, status, onClick }) {
  return (
    <button type="button" onClick={onClick} className="mdp-btn" style={{
      display: "flex", alignItems: "center", gap: 12, width: "100%", minHeight: 72, padding: "12px 14px", borderRadius: 16, textAlign: "left",
      border: `1.5px solid ${t.line}`, background: t.card, color: t.ink, cursor: "pointer", fontFamily: FONT,
    }}>
      {mark}
      <span style={{ flex: 1, minWidth: 0 }}>
        <span style={{ display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden", overflowWrap: "anywhere", fontSize: 16, fontWeight: 650, lineHeight: 1.3 }}>{title}</span>
        <span style={{ display: "block", fontSize: 14, color: t.inkSoft, marginTop: 3, lineHeight: 1.35 }}>{detail}</span>
        {status && <span style={{ display: "block", marginTop: 6 }}>{status}</span>}
      </span>
      <ChevronRight size={20} color={t.inkSoft} style={{ flexShrink: 0 }} aria-hidden="true" />
    </button>
  );
}

/** La voce di una segnalazione: si scarica solo quando si tocca «Ascolta». */
export function VoiceNote({ t, id, seconds }) {
  const [state, setState] = useState({ url: null, busy: false, text: null });
  const url = useRef(null);
  useEffect(() => () => { if (url.current) URL.revokeObjectURL(url.current); }, []);
  const load = async () => {
    setState({ url: null, busy: true, text: null });
    try {
      const blob = await loadAudio(id);
      if (!blob) { setState({ url: null, busy: false, text: "La registrazione non c'è più." }); return; }
      url.current = URL.createObjectURL(blob);
      setState({ url: url.current, busy: false, text: null });
    } catch { setState({ url: null, busy: false, text: "Non riesco a scaricarla. Riprova." }); }
  };
  if (state.url) return <audio controls autoPlay src={state.url} aria-label="Registrazione" style={{ width: "100%", height: 54 }} />;
  return (
    <div style={{ display: "grid", gap: 8, justifyItems: "start" }}>
      <TillButton t={t} icon={Play} disabled={state.busy} onClick={load}>{state.busy ? "Un attimo…" : `Ascolta (${seconds} s)`}</TillButton>
      {state.text && <span role="status" style={{ fontSize: 15, color: t.inkSoft }}>{state.text}</span>}
    </div>
  );
}

export const Empty = ({ t, children }) => <p style={{ margin: 0, padding: "26px 16px", textAlign: "center", fontSize: 16, lineHeight: 1.45, color: t.inkSoft }}>{children}</p>;
export const Page = ({ children, wide = false }) => <div style={{ width: "100%", maxWidth: wide ? 1180 : 720, margin: "0 auto", display: "grid", gap: 14, paddingTop: 4 }}>{children}</div>;
export const List = ({ label, children }) => <div role="group" aria-label={label} style={{ display: "grid", gap: 10 }}>{children}</div>;
