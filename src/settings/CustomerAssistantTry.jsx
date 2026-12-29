// La prova dell'assistente dei clienti: si scrive come scriverebbe un cliente
// e risponde quello vero, con le regole salvate. Le richieste che lascia sono
// segnate «Prova» e non toccano il calendario.
import React, { useEffect, useRef, useState } from "react";
import { RotateCcw, Send } from "lucide-react";
import { tryAssistant } from "../customerAssistantApi";
import { FONT, Notice, SidePanel, TillButton, tillInputStyle } from "../TillUi";
import { PanelHeader } from "./SettingsUi";

const EXAMPLES = ["Avete posto sabato sera per 4?", "Che antipasti avete?", "Devo disdire la prenotazione di domani", "Posso portare il cane?"];

export default function CustomerAssistantTry({ t, sheet, onBack }) {
  const [messages, setMessages] = useState([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState(null);
  const end = useRef(null);
  useEffect(() => { end.current?.scrollIntoView?.({ block: "end" }); }, [messages, busy]);

  const send = async (said) => {
    const content = said.trim();
    if (!content || busy) return;
    const next = [...messages, { role: "user", content }];
    setMessages(next);
    setText("");
    setBusy(true);
    setNotice(null);
    try {
      const out = await tryAssistant(next);
      setMessages([...next, { role: "assistant", content: out.reply }]);
      if (out.richieste > 0) setNotice({ tone: "ok", text: "Ha lasciato una richiesta di prova: è in Prenotazioni › Richieste dei clienti." });
    } catch (err) {
      setMessages(messages);
      setText(content);
      setNotice({ tone: "error", text: err.message });
    } finally {
      setBusy(false);
    }
  };

  return (
    <SidePanel t={t} sheet={sheet} label="Prova dell'assistente"
      header={<PanelHeader t={t} title="Prova" subtitle="Scrivi come se fossi un cliente" onBack={onBack} backLabel="Assistente clienti" />}
      footer={(
        <form onSubmit={(e) => { e.preventDefault(); send(text); }} style={{ display: "grid", gap: 8 }}>
          <Notice notice={notice} />
          <div style={{ display: "flex", gap: 8 }}>
            <input aria-label="Messaggio del cliente" value={text} maxLength={500} placeholder="Scrivi un messaggio" onChange={(e) => setText(e.target.value)} style={{ ...tillInputStyle(t), flex: 1, minWidth: 0 }} />
            <TillButton t={t} variant="primary" icon={Send} type="submit" disabled={busy || !text.trim()}>Invia</TillButton>
          </div>
        </form>
      )}>
      <div style={{ display: "grid", gap: 10, paddingTop: 6, fontFamily: FONT }}>
        {messages.length === 0 && (
          <>
            <div style={{ fontSize: 16, color: t.inkSoft, lineHeight: 1.45 }}>Usa le regole salvate, anche se l'assistente è spento. Quello che lascia è segnato «Prova» e non cambia il calendario.</div>
            {EXAMPLES.map((x) => <TillButton key={x} t={t} size={48} disabled={busy} onClick={() => send(x)} style={{ justifyContent: "flex-start", textAlign: "left" }}>{x}</TillButton>)}
          </>
        )}
        <div role="log" aria-label="Conversazione di prova" style={{ display: "grid", gap: 10 }}>
          {messages.map((m, i) => (
            <div key={i} style={{
              justifySelf: m.role === "user" ? "end" : "start", maxWidth: "85%", padding: "10px 14px", borderRadius: 16, fontSize: 17, lineHeight: 1.45, whiteSpace: "pre-wrap", overflowWrap: "anywhere",
              background: m.role === "user" ? t.primary : t.card, color: m.role === "user" ? t.bg : t.ink, border: m.role === "user" ? "none" : `1.5px solid ${t.line}`,
            }}>{m.content}</div>
          ))}
          {busy && <div style={{ fontSize: 16, color: t.inkSoft }}>Sta scrivendo…</div>}
        </div>
        {messages.length > 0 && !busy && <TillButton t={t} variant="ghost" size={48} icon={RotateCcw} onClick={() => { setMessages([]); setNotice(null); }}>Ricomincia</TillButton>}
        <div ref={end} />
      </div>
    </SidePanel>
  );
}
