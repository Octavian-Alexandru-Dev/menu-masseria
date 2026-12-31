// «Come va l'app»: situazione, errori, richieste, cosa arriverà, ore di lavoro.
// La vede chi ha il permesso app.view (di solito proprietario, amministratori e
// sviluppatore); cambia qualcosa solo chi ha il ruolo sviluppatore.
// Telefono e cassa. docs/segnalazioni.md.
import React, { useState } from "react";
import { SidePanel, Segmented, Notice } from "./TillUi";
import { PanelHeader } from "./settings/SettingsUi";
import { DEVELOPER_ROLE } from "./staffData";
import { useAppHealth } from "./useAppHealth";
import site from "../site.config.js";
import OverviewView from "./health/OverviewView";
import ErrorsView from "./health/ErrorsView";
import RequestsView from "./health/RequestsView";
import RoadmapView from "./health/RoadmapView";
import HoursView from "./health/HoursView";
import UsageView from "./health/UsageView";
import { Empty } from "./health/HealthUi";

const TABS = [
  { value: "overview", label: "Situazione" },
  { value: "errors", label: "Errori" },
  { value: "usage", label: "Uso" },
  { value: "requests", label: "Richieste" },
  { value: "roadmap", label: "Da fare" },
  { value: "hours", label: "Ore e costi" },
];

export default function AppHealth({ t, session, backLabel, onBack }) {
  const isDeveloper = session.role === DEVELOPER_ROLE;
  const health = useAppHealth({ isDeveloper });
  const [tab, setTab] = useState("overview");
  const ready = health.errors && health.feedback && health.work;
  return (
    <SidePanel t={t} sheet label="Come va l'app" header={(
      <div style={{ display: "grid", gap: 10 }}>
        <PanelHeader t={t} title="Come va l'app" onBack={onBack} backLabel={backLabel} />
        <Segmented t={t} label="Pagina" value={tab} onChange={setTab} options={TABS} />
      </div>
    )}>
      {health.broken && <Notice notice={{ tone: "error", text: "Una parte dei dati non si legge. Controlla la connessione e riapri la pagina." }} />}
      {!ready && !health.broken && <Empty t={t}>Caricamento…</Empty>}
      {ready && tab === "overview" && <OverviewView t={t} health={health} isDeveloper={isDeveloper} onOpenWork={() => setTab("hours")} />}
      {ready && tab === "errors" && <ErrorsView t={t} errors={health.errors} canEdit={isDeveloper} />}
      {tab === "usage" && <UsageView t={t} session={session} />}
      {ready && tab === "requests" && <RequestsView t={t} feedback={health.feedback} canEdit={isDeveloper} />}
      {ready && tab === "roadmap" && <RoadmapView t={t} feedback={health.feedback} />}
      {ready && tab === "hours" && <HoursView t={t} work={health.work} billing={health.billing} canEdit={isDeveloper} appName={`app ${site.name}`} />}
    </SidePanel>
  );
}
