// Gli errori dell'app, uno per riga: quante volte, dove, a che punto sono.
import React, { useState } from "react";
import { Check, CircleAlert, Hammer, RotateCcw, TriangleAlert } from "lucide-react";
import { STATUS, SidePanel, StatusPill, TillButton, Segmented, Notice } from "../TillUi";
import { PanelHeader } from "../settings/SettingsUi";
import { byImportance, errorState, ERROR_KINDS, ERROR_STATES, isOpenError } from "../core/errorReports.js";
import { setErrorStatus } from "../errorReportsData";
import { Empty, List, momentText, Page, Row } from "./HealthUi";

const COLOR = { new: STATUS.danger, back: STATUS.danger, doing: STATUS.waiting, fixed: STATUS.ok, quiet: STATUS.ok };
const times = (n) => (n === 1 ? "1 volta" : `${n} volte`);
const State = ({ e }) => <StatusPill color={COLOR[errorState(e)]}>{ERROR_STATES[errorState(e)].label}</StatusPill>;

function ErrorPage({ t, e, canEdit, onBack }) {
  const [notice, setNotice] = useState(null);
  const state = errorState(e);
  const set = async (status) => {
    setNotice(null);
    try { await setErrorStatus(e.id, status); } catch { setNotice({ tone: "error", text: "Non salvato. Riprova." }); }
  };
  const facts = [["Quante volte", times(e.count)], ["La prima", momentText(e.firstSeenAt)], ["L'ultima", momentText(e.lastSeenAt)], ["Schermata", e.screen], ["Dispositivo", e.device], ["Ruolo", e.role], ["Versione", e.version], ["File", e.place]].filter(([, v]) => v);
  return (
    <SidePanel t={t} sheet label="Errore" header={<PanelHeader t={t} title={ERROR_KINDS[e.kind] || "Errore"} onBack={onBack} backLabel="Errori" />}
      footer={canEdit && (
        <>
          <Notice notice={notice} />
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
            {state === "fixed"
              ? <TillButton t={t} icon={RotateCcw} onClick={() => set("new")}>Riapri</TillButton>
              : <TillButton t={t} icon={Hammer} disabled={state === "doing"} onClick={() => set("doing")}>Ci lavoro</TillButton>}
            <TillButton t={t} variant="primary" icon={Check} disabled={state === "fixed"} onClick={() => set("fixed")}>Risolto</TillButton>
          </div>
        </>
      )}>
      <Page>
        <div><State e={e} /></div>
        <p style={{ margin: 0, fontSize: 18, fontWeight: 650, lineHeight: 1.4, overflowWrap: "anywhere" }}>{e.message}</p>
        <dl style={{ margin: 0, display: "grid", gridTemplateColumns: "auto 1fr", gap: "8px 16px", fontSize: 16 }}>
          {facts.map(([label, value]) => <React.Fragment key={label}><dt style={{ color: t.inkSoft }}>{label}</dt><dd style={{ margin: 0, overflowWrap: "anywhere" }}>{value}</dd></React.Fragment>)}
        </dl>
        {e.stack && <pre aria-label="Dettagli tecnici" style={{ margin: 0, padding: 14, borderRadius: 12, border: `1.5px solid ${t.line}`, background: t.card, fontSize: 13, lineHeight: 1.5, whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{e.stack}</pre>}
      </Page>
    </SidePanel>
  );
}

export default function ErrorsView({ t, errors, canEdit }) {
  const [openId, setOpenId] = useState(null);
  const [show, setShow] = useState("open");
  const list = byImportance(errors).filter((e) => isOpenError(e) === (show === "open"));
  const current = errors.find((e) => e.id === openId);
  return (
    <Page>
      <Segmented t={t} label="Quali errori" value={show} onChange={setShow} options={[{ value: "open", label: "Aperti" }, { value: "closed", label: "Risolti" }]} />
      {list.length === 0 && <Empty t={t}>{show === "open" ? "Nessun errore aperto. Quando l'app si inceppa, qui compare da solo." : "Ancora niente qui."}</Empty>}
      <List label="Errori">
        {list.map((e) => (
          <Row key={e.id} t={t} mark={e.kind === "crash" ? <TriangleAlert size={26} color={COLOR[errorState(e)]} aria-hidden="true" /> : <CircleAlert size={26} color={COLOR[errorState(e)]} aria-hidden="true" />}
            title={e.message} detail={`${ERROR_KINDS[e.kind]} · ${times(e.count)} · ${momentText(e.lastSeenAt)}`} status={<State e={e} />} onClick={() => setOpenId(e.id)} />
        ))}
      </List>
      {current && <ErrorPage t={t} e={current} canEdit={canEdit} onBack={() => setOpenId(null)} />}
    </Page>
  );
}
