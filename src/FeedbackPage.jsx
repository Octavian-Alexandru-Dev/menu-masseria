// «Segnala»: chi lavora dice cosa non va, chiede o propone, a voce o
// scrivendo, e rilegge qui la risposta. Per tutti, telefono e cassa. onHealth:
// alla cassa si passa da qui per «Come va l'app» (la barra in alto è piena).
// Regole in core/feedback.js, spiegazione in docs/segnalazioni.md.
import React, { useEffect, useState } from "react";
import { Activity, CircleAlert, CircleHelp, Lightbulb, Mic, Square, Trash2, Send, CircleCheck } from "lucide-react";
import { FONT, STATUS, TillButton, SidePanel, SectionTitle, Field, Notice, StatusPill, tillInputStyle } from "./TillUi";
import { HubRow, PanelHeader } from "./settings/SettingsUi";
import { AUDIO_MAX_SECONDS, FEEDBACK_KINDS, FEEDBACK_TEXT_MAX, kindOf, stateOf } from "./core/feedback.js";
import { recorderSupported, useRecorder } from "./useRecorder";
import { sendFeedback, subscribeMyFeedback } from "./feedbackData";
import { momentText, Page, VoiceNote } from "./health/HealthUi";

const KIND_ICONS = { error: CircleAlert, question: CircleHelp, idea: Lightbulb };
const STATE_COLOR = { new: STATUS.waiting, doing: STATUS.waiting, done: STATUS.ok, declined: STATUS.danger };

function KindPicker({ t, value, onChange }) {
  return (
    <div role="group" aria-label="Di cosa si tratta" style={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: 10 }}>
      {FEEDBACK_KINDS.map((k) => {
        const Icon = KIND_ICONS[k.key];
        const active = k.key === value;
        return (
          <button key={k.key} type="button" aria-pressed={active} onClick={() => onChange(k.key)} className="mdp-btn" style={{
            minHeight: 92, padding: "12px 6px", borderRadius: 16, display: "grid", justifyItems: "center", alignContent: "center", gap: 8, cursor: "pointer", fontFamily: FONT, fontSize: 15, fontWeight: 700, lineHeight: 1.2,
            border: `2px solid ${active ? t.primary : t.line}`, background: active ? t.primary : t.card, color: active ? t.bg : t.ink,
          }}><Icon size={28} aria-hidden="true" />{k.label}</button>
        );
      })}
    </div>
  );
}

function Recorder({ t, rec }) {
  if (rec.audio) {
    return (
      <div style={{ display: "grid", gap: 10 }}>
        <audio controls src={rec.audio.url} aria-label="La tua registrazione" style={{ width: "100%", height: 54 }} />
        <TillButton t={t} icon={Trash2} onClick={rec.discard}>Cancella e rifai</TillButton>
      </div>
    );
  }
  return (
    <button type="button" onClick={rec.recording ? rec.stop : rec.start} className="mdp-btn" style={{
      minHeight: 96, borderRadius: 20, display: "flex", alignItems: "center", justifyContent: "center", gap: 14, cursor: "pointer", fontFamily: FONT, fontSize: 19, fontWeight: 700,
      border: `2px solid ${rec.recording ? STATUS.danger : t.primary}`, background: rec.recording ? STATUS.danger : t.card, color: rec.recording ? "#fff" : t.primary,
    }}>
      {rec.recording ? <Square size={28} fill="currentColor" aria-hidden="true" /> : <Mic size={32} aria-hidden="true" />}
      {rec.recording ? `Ho finito · ${rec.seconds} s di ${AUDIO_MAX_SECONDS}` : rec.asking ? "Consenti il microfono" : "Dillo a voce"}
    </button>
  );
}

function Mine({ t, list }) {
  if (!list?.length) return null;
  return (
    <section aria-label="Le tue segnalazioni" style={{ display: "grid", gap: 10 }}>
      <SectionTitle t={t}>Le tue segnalazioni</SectionTitle>
      {list.map((f) => {
        const Icon = KIND_ICONS[f.kind] || CircleAlert;
        return (
          <article key={f.id} style={{ padding: 14, borderRadius: 16, border: `1.5px solid ${t.line}`, background: t.card, display: "grid", gap: 10 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
              <Icon size={22} color={t.primary} aria-hidden="true" />
              <span style={{ flex: 1, fontSize: 14, color: t.inkSoft }}>{kindOf(f.kind).label} · {momentText(f.createdAt)}</span>
              <StatusPill color={STATE_COLOR[f.status]}>{stateOf(f.status).label}</StatusPill>
            </div>
            {f.text && <div style={{ fontSize: 16, lineHeight: 1.45, whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{f.text}</div>}
            {f.audioSeconds > 0 && <VoiceNote t={t} id={f.id} seconds={f.audioSeconds} />}
            {f.reply && <div style={{ padding: 12, borderRadius: 12, background: `color-mix(in srgb, ${t.primary} 9%, ${t.card})`, fontSize: 16, lineHeight: 1.45, whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}><strong>Risposta: </strong>{f.reply}</div>}
          </article>
        );
      })}
    </section>
  );
}

export default function FeedbackPage({ t, session, backLabel, onBack, onHealth = null }) {
  const [kind, setKind] = useState("error");
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState(null);
  const [mine, setMine] = useState(null);
  const rec = useRecorder();
  const uid = session.user.uid;
  useEffect(() => subscribeMyFeedback(uid, setMine, (err) => console.error("[segnalazioni] Lettura:", err)), [uid]);

  const send = async () => {
    setBusy(true);
    setNotice(null);
    try {
      await sendFeedback({ kind, text, audio: rec.audio, authorName: session.name });
      setText("");
      rec.discard();
      setNotice({ tone: "ok", text: "Inviata, grazie. La risposta la trovi qui sotto." });
    } catch (err) {
      setNotice({ tone: "error", text: err?.code ? "Non è partita. Controlla la connessione e riprova." : err.message });
    } finally { setBusy(false); }
  };

  return (
    <SidePanel t={t} sheet label="Segnala" header={<PanelHeader t={t} title="Segnala" onBack={onBack} backLabel={backLabel} />}
      footer={(
        <>
          <Notice notice={notice || (rec.error ? { tone: "error", text: rec.error } : null)} />
          <TillButton t={t} variant="primary" size={60} icon={notice?.tone === "ok" ? CircleCheck : Send} disabled={busy || rec.recording || rec.asking || (!text.trim() && !rec.audio)} onClick={send}>{busy ? "Invio…" : "Invia"}</TillButton>
        </>
      )}>
      <Page>
        {onHealth && <HubRow t={t} icon={Activity} label="Come va l'app" description="Errori, richieste, cosa arriverà, ore di lavoro" onClick={onHealth} />}
        <KindPicker t={t} value={kind} onChange={setKind} />
        {recorderSupported() && <Recorder t={t} rec={rec} />}
        <Field t={t} label={recorderSupported() ? "Oppure scrivi" : "Scrivi"} hint={kindOf(kind).hint}>
          <textarea value={text} maxLength={FEEDBACK_TEXT_MAX} rows={4} onChange={(e) => { setText(e.target.value); setNotice(null); }} style={{ ...tillInputStyle(t), padding: 14, resize: "vertical", lineHeight: 1.4 }} />
        </Field>
        <p style={{ margin: 0, fontSize: 14, lineHeight: 1.45, color: t.inkSoft }}>La legge chi sviluppa l'app, insieme all'amministratore. La voce la sente solo chi sviluppa. Non dire nomi o telefoni dei clienti.</p>
        <Mine t={t} list={mine} />
      </Page>
    </SidePanel>
  );
}
