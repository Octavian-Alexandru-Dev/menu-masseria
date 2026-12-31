// Quanto lavoro c'è dietro l'app: ore, agenti, token e il loro valore. I conti
// stanno in core/workLog.js, i prezzi in core/modelPrices.js.
import React from "react";
import { Card, Tile, Tiles, dayName } from "../staff/StaffCharts";
import { hoursText } from "../core/shifts.js";
import { allTokens, tokensText } from "../core/workLog.js";
import { modelName } from "../core/modelPrices.js";
import { dollarText, estimate, euroText } from "../core/workBilling.js";

const costText = (totals) => (totals.models.length ? dollarText(totals.cost) : "—");
const costNote = (totals) => (totals.unpriced ? "Prezzo di listino, una parte manca" : "Ai prezzi di listino di Claude");

export function WorkTiles({ t, totals }) {
  return (
    <Tiles>
      <Tile t={t} label="Ore di lavoro" value={hoursText(totals.minutes)} note={totals.waiting > 0 ? `${totals.waiting === 1 ? "1 giornata" : `${totals.waiting} giornate`} da confermare` : "Di una persona, confermate"} />
      <Tile t={t} label="Ore degli agenti" value={hoursText(totals.crewMinutes)} note={totals.mostAgents > 1 ? `Sommate una per una, fino a ${totals.mostAgents} in un giorno` : "Il lavoro di Claude"} />
      <Tile t={t} label="Token" value={tokensText(totals.tokens)} note={`${tokensText(totals.written)} scritti, il resto letti`} />
      <Tile t={t} label="Valore dei token" value={costText(totals)} note={costNote(totals)} />
    </Tiles>
  );
}

export function ModelRows({ t, models }) {
  if (models.length === 0) return null;
  return (
    <ul aria-label="Per modello" style={{ listStyle: "none", margin: 0, padding: 0, display: "grid" }}>
      {models.map((m) => (
        <li key={m.model} style={{ display: "flex", justifyContent: "space-between", gap: 12, padding: "10px 0", borderTop: `1px solid ${t.line}`, fontSize: 16 }}>
          <span><strong>{modelName(m.model)}</strong><span style={{ display: "block", fontSize: 14, color: t.inkSoft }}>{tokensText(allTokens({ tokens: { input: m.input, output: m.output, cache: m.read + m.write5 + m.write1h } }))} di token</span></span>
          <strong style={{ whiteSpace: "nowrap" }}>{m.cost === null ? "Prezzo non noto" : dollarText(m.cost)}</strong>
        </li>
      ))}
    </ul>
  );
}

/** Il preventivo in euro. `provisional`: comprende giornate ancora da confermare. */
export function EstimateRows({ t, minutes, cost, billing, provisional }) {
  const due = estimate({ minutes, cost }, billing);
  if (!due) return null;
  const line = (label, value, strong) => (
    <div style={{ display: "flex", justifyContent: "space-between", gap: 12, fontSize: strong ? 20 : 16, fontWeight: strong ? 800 : 400, padding: "8px 0", borderTop: `1px solid ${t.line}` }}><span>{label}</span><span style={{ whiteSpace: "nowrap" }}>{value}</span></div>
  );
  return (
    <div role="group" aria-label="Preventivo">
      {line(`${hoursText(minutes)} a ${euroText(billing.hourlyRate)} l'ora`, euroText(due.work))}
      {billing.includeAi && line("Intelligenza artificiale", euroText(due.ai))}
      {line(provisional ? "Totale provvisorio" : "Totale", euroText(due.total), true)}
      <span style={{ fontSize: 14, color: t.inkSoft }}>IVA esclusa</span>
    </div>
  );
}

export default function WorkSummary({ t, totals, billing, children }) {
  return (
    <Card t={t} title="Tutto il lavoro" hint={`Dal ${dayName(totals.from, { day: "numeric", month: "long", year: "numeric" })}, in ${totals.days === 1 ? "1 giornata" : `${totals.days} giornate`}`}>
      <div style={{ display: "grid", gap: 14 }}>
        <WorkTiles t={t} totals={totals} />
        <ModelRows t={t} models={totals.models} />
        <EstimateRows t={t} minutes={totals.minutes} cost={totals.cost} billing={billing} provisional={totals.waiting > 0} />
        <p style={{ margin: 0, fontSize: 14, lineHeight: 1.45, color: t.inkSoft }}>I token sono i pezzi di testo che l'intelligenza artificiale legge e scrive. Il valore è quello di listino: con un abbonamento la spesa vera è diversa.</p>
        {totals.estimated > 0 && <p style={{ margin: 0, fontSize: 14, lineHeight: 1.45, color: t.inkSoft }}>{totals.estimated === 1 ? "1 giornata è stimata" : `${totals.estimated} giornate sono stimate`} dai lavori consegnati: agenti e token di allora non si possono più contare.</p>}
        {children}
      </div>
    </Card>
  );
}
