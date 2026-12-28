// Il prospetto per la cucina (core/prospetto.js): quante persone per tavolo,
// fila per fila, e quanto preparare. Si sceglie chi includere — un menù fisso
// può riguardare solo alcuni tavoli — e si stampa alla cassa.
import React, { useState } from "react";
import { Printer } from "lucide-react";
import { BackButton } from "./shared";
import { serviceLabel } from "./core/service";
import { partyName } from "./core/seating";
import { coversLabel } from "./core/reservations";
import { buildProspettoPayload, prospettoPeople, prospettoRows, prospettoTotals } from "./core/prospetto";
import { enqueueProspettoPrint } from "./printJobs";
import { usePrintJob } from "./usePrintJob";
import { FONT, STATUS, TOUCH, PrintStatusLine, SectionTitle, SidePanel, TillButton } from "./TillUi";

export default function ProspettoPanel({ t, menu, session, floor, dayLabel, sheet, onClose }) {
  const [excluded, setExcluded] = useState([]); // chiavi dei gruppi tolti
  const { print, busy, failed, status } = usePrintJob(enqueueProspettoPrint);
  const { plan, parties, service } = floor;
  const included = parties.filter((p) => !excluded.includes(p.key));
  const toggle = (key) => setExcluded((list) => (list.includes(key) ? list.filter((k) => k !== key) : [...list, key]));
  const totals = prospettoTotals(menu, included);
  const people = prospettoPeople(included);
  // Ogni gruppo una volta sola, nella fila del suo primo tavolo.
  const seen = new Set();
  const groups = prospettoRows(plan, parties)
    .map((g) => ({ name: g.name, parties: g.rows.map((r) => r.party).filter((p) => !seen.has(p.key) && seen.add(p.key)) })).filter((g) => g.parties.length > 0);

  return (
    <SidePanel t={t} sheet={sheet} label="Prospetto"
      header={(
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <BackButton t={t} onClick={onClose} label="Piantina" />
          <div>
            <div style={{ fontSize: 21, fontWeight: 700 }}>Prospetto</div>
            <div style={{ fontSize: 14, color: t.inkSoft }}>{serviceLabel(service)} · {dayLabel}</div>
          </div>
        </div>
      )}
      footer={(
        <>
          <PrintStatusLine status={status} />
          <TillButton t={t} variant="primary" size={60} icon={Printer} disabled={busy || included.length === 0}
            onClick={() => print(buildProspettoPayload({ plan, parties: included, menu, serviceLabel: serviceLabel(service), dayLabel, printedBy: session.name }))}>
            {failed ? "Riprova stampa" : "Stampa alla cassa"}
          </TillButton>
        </>
      )}>
      {parties.length === 0 ? (
        <div style={{ padding: "28px 0", fontSize: 17, color: t.inkSoft }}>Nessun cliente per questo turno.</div>
      ) : (
        <div style={{ display: "grid", gap: 16, paddingTop: 6 }}>
          <div role="group" aria-label="Totali" style={{ padding: "12px 14px", borderRadius: 14, border: `1.5px solid ${t.line}`, background: t.bg, display: "grid", gap: 6 }}>
            <div style={{ fontSize: 22, fontWeight: 800 }}>{people} persone</div>
            {totals.map((x) => <div key={x.name} style={{ display: "flex", justifyContent: "space-between", gap: 10, fontSize: 17 }}><span>{x.name}</span><b>{x.total}</b></div>)}
            {totals.length === 0 && <div style={{ fontSize: 14, color: t.inkSoft, lineHeight: 1.4 }}>Le quantità da preparare si scelgono in Menù › Impostazioni › Preparazioni.</div>}
          </div>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
            <span style={{ fontSize: 15, color: t.inkSoft }}>Tocca chi non deve esserci.</span>
            <TillButton t={t} variant="ghost" size={TOUCH} style={{ fontSize: 15, padding: "0 6px" }} onClick={() => setExcluded(excluded.length > 0 ? [] : parties.map((p) => p.key))}>{excluded.length > 0 ? "Includi tutti" : "Togli tutti"}</TillButton>
          </div>
          {groups.map((g) => (
            <section key={g.name} aria-label={g.name} style={{ display: "grid", gap: 8 }}>
              <SectionTitle t={t}>{g.name}</SectionTitle>
              {g.parties.map((p) => {
                const on = !excluded.includes(p.key);
                return (
                  <button key={p.key} type="button" role="checkbox" aria-checked={on} onClick={() => toggle(p.key)} className="mdp-btn" style={{
                    display: "flex", alignItems: "center", gap: 12, minHeight: 60, padding: "8px 12px", borderRadius: 12, border: `1.5px solid ${on ? t.primary : t.line}`,
                    background: t.card, color: t.ink, textAlign: "left", cursor: "pointer", fontFamily: FONT, opacity: on ? 1 : 0.55,
                  }}>
                    <span style={{ minWidth: 34, fontSize: 24, fontWeight: 800, textAlign: "center" }}>{p.people}</span>
                    <span style={{ flex: 1, minWidth: 0 }}>
                      <span style={{ display: "block", fontSize: 17, fontWeight: 700 }}>{p.tables.length > 0 ? `T${p.tables.join("+")} ` : ""}{partyName(p)}</span>
                      <span style={{ display: "block", fontSize: 14, color: t.inkSoft }}>{coversLabel(p.covers)}{p.time ? ` · ${p.time}` : ""}</span>
                      {p.notes && <span style={{ display: "block", fontSize: 14, fontWeight: 600, color: STATUS.waiting }}>{p.notes}</span>}
                    </span>
                    <span style={{ fontSize: 14, fontWeight: 700, color: on ? STATUS.ok : t.inkSoft }}>{on ? "Incluso" : "Escluso"}</span>
                  </button>
                );
              })}
            </section>
          ))}
        </div>
      )}
    </SidePanel>
  );
}
