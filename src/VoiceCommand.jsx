// Il pulsante per parlare all'app, in Tavoli e dentro una comanda (solo sul
// telefono e sul tablet: il programma della cassa non ha il riconoscimento
// della voce). Si tiene premuto mentre si parla, o si tocca una volta e si
// ferma da solo. Cosa vuol dire la frase lo decide core/voiceCommands.js, cosa
// fare chi lo mostra (onCommand); qui solo il pulsante e il riquadro con ciò
// che è stato capito, i dubbi da risolvere con un tocco e «Annulla».
import React, { useEffect, useRef, useState } from "react";
import { Mic, X } from "lucide-react";
import { understand } from "./core/voiceCommands";
import { speechSupported, useSpeech } from "./useSpeech";
import { FONT, STATUS, TOUCH, TillButton } from "./TillUi";

const HOLD_MS = 350; // sotto è un tocco, non una pressione
const CLOSE_AFTER_MS = 8000;

/**
 * context: { dishes, openOrders, inTable } (understand)
 * onCommand(comando, frase, altre ipotesi) → il riquadro da mostrare: { text, tone, actions: [{ label, onClick, primary }], groups: [{ label, actions }] }, o null
 * card/onCard: il riquadro, tenuto da chi mostra il pulsante (può aprirne uno suo).
 */
export function VoiceCommand({ t, context, onCommand, card, onCard, style }) {
  const pressedAt = useRef(0);
  const speech = useSpeech((text, others) => {
    const { heard, command } = understand([text, ...others], context);
    onCard(onCommand(command, heard, others));
  }, context.dishes.map((d) => d.item.name));
  const [supported] = useState(speechSupported);

  const settled = card && card.tone === "ok" && !card.groups?.length;
  useEffect(() => {
    if (!settled) return undefined;
    const id = setTimeout(() => onCard(null), CLOSE_AFTER_MS);
    return () => clearTimeout(id);
  }, [card, settled]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!supported) return null;

  const press = (e) => {
    if (e.button) return;
    e.preventDefault(); // niente selezione né menu del browser tenendo premuto
    if (speech.listening) { speech.finish(); pressedAt.current = 0; return; }
    e.currentTarget.setPointerCapture?.(e.pointerId);
    pressedAt.current = Date.now();
    onCard(null);
    speech.start();
  };
  const release = () => {
    if (!pressedAt.current) return;
    if (Date.now() - pressedAt.current >= HOLD_MS) speech.finish();
    else speech.finishAlone();
    pressedAt.current = 0;
  };
  // Tastiera e lettori di schermo: niente pressione, un'attivazione apre e chiude.
  const byKeyboard = (e) => {
    if (e.key !== "Enter" && e.key !== " ") return;
    e.preventDefault();
    if (speech.listening) speech.finish();
    else { onCard(null); speech.start(); speech.finishAlone(); }
  };

  const shown = speech.listening ? null : card || (speech.error ? { text: speech.error, tone: "error" } : null);
  const close = () => { onCard(null); speech.clearError(); };
  const actionButton = (a) => (
    <TillButton key={a.label} t={t} size={TOUCH} variant={a.primary ? "primary" : "secondary"} onClick={() => { const next = a.onClick(); onCard(next || null); }} style={{ fontSize: 16, padding: "0 14px" }}>{a.label}</TillButton>
  );

  return (
    <div style={{ display: "grid", justifyItems: "end", gap: 10, pointerEvents: "none", fontFamily: FONT, ...style }}>
      {(speech.listening || shown) && (
        <div role={shown?.tone === "error" ? "alert" : "status"} aria-label="Comando a voce" style={{
          width: "min(420px, calc(100vw - 32px))", boxSizing: "border-box", padding: "12px 14px", borderRadius: 16, pointerEvents: "auto",
          background: t.card, color: t.ink, border: `1.5px solid ${shown?.tone === "error" ? STATUS.danger : t.line}`, boxShadow: "0 10px 28px rgba(0,0,0,.26)", display: "grid", gap: 10,
          maxHeight: "55dvh", overflowY: "auto",
        }}>
          <div style={{ display: "flex", alignItems: "flex-start", gap: 8 }}>
            <div style={{ flex: 1, minWidth: 0, fontSize: 17, fontWeight: 600, lineHeight: 1.35, overflowWrap: "anywhere" }}>
              {speech.listening ? (speech.partial || "Ti ascolto…") : shown.text}
            </div>
            {shown && (
              <button type="button" aria-label="Chiudi" onClick={close} className="mdp-btn" style={{ width: TOUCH, height: TOUCH, margin: "-10px -10px 0 0", border: "none", background: "none", color: t.inkSoft, cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}><X size={22} /></button>
            )}
          </div>
          {shown?.groups?.map((g) => (
            <div key={g.label} role="group" aria-label={g.label} style={{ display: "grid", gap: 6 }}>
              <div style={{ fontSize: 15, fontWeight: 600, color: STATUS.waiting }}>{g.label}</div>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>{g.actions.map(actionButton)}</div>
            </div>
          ))}
          {shown?.actions?.length > 0 && <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>{shown.actions.map(actionButton)}</div>}
        </div>
      )}
      <button type="button" aria-label={speech.listening ? "Ti ascolto: lascia per finire" : "Parla: tieni premuto"} aria-pressed={speech.listening}
        onPointerDown={press} onPointerUp={release} onPointerCancel={release} onContextMenu={(e) => e.preventDefault()} onKeyDown={byKeyboard}
        className="mdp-btn" style={{
          width: 60, height: 60, borderRadius: 30, pointerEvents: "auto", cursor: "pointer", touchAction: "none", userSelect: "none", WebkitUserSelect: "none", WebkitTouchCallout: "none",
          border: `2px solid ${speech.listening ? "#fff" : t.line}`, background: speech.listening ? STATUS.danger : t.card, color: speech.listening ? "#fff" : t.primary,
          boxShadow: speech.listening ? `0 0 0 8px ${STATUS.danger}40` : "0 6px 18px rgba(0,0,0,.22)", display: "flex", alignItems: "center", justifyContent: "center",
        }}>
        <Mic size={27} strokeWidth={2.2} />
      </button>
    </div>
  );
}
