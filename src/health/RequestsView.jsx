// Le richieste: di cosa si parla di più, e una per una con la risposta.
import React, { useState } from "react";
import { Check } from "lucide-react";
import { STATUS, SidePanel, StatusPill, TillButton, Segmented, ChoiceChips, Field, SectionTitle, Notice, tillInputStyle } from "../TillUi";
import { PanelHeader } from "../settings/SettingsUi";
import { Card } from "../staff/StaffCharts";
import { demandByTopic, FEEDBACK_STATES, isOpen, kindOf, REPLY_MAX, stateOf } from "../core/feedback.js";
import { TOPICS, topicOf } from "../core/topics.js";
import { updateFeedback } from "../feedbackData";
import { ROADMAP, roadmapItem } from "../roadmapData";
import { Empty, List, momentText, Page, Row, TopicMark, VoiceNote } from "./HealthUi";

const COLOR = { new: STATUS.danger, doing: STATUS.waiting, done: STATUS.ok, declined: STATUS.waiting };
const people = (n) => (n === 1 ? "1 persona" : `${n} persone`);

/** Barre: quante segnalazioni per argomento, in ordine di quante persone lo chiedono. */
export function DemandChart({ t, feedback }) {
  const rows = demandByTopic(feedback);
  if (rows.length === 0) return <Empty t={t}>Ancora nessuna richiesta. Il personale le manda da «Segnala».</Empty>;
  const max = Math.max(...rows.map((r) => r.total));
  return (
    <div role="list" aria-label="Richieste per argomento" style={{ display: "grid", gap: 14 }}>
      {rows.map((r) => (
        <div role="listitem" key={r.topic.key} style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <TopicMark t={t} topic={r.topic.key} size={40} />
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ display: "flex", justifyContent: "space-between", gap: 10, fontSize: 16 }}>
              <strong style={{ fontWeight: 650 }}>{r.topic.label}</strong>
              <span style={{ whiteSpace: "nowrap" }}><strong>{r.total}</strong> <span style={{ color: t.inkSoft, fontSize: 14 }}>da {people(r.people)}</span></span>
            </div>
            <div aria-hidden="true" style={{ height: 10, marginTop: 6 }}><div style={{ height: "100%", width: `${(r.total / max) * 100}%`, minWidth: 10, borderRadius: "0 4px 4px 0", background: t.primary }} /></div>
            <div style={{ fontSize: 13, color: t.inkSoft, marginTop: 4 }}>{r.open} {r.open === 1 ? "aperta" : "aperte"}{r.recent > 0 ? ` · ${r.recent} negli ultimi 7 giorni` : ""}</div>
          </div>
        </div>
      ))}
    </div>
  );
}

function RequestPage({ t, f, canEdit, onBack }) {
  const [reply, setReply] = useState(f.reply);
  const [status, setStatus] = useState(f.status);
  const [topic, setTopic] = useState(f.topic);
  const [roadmapId, setRoadmapId] = useState(f.roadmapId || "");
  const [notice, setNotice] = useState(null);
  const changed = reply.trim() !== f.reply || status !== f.status || topic !== f.topic || (roadmapId || null) !== f.roadmapId;
  const save = async () => {
    try { await updateFeedback(f.id, { reply: reply.trim(), status, topic, roadmapId: roadmapId || null }); setNotice({ tone: "ok", text: "Salvato. Chi l'ha scritta vede la risposta." }); } catch { setNotice({ tone: "error", text: "Non salvato. Riprova." }); }
  };
  const linked = roadmapItem(f.roadmapId);
  return (
    <SidePanel t={t} sheet label="Richiesta" header={<PanelHeader t={t} title={kindOf(f.kind).label} subtitle={`${f.createdBy.name || "Senza nome"} · ${momentText(f.createdAt)}`} onBack={onBack} backLabel="Richieste" />}
      footer={canEdit && <><Notice notice={notice} /><TillButton t={t} variant="primary" size={60} icon={Check} disabled={!changed} onClick={save}>Salva</TillButton></>}>
      <Page>
        {f.text && <p style={{ margin: 0, fontSize: 18, lineHeight: 1.5, whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{f.text}</p>}
        {f.audioSeconds > 0 && (canEdit ? <VoiceNote t={t} id={f.id} seconds={f.audioSeconds} /> : <span style={{ fontSize: 16, color: t.inkSoft }}>Messaggio a voce di {f.audioSeconds} secondi: lo sente solo chi sviluppa.</span>)}
        <p style={{ margin: 0, fontSize: 14, color: t.inkSoft }}>{[f.device, f.version].filter(Boolean).join(" · ")}</p>
        {canEdit ? (
          <>
            <Field t={t} label="Risposta"><textarea rows={4} maxLength={REPLY_MAX} value={reply} onChange={(e) => setReply(e.target.value)} style={{ ...tillInputStyle(t), padding: 14, resize: "vertical", lineHeight: 1.4 }} /></Field>
            <Segmented t={t} label="A che punto è" value={status} onChange={setStatus} options={FEEDBACK_STATES.map((s) => ({ value: s.key, label: s.key === "new" ? "Nuova" : s.label }))} />
            <SectionTitle t={t}>Argomento</SectionTitle>
            <ChoiceChips t={t} label="Argomento" value={topic} onChange={setTopic} options={TOPICS.map((x) => ({ value: x.key, label: x.label }))} />
            <Field t={t} label="Cosa da fare che la soddisfa" hint="Così si vede quanti la chiedono">
              <select value={roadmapId} onChange={(e) => setRoadmapId(e.target.value)} style={tillInputStyle(t)}>
                <option value="">Nessuna</option>
                {ROADMAP.map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}
              </select>
            </Field>
          </>
        ) : (
          <>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", fontSize: 16 }}><StatusPill color={COLOR[f.status]}>{f.status === "new" ? "Nuova" : stateOf(f.status).label}</StatusPill>{topicOf(f.topic).label}{linked ? ` · ${linked.title}` : ""}</div>
            {f.reply && <p style={{ margin: 0, fontSize: 16, lineHeight: 1.45, whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}><strong>Risposta: </strong>{f.reply}</p>}
          </>
        )}
      </Page>
    </SidePanel>
  );
}

export default function RequestsView({ t, feedback, canEdit }) {
  const [show, setShow] = useState("open");
  const [openId, setOpenId] = useState(null);
  const list = feedback.filter((f) => isOpen(f) === (show === "open"));
  const current = feedback.find((f) => f.id === openId);
  return (
    <Page>
      <Card t={t} title="Cosa chiedono di più" hint="In cima quello che interessa a più persone"><DemandChart t={t} feedback={feedback} /></Card>
      <Segmented t={t} label="Quali richieste" value={show} onChange={setShow} options={[{ value: "open", label: "Aperte" }, { value: "closed", label: "Chiuse" }]} />
      {list.length === 0 && <Empty t={t}>{show === "open" ? "Nessuna richiesta in attesa." : "Ancora niente qui."}</Empty>}
      <List label="Richieste">
        {list.map((f) => (
          <Row key={f.id} t={t} mark={<TopicMark t={t} topic={f.topic} />} title={f.text || `Messaggio a voce di ${f.audioSeconds} secondi`}
            detail={`${kindOf(f.kind).label} · ${f.createdBy.name || "Senza nome"} · ${momentText(f.createdAt)}`} status={<StatusPill color={COLOR[f.status]}>{f.status === "new" ? "Nuova" : stateOf(f.status).label}</StatusPill>} onClick={() => setOpenId(f.id)} />
        ))}
      </List>
      {current && <RequestPage key={current.id} t={t} f={current} canEdit={canEdit} onBack={() => setOpenId(null)} />}
    </Page>
  );
}
