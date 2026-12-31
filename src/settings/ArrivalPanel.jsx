// Entrata automatica: accesa o spenta per tutto il locale, e se la cassa ha già
// riconosciuto la rete (core/arrival.js, docs/personale.md).
import React, { useState } from "react";
import { STATUS, Notice, SidePanel, StatusPill, SwitchRow } from "../TillUi";
import { PanelHeader } from "./SettingsUi";
import { saveWorkplace } from "../workplaceData";
import { useWorkplaceEnabled, useWorkplaceNetwork } from "../useArrival";
import { timeText, toDate } from "../core/shifts.js";

export default function ArrivalPanel({ t, onBack, sheet }) {
  const enabled = useWorkplaceEnabled();
  const network = useWorkplaceNetwork();
  const [notice, setNotice] = useState(null);
  const change = async (on) => {
    setNotice(null);
    try { await saveWorkplace({ enabled: on }); } catch (err) {
      console.error("[entrata automatica] Non salvata:", err);
      setNotice({ tone: "error", text: err?.code === "permission-denied" ? "Solo un amministratore può cambiarla." : "Non salvato: controlla la connessione e riprova." });
    }
  };
  const at = toDate(network?.at);
  const text = { fontSize: 16, lineHeight: 1.45 };
  return (
    <SidePanel t={t} sheet={sheet} label="Entrata automatica" header={<PanelHeader t={t} title="Entrata automatica" subtitle="Dalla rete Wi-Fi del locale" onBack={onBack} />}>
      <div style={{ display: "grid", gap: 16, paddingTop: 6 }}>
        <Notice notice={notice} />
        <SwitchRow t={t} label="Segna l'entrata da sola" checked={enabled} onChange={change} description="Chi arriva e apre l'app con il Wi-Fi del locale risulta entrato, senza toccare niente. A chi non usa il Wi-Fi, l'app propone l'ora e la persona conferma. Ognuno sceglie sul suo telefono se usarla." />
        {enabled && (at
          ? <div style={text}><StatusPill color={STATUS.ok}>Rete riconosciuta</StatusPill><div style={{ marginTop: 6 }}>Dalla cassa, il {at.toLocaleDateString("it-IT", { day: "numeric", month: "long" })} alle {timeText(at)}.</div></div>
          : <div style={text}><StatusPill color={STATUS.waiting}>Rete da riconoscere</StatusPill><div style={{ marginTop: 6 }}>Accendi la cassa, collegata alla stessa rete dei telefoni: la riconosce da sola.</div></div>)}
        <div style={{ ...text, color: t.inkSoft }}>
          Chi non la usa continua a entrare con un tocco, dal telefono o dalla cassa. Le ore si possono sempre correggere.
          Prima di accenderla, fai confermare al consulente del lavoro il testo in «Condizioni e privacy».
        </div>
      </div>
    </SidePanel>
  );
}
