// Formazione: a che punto è ogni persona con i video della guida, e quali le
// mancano (core/tutorials.js > trainingOverview). Solo il completato: niente
// orari né tempi di visione, come dice l'informativa privacy (docs/legale.md).
import React, { useEffect, useState } from "react";
import { Check, ChevronRight, Clock3, RotateCcw } from "lucide-react";
import { TOUCH, FONT, STATUS, SidePanel, StatusPill, Notice } from "../TillUi";
import { PanelHeader } from "./SettingsUi";
import { trainingOverview } from "../core/tutorials";
import { pendingDocuments } from "../core/legal";
import { DOCUMENTS, subscribeAcceptances } from "../legalData";
import { subscribeAllProgress } from "../tutorialsData";
import { isAdminRole, staffRoleLabel, subscribeStaff } from "../staffData";

const VIDEO_STATUS = {
  seen: { label: "Visto", icon: Check, color: STATUS.ok },
  outdated: { label: "È cambiato, da rivedere", icon: RotateCcw, color: STATUS.waiting },
  todo: { label: "Da vedere", icon: Clock3, color: STATUS.waiting },
};

function useTraining() {
  const [staff, setStaff] = useState(null);
  const [progress, setProgress] = useState(null);
  const [acceptances, setAcceptances] = useState(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const onError = (err) => { console.error("[formazione] Lettura fallita:", err); setFailed(true); };
    const stops = [subscribeStaff(setStaff, onError), subscribeAllProgress(setProgress, onError), subscribeAcceptances(setAcceptances, onError)];
    return () => stops.forEach((stop) => stop());
  }, []);
  const ready = staff && progress && acceptances;
  return {
    failed,
    people: ready ? trainingOverview({
      staff, progress,
      isInformed: (m) => pendingDocuments(DOCUMENTS, acceptances.filter((a) => a.uid === m.uid)).length === 0,
      isAdmin: (m) => isAdminRole(m.role),
    }) : null,
  };
}

const rowStyle = (t) => ({
  display: "flex", alignItems: "center", gap: 12, width: "100%", minHeight: 64, padding: "10px 14px", boxSizing: "border-box", textAlign: "left",
  borderRadius: 14, border: `1.5px solid ${t.line}`, background: t.card, color: t.ink, fontFamily: FONT,
});

function PersonRow({ t, person, onOpen }) {
  const { member, informed, videos, done } = person;
  const complete = informed && done === videos.length;
  const content = (
    <>
      <span style={{ flex: 1, minWidth: 0 }}>
        <span style={{ display: "block", fontSize: 17, fontWeight: 600, overflowWrap: "anywhere" }}>{member.name || "Senza nome"}</span>
        <span style={{ display: "block", fontSize: 14, color: t.inkSoft }}>{staffRoleLabel(member.role)}</span>
      </span>
      {informed
        ? <StatusPill color={complete ? STATUS.ok : STATUS.waiting}>{complete ? "Tutti visti" : `${done} di ${videos.length} visti`}</StatusPill>
        : <span style={{ fontSize: 14, fontWeight: 600, color: t.inkSoft }}>Informativa da confermare</span>}
    </>
  );
  return informed
    ? <button type="button" className="mdp-btn" onClick={onOpen} style={{ ...rowStyle(t), cursor: "pointer" }}>{content}<ChevronRight size={20} color={t.inkSoft} aria-hidden="true" /></button>
    : <div style={rowStyle(t)}>{content}</div>;
}

function PersonPage({ t, sheet, person, onBack }) {
  const { member, videos, done } = person;
  return (
    <SidePanel t={t} sheet={sheet} label={`Formazione di ${member.name || "Senza nome"}`}
      header={<PanelHeader t={t} title={member.name || "Senza nome"} subtitle={`${done} di ${videos.length} visti`} onBack={onBack} backLabel="Formazione" />}>
      <div role="list" style={{ display: "grid", gap: 8, paddingTop: 6 }}>
        {videos.map(({ video, status }) => {
          const { label, icon: Icon, color } = VIDEO_STATUS[status];
          return (
            <div role="listitem" key={video.id} style={{ ...rowStyle(t), minHeight: TOUCH }}>
              <span style={{ flex: 1, minWidth: 0, fontSize: 16, fontWeight: 600 }}>{video.title}</span>
              <span style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 14, fontWeight: 700, color }}><Icon size={18} aria-hidden="true" />{label}</span>
            </div>
          );
        })}
      </div>
    </SidePanel>
  );
}

export default function TrainingPanel({ t, sheet, onBack }) {
  const { people, failed } = useTraining();
  const [openUid, setOpenUid] = useState(null);
  const open = people?.find((p) => p.member.uid === openUid && p.informed);
  if (open) return <PersonPage t={t} sheet={sheet} person={open} onBack={() => setOpenUid(null)} />;
  return (
    <SidePanel t={t} sheet={sheet} label="Formazione"
      header={<PanelHeader t={t} title="Formazione" subtitle="Chi ha visto i video della guida" onBack={onBack} />}>
      <div style={{ display: "grid", gap: 12, paddingTop: 6 }}>
        <div style={{ fontSize: 15, color: t.inkSoft, lineHeight: 1.45 }}>
          Un video vale come visto quando si arriva quasi alla fine, con il proprio account. Alla cassa l'account è condiviso: quello che si guarda lì non risulta a nome di nessuno.
        </div>
        {failed && <Notice notice={{ tone: "error", text: "Impossibile leggere i dati della formazione. Verifica la connessione e riprova." }} />}
        {!people && !failed && <div style={{ color: t.inkSoft, fontSize: 16 }}>Caricamento…</div>}
        {people && (
          <div role="list" aria-label="A che punto sono" style={{ display: "grid", gap: 8 }}>
            {people.map((p) => <div role="listitem" key={p.member.uid}><PersonRow t={t} person={p} onOpen={() => setOpenUid(p.member.uid)} /></div>)}
          </div>
        )}
      </div>
    </SidePanel>
  );
}
