// Una stampa chiesta dalle impostazioni, con l'esito sotto al pulsante.
import React from "react";
import { Printer } from "lucide-react";
import { usePrintJob } from "../usePrintJob";
import { PrintStatusLine, TillButton } from "../TillUi";

export default function PrintNow({ t, enqueue, item, label, statusLabel, disabled }) {
  const { print, busy, failed, status } = usePrintJob(enqueue);
  return (
    <div style={{ display: "grid", gap: 8 }}>
      <TillButton t={t} icon={Printer} disabled={busy || disabled} onClick={() => print(item)}>{failed ? "Riprova stampa" : label}</TillButton>
      <PrintStatusLine status={status} label={statusLabel} />
    </div>
  );
}
