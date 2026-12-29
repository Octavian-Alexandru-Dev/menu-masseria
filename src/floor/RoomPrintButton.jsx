// «Stampa la sala»: la piantina del turno che si guarda, disegnata sullo
// scontrino della cassa (core/roomPrint.js).
import React from "react";
import { Printer } from "lucide-react";
import { buildRoomPayload } from "../core/roomPrint";
import { serviceLabel } from "../core/service";
import { enqueueRoomPrint } from "../printJobs";
import { usePrintJob } from "../usePrintJob";
import { PrintStatusLine, TillButton } from "../TillUi";

export default function RoomPrintButton({ t, floor, dayLabel, printedBy }) {
  const { print, busy, failed, status } = usePrintJob(enqueueRoomPrint);
  const { plan, info, parties, service, kinds } = floor;
  return (
    <div style={{ display: "grid", gap: 6 }}>
      <TillButton t={t} size={56} icon={Printer} disabled={busy} style={{ fontSize: 16 }}
        onClick={() => print(buildRoomPayload({ plan, info, parties, kinds, serviceLabel: serviceLabel(service), dayLabel, printedBy }))}>
        {failed ? "Riprova a stampare la sala" : "Stampa la sala"}
      </TillButton>
      <PrintStatusLine status={status} />
    </div>
  );
}
