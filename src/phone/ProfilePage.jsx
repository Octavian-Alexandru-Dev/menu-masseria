// Profilo: chi è entrato e quello che serve ogni tanto. «Esci» sta qui, lontano
// dai tocchi per sbaglio.
import React from "react";
import { Activity, CircleUser, FileText, KeyRound, LogOut, MessageCircle, Newspaper, Sparkles, ZoomIn } from "lucide-react";
import { currentShiftLabel } from "../shared";
import { staffLogout, logoutHiddenAtTill } from "../staffSession";
import { staffRoleLabel } from "../staffData";
import { DOCUMENTS } from "../legalData";
import { AndroidAppRow } from "../AndroidAppPage";
import { TillButton, SidePanel } from "../TillUi";
import { HubRow, PanelHeader } from "../settings/SettingsUi";
import { ECOSYSTEM_VERSION, hasUnreadRelease, readSeenVersion } from "../common/changelog.js";

function Me({ t, session }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 14, padding: "4px 2px 10px" }}>
      <span aria-hidden="true" style={{ width: 52, height: 52, borderRadius: 26, display: "grid", placeItems: "center", background: `${t.accent}22`, color: t.accent, flexShrink: 0 }}><CircleUser size={28} /></span>
      <div style={{ minWidth: 0 }}>
        <div style={{ fontSize: 20, fontWeight: 700, overflowWrap: "anywhere" }}>{session.name}</div>
        <div style={{ fontSize: 15, color: t.inkSoft }}>{staffRoleLabel(session.role)} · turno di {currentShiftLabel()}</div>
      </div>
    </div>
  );
}

/** onOpen(pagina): "health" | "android" | "reports" | "account" | "feedback" | "changelog" | "zoom" | "legal" */
export default function ProfilePage({ t, session, backLabel, seesHealth, newSignals, androidOffer, onOpen, onClose }) {
  const unreadRelease = hasUnreadRelease(readSeenVersion());
  return (
    <SidePanel t={t} sheet label="Profilo" header={<PanelHeader t={t} title="Profilo" onBack={onClose} backLabel={backLabel} />}>
      <div style={{ display: "grid", gap: 10, paddingTop: 6 }}>
        <Me t={t} session={session} />
        {seesHealth && <HubRow t={t} icon={Activity} label="Come va l'app" description="Errori, richieste, cosa arriverà, ore di lavoro" badge={newSignals > 0 ? `${newSignals} novità` : null} onClick={() => onOpen("health")} />}
        {androidOffer && <AndroidAppRow t={t} offer={androidOffer} onClick={() => onOpen("android")} />}
        <HubRow t={t} icon={Sparkles} label="Novità e versioni" description={`Versione ${ECOSYSTEM_VERSION} · cosa è cambiato nell'app`} badge={unreadRelease ? "Nuova" : null} onClick={() => onOpen("changelog")} />
        <HubRow t={t} icon={Newspaper} label="Riassunti" description="Com'è oggi e com'è andata la settimana, da leggere o mandare" onClick={() => onOpen("reports")} />
        <HubRow t={t} icon={KeyRound} label="Il mio account" description="La tua password, la tua email" onClick={() => onOpen("account")} />
        <HubRow t={t} icon={MessageCircle} label="Segnala" description="Qualcosa non va, una domanda, un'idea: anche a voce" onClick={() => onOpen("feedback")} />
        <HubRow t={t} icon={ZoomIn} label="Zoom" description="Testi e pulsanti più grandi o più piccoli" onClick={() => onOpen("zoom")} />
        {DOCUMENTS.length > 0 && <HubRow t={t} icon={FileText} label="Condizioni e privacy" description="Come si usa l'app e come sono trattati i tuoi dati" onClick={() => onOpen("legal")} />}
        {!logoutHiddenAtTill() && <TillButton t={t} size={60} icon={LogOut} onClick={staffLogout} style={{ marginTop: 14 }}>Esci</TillButton>}
      </div>
    </SidePanel>
  );
}
