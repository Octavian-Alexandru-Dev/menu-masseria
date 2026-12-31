// La situazione in un colpo d'occhio: va tutto bene o no, e dove guardare.
import React, { useState } from "react";
import { CircleCheck, CircleAlert, Copy, Clock } from "lucide-react";
import { STATUS, TillButton, Notice } from "../TillUi";
import { Card, dayName, Tile, Tiles } from "../staff/StaffCharts";
import { errorsPerDay, isOpenError, needsAttention } from "../core/errorReports.js";
import { isOpen } from "../core/feedback.js";
import { workTotals } from "../core/workLog.js";
import { devBrief } from "../core/devBrief.js";
import { APP_VERSION } from "../appInfo";
import { DemandChart } from "./RequestsView";
import { Empty, Page } from "./HealthUi";
import { WorkTiles } from "./WorkSummary";

function DaysChart({ t, errors }) {
  const days = errorsPerDay(errors);
  const max = Math.max(...days.map((d) => d.count));
  if (max === 0) return <p style={{ margin: 0, fontSize: 16, color: t.inkSoft }}>Nessun errore negli ultimi 14 giorni.</p>;
  return (
    <div role="img" aria-label={`Errori negli ultimi 14 giorni: ${days.filter((d) => d.count > 0).map((d) => `${dayName(d.day)} ${d.count}`).join(", ")}`}
      style={{ display: "grid", gridTemplateColumns: `repeat(${days.length}, minmax(0, 1fr))`, gap: 3, alignItems: "end" }}>
      {days.map((d, i) => (
        <div key={d.day} title={`${dayName(d.day)}: ${d.count}`} style={{ display: "grid", gap: 4, textAlign: "center", fontSize: 13 }}>
          <strong style={{ visibility: d.count ? "visible" : "hidden" }}>{d.count}</strong>
          <div style={{ height: 84, display: "flex", alignItems: "flex-end", borderBottom: `1px solid ${t.line}` }}><div style={{ width: "100%", height: d.count ? `max(4px, ${(d.count / max) * 100}%)` : 0, borderRadius: "4px 4px 0 0", background: t.primary }} /></div>
          <span style={{ color: t.inkSoft, visibility: (days.length - 1 - i) % 3 === 0 ? "visible" : "hidden" }}>{Number(d.day.slice(8))}</span>
        </div>
      ))}
    </div>
  );
}

export default function OverviewView({ t, health, isDeveloper, onOpenWork }) {
  const { errors, feedback, work } = health;
  const [notice, setNotice] = useState(null);
  const urgent = errors.filter((e) => needsAttention(e)).length;
  const open = errors.filter((e) => isOpenError(e)).length;
  const waiting = feedback.filter(isOpen).length;
  const fine = open === 0;
  const Icon = fine ? CircleCheck : CircleAlert;
  const color = fine ? STATUS.ok : urgent > 0 ? STATUS.danger : STATUS.waiting;
  const title = fine ? "Va tutto bene" : open === 1 ? "C'è un errore da sistemare" : `Ci sono ${open} errori da sistemare`;
  const copy = async () => {
    try { await navigator.clipboard.writeText(devBrief({ errors, feedback, version: APP_VERSION })); setNotice({ tone: "ok", text: "Copiato: incollalo a Claude." }); } catch { setNotice({ tone: "error", text: "Copia non riuscita." }); }
  };
  return (
    <Page>
      <div role="status" style={{ display: "flex", alignItems: "center", gap: 16, padding: 20, borderRadius: 20, background: `color-mix(in srgb, ${color} 12%, ${t.card})` }}>
        <Icon size={44} color={color} aria-hidden="true" style={{ flexShrink: 0 }} />
        <div>
          <div style={{ fontSize: 22, fontWeight: 800, lineHeight: 1.2 }}>{title}</div>
          <div style={{ fontSize: 15, color: t.inkSoft, marginTop: 4 }}>{waiting === 0 ? "Nessuna richiesta in attesa" : waiting === 1 ? "1 richiesta in attesa" : `${waiting} richieste in attesa`}</div>
        </div>
      </div>
      <Card t={t} title="Il lavoro sull'app" hint="Quanto tempo e quanta intelligenza artificiale">
        <div style={{ display: "grid", gap: 12 }}>
          {work.length > 0 ? <WorkTiles t={t} totals={workTotals(work)} /> : <Empty t={t}>Ancora nessuna giornata.</Empty>}
          <TillButton t={t} icon={Clock} onClick={onOpenWork}>Apri ore e costi</TillButton>
        </div>
      </Card>
      <Card t={t} title="Errori al giorno" hint="Ultimi 14 giorni"><DaysChart t={t} errors={errors} /></Card>
      <Card t={t} title="Cosa chiedono di più"><DemandChart t={t} feedback={feedback} /></Card>
      <Tiles>
        <Tile t={t} label="Versione" value={<span style={{ fontSize: 17, whiteSpace: "normal", overflowWrap: "anywhere" }}>{APP_VERSION}</span>} />
      </Tiles>
      {isDeveloper && <TillButton t={t} icon={Copy} onClick={copy}>Copia tutto per Claude</TillButton>}
      <Notice notice={notice} />
    </Page>
  );
}
