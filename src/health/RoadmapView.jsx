// Cosa si sta facendo, cosa viene dopo, le idee e il già fatto. Ogni cosa si
// apre su una scheda breve: cos'è, a cosa serve, i passi in fila.
import React, { useState } from "react";
import { Users } from "lucide-react";
import { FONT, SidePanel, Segmented, useCompactLayout } from "../TillUi";
import { PanelHeader } from "../settings/SettingsUi";
import { roadmapByStage, SIZES, STAGES } from "../core/roadmap.js";
import { votesByRoadmap } from "../core/feedback.js";
import { topicOf } from "../core/topics.js";
import { ROADMAP } from "../roadmapData";
import { Empty, Page, TopicMark } from "./HealthUi";

const askedText = (v) => `${v.people === 1 ? "La chiede 1 persona" : `La chiedono in ${v.people}`}`;
const Asked = ({ t, votes }) => votes ? <span style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 14, fontWeight: 700, color: t.primary }}><Users size={16} aria-hidden="true" />{askedText(votes)}</span> : null;

function ItemCard({ t, item, votes, onOpen }) {
  return (
    <button type="button" onClick={onOpen} className="mdp-btn" style={{ display: "grid", gap: 10, width: "100%", padding: 14, borderRadius: 16, textAlign: "left", border: `1.5px solid ${t.line}`, background: t.card, color: t.ink, cursor: "pointer", fontFamily: FONT }}>
      <span style={{ display: "flex", alignItems: "center", gap: 12 }}>
        <TopicMark t={t} topic={item.topic} size={42} />
        <span style={{ minWidth: 0 }}>
          <span style={{ display: "block", fontSize: 17, fontWeight: 700, lineHeight: 1.25 }}>{item.title}</span>
          <span style={{ display: "block", fontSize: 13, color: t.inkSoft, marginTop: 2 }}>{topicOf(item.topic).label} · {SIZES[item.size]}</span>
        </span>
      </span>
      <span style={{ fontSize: 15, lineHeight: 1.4, color: t.inkSoft }}>{item.what}</span>
      <Asked t={t} votes={votes} />
    </button>
  );
}

function ItemPage({ t, item, votes, onBack }) {
  return (
    <SidePanel t={t} sheet label={item.title} header={<PanelHeader t={t} title={item.title} subtitle={`${topicOf(item.topic).label} · ${STAGES.find((s) => s.key === item.stage).label}`} onBack={onBack} backLabel="Da fare" />}>
      <Page>
        <div style={{ display: "flex", gap: 16, alignItems: "center" }}>
          <TopicMark t={t} topic={item.topic} size={64} />
          <p style={{ margin: 0, fontSize: 19, fontWeight: 650, lineHeight: 1.4 }}>{item.what}</p>
        </div>
        <Asked t={t} votes={votes} />
        <section aria-label="A cosa serve" style={{ padding: 16, borderRadius: 16, background: `color-mix(in srgb, ${t.primary} 9%, ${t.card})`, fontSize: 17, lineHeight: 1.45 }}><strong style={{ display: "block", fontSize: 14, marginBottom: 4 }}>A cosa serve</strong>{item.why}</section>
        <ol aria-label="I passi" style={{ listStyle: "none", margin: 0, padding: 0 }}>
          {item.steps.map((step, i) => (
            <li key={step} style={{ position: "relative", display: "flex", gap: 14, paddingBottom: i < item.steps.length - 1 ? 22 : 0 }}>
              {i < item.steps.length - 1 && <span aria-hidden="true" style={{ position: "absolute", left: 19, top: 40, bottom: 0, width: 2, background: t.line }} />}
              <span aria-hidden="true" style={{ width: 40, height: 40, borderRadius: 40, flexShrink: 0, display: "grid", placeItems: "center", background: t.primary, color: t.bg, fontWeight: 800, fontSize: 17 }}>{i + 1}</span>
              <span style={{ fontSize: 17, lineHeight: 1.35, paddingTop: 9 }}>{step}</span>
            </li>
          ))}
        </ol>
        <p style={{ margin: 0, fontSize: 14, color: t.inkSoft }}>{SIZES[item.size]} · aggiornata il {item.updated.split("-").reverse().join("/")}</p>
      </Page>
    </SidePanel>
  );
}

export default function RoadmapView({ t, feedback }) {
  const compact = useCompactLayout();
  const votes = votesByRoadmap(feedback);
  const columns = roadmapByStage(ROADMAP, votes);
  const [stage, setStage] = useState(columns.find((c) => c.items.length > 0)?.stage.key || STAGES[0].key);
  const [openId, setOpenId] = useState(null);
  const current = ROADMAP.find((i) => i.id === openId);
  const cards = (items) => (items.length === 0 ? <Empty t={t}>Niente qui, per ora.</Empty> : items.map((i) => <ItemCard key={i.id} t={t} item={i} votes={votes[i.id]} onOpen={() => setOpenId(i.id)} />));
  return (
    <Page wide>
      {compact ? (
        <>
          <Segmented t={t} label="Fase" value={stage} onChange={setStage} options={columns.map((c) => ({ value: c.stage.key, label: `${c.stage.label} ${c.items.length}` }))} />
          <div style={{ display: "grid", gap: 10 }}>{cards(columns.find((c) => c.stage.key === stage).items)}</div>
        </>
      ) : (
        <div style={{ display: "grid", gridTemplateColumns: `repeat(${columns.length}, minmax(0, 1fr))`, gap: 14, alignItems: "start" }}>
          {columns.map((c) => (
            <section key={c.stage.key} aria-label={c.stage.label} style={{ display: "grid", gap: 10 }}>
              <h3 style={{ margin: 0, fontSize: 18, fontFamily: FONT }}>{c.stage.label} <span style={{ color: t.inkSoft, fontWeight: 500 }}>{c.items.length}</span></h3>
              {cards(c.items)}
            </section>
          ))}
        </div>
      )}
      {current && <ItemPage t={t} item={current} votes={votes[current.id]} onBack={() => setOpenId(null)} />}
    </Page>
  );
}
