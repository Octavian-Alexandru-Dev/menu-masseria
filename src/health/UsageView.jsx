// «Uso»: cosa si tocca, cosa nessuno tocca, dove il dito non arriva mai.
// Somme per pulsante, mai per persona (core/usage.js, docs/segnalazioni.md).
import React, { useState } from "react";
import { Notice, Segmented, SwitchRow, ChoiceChips } from "../TillUi";
import { Card, Tile, Tiles } from "../staff/StaffCharts";
import { DEVICES, SCREENS, usageReport } from "../core/usage.js";
import { USAGE_AVAILABLE, saveUsageOn } from "../usageData";
import { useUsage, useUsageOn } from "../useUsage";
import { DEVELOPER_ROLE, isAdminRole } from "../staffData";
import { Empty, Page } from "./HealthUi";

const percent = (x) => `${Math.round(x * 100)}%`;
const times = (n) => (n === 1 ? "1 volta" : `${n} volte`);

function Bars({ t, items }) {
  const max = items[0]?.count || 1;
  return (
    <ol aria-label="Pulsanti più toccati" style={{ listStyle: "none", margin: 0, padding: 0, display: "grid", gap: 12 }}>
      {items.map((i) => (
        <li key={i.name}>
          <div style={{ display: "flex", justifyContent: "space-between", gap: 10, fontSize: 16 }}><strong style={{ fontWeight: 650 }}>{i.name}</strong><span>{times(i.count)}</span></div>
          <div aria-hidden="true" style={{ height: 10, marginTop: 5, width: `${(i.count / max) * 100}%`, minWidth: 10, borderRadius: "0 4px 4px 0", background: t.primary }} />
        </li>
      ))}
    </ol>
  );
}

function Names({ t, label, items, detail }) {
  return (
    <ul aria-label={label} style={{ listStyle: "none", margin: 0, padding: 0, display: "grid", gap: 2 }}>
      {items.slice(0, 15).map((i) => (
        <li key={i.name} style={{ display: "flex", justifyContent: "space-between", gap: 12, padding: "10px 0", borderBottom: `1px solid ${t.line}`, fontSize: 16 }}>
          <strong style={{ fontWeight: 650 }}>{i.name}</strong><span style={{ color: t.inkSoft, whiteSpace: "nowrap" }}>{detail(i)}</span>
        </li>
      ))}
    </ul>
  );
}

function TouchMap({ t, grid, phone }) {
  return (
    <div role="img" aria-label="Mappa dello schermo: più è scuro, più si tocca" style={{ width: phone ? 180 : "100%", maxWidth: 420, aspectRatio: phone ? "9 / 19" : "16 / 9", margin: "0 auto", padding: 6, borderRadius: 18, border: `2px solid ${t.line}`, display: "grid", gridTemplateColumns: `repeat(${grid[0].length}, 1fr)`, gap: 2 }}>
      {grid.flat().map((v, i) => <span key={i} style={{ borderRadius: 4, background: v > 0 ? `color-mix(in srgb, ${t.primary} ${Math.round(12 + v * 88)}%, ${t.card})` : "transparent", border: `1px solid ${t.line}` }} />)}
    </div>
  );
}

function Report({ t, docs }) {
  const [device, setDevice] = useState("phone");
  const [screen, setScreen] = useState("");
  const r = usageReport(docs, { device, screen: screen || null });
  return (
    <>
      <Segmented t={t} label="Dispositivo" value={device} onChange={setDevice} options={Object.entries(DEVICES).map(([value, label]) => ({ value, label }))} />
      <ChoiceChips t={t} label="Schermata" value={screen} onChange={(v) => setScreen(v || "")} options={[{ value: "", label: "Tutte" }, ...Object.entries(SCREENS).map(([value, label]) => ({ value, label }))]} />
      {r.total + r.empty === 0 ? <Empty t={t}>Ancora nessun tocco contato qui. I numeri arrivano dopo qualche minuto d'uso.</Empty> : (
        <>
          <Tiles>
            <Tile t={t} label="Tocchi" value={r.total} note={`${r.listed} su piatti, tavoli e altre voci di elenchi`} />
            <Tile t={t} label="A vuoto" value={percent(r.emptyShare)} note="Dove non c'è niente da toccare" />
          </Tiles>
          <Card t={t} title="Mai toccati" hint="Si vedono spesso, ma nessuno li usa: da spostare, spiegare o togliere">
            {r.never.length === 0 ? <Empty t={t}>Nessuno, per ora.</Empty> : <Names t={t} label="Pulsanti mai toccati" items={r.never} detail={(i) => `visto ${times(i.seen)}`} />}
          </Card>
          {r.rare.length > 0 && <Card t={t} title="Quasi mai" hint="Meno di 2 tocchi ogni 100 volte che si vedono"><Names t={t} label="Pulsanti quasi mai toccati" items={r.rare} detail={(i) => `${i.count} su ${i.seen}`} /></Card>}
          <Card t={t} title="Più toccati" hint="Devono stare a portata di pollice">{r.most.length === 0 ? <Empty t={t}>Nessuno, per ora.</Empty> : <Bars t={t} items={r.most} />}</Card>
          <Card t={t} title="Dove si tocca" hint="Più scuro: più tocchi. Bianco: nessuno"><TouchMap t={t} grid={r.grid} phone={device === "phone"} /></Card>
        </>
      )}
    </>
  );
}

export default function UsageView({ t, session }) {
  const on = useUsageOn();
  const { docs, broken } = useUsage({ canClean: session.role === DEVELOPER_ROLE });
  const [notice, setNotice] = useState(null);
  const change = async (next) => {
    setNotice(null);
    try { await saveUsageOn(next); } catch (err) {
      console.error("[uso] Impostazione non salvata:", err);
      setNotice({ tone: "error", text: "Non salvato: controlla la connessione e riprova." });
    }
  };
  if (!USAGE_AVAILABLE) return <Page><Empty t={t}>Si accende dopo aver approvato l'informativa per il personale, che spiega cosa si conta.</Empty></Page>;
  return (
    <Page>
      <Notice notice={notice || (broken ? { tone: "error", text: "I dati non si leggono. Controlla la connessione e riapri la pagina." } : null)} />
      <SwitchRow t={t} label="Conta i tocchi" checked={on === true} disabled={on === null || !isAdminRole(session.role)} onChange={change} description="Quali pulsanti si usano e quali mai, sommando tutti. Non si salva chi ha toccato, né quando." />
      {!docs ? !broken && <Empty t={t}>Caricamento…</Empty> : <Report t={t} docs={docs} />}
    </Page>
  );
}
