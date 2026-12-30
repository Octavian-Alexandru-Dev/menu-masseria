// Ore (e, per chi può vederli, costi) di un periodo, con i grafici. Chi non ha
// staff.hours trova qui solo le proprie.
import React, { useMemo, useState } from "react";
import { Download } from "lucide-react";
import { STATUS, Segmented, TillButton } from "../TillUi";
import { useCan } from "../usePermissions";
import { useNow, usePay, useRevenue, useRota, useShifts } from "../useStaffHours";
import { PERIODS, hoursCsv, hoursReport, hoursText, periodDays, workDay } from "../core/shifts.js";
import { Card, CostChart, CrowdMap, PeopleHours, Tile, Tiles, euro } from "./StaffCharts";
import MemberHours from "./MemberHours";

function download(name, text) {
  const url = URL.createObjectURL(new Blob([`\uFEFF${text}`], { type: "text/csv;charset=utf-8" }));
  Object.assign(document.createElement("a"), { href: url, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default function HoursView({ t, session, people, openPanel, closePanel }) {
  const can = useCan();
  const all = can("staff.hours");
  const showCost = can("staff.pay");
  const showIncome = showCost && can("stats.view");
  const today = workDay(useNow(60_000));
  const [period, setPeriod] = useState("month");
  const days = useMemo(() => periodDays(period, today), [period, today]);
  const span = { from: days[0], to: days.at(-1) };
  const mine = all ? null : session.user.uid;
  const shifts = useShifts({ ...span, uid: mine });
  const allRota = useRota(span);
  const pay = usePay(showCost);
  const revenue = useRevenue(span, showIncome);
  const rota = useMemo(() => (allRota || []).filter((r) => !mine || r.uid === mine), [allRota, mine]);
  const ready = shifts && allRota && (!showIncome || revenue);
  const report = useMemo(() => ready && hoursReport({ shifts, rota, pay, revenue: revenue || {}, days }), [ready, shifts, rota, pay, revenue, days]);
  const open = (uid) => openPanel(({ sheet }) => <MemberHours key={uid} t={t} sheet={sheet} person={people.find((p) => p.uid === uid) || { uid, name: report.people.find((p) => p.uid === uid)?.name || "" }} onBack={closePanel} />);

  return (
    <>
      <Segmented t={t} label="Periodo" value={period} onChange={setPeriod} options={PERIODS.map((p) => ({ value: p.key, label: p.label }))} />
      {!report && <div style={{ fontSize: 16, color: t.inkSoft }}>Caricamento…</div>}
      {report && (
        <>
          <Tiles>
            <Tile t={t} label={all ? "Ore fatte" : "Le tue ore"} value={hoursText(report.minutes)} note={report.planned > 0 ? `${hoursText(report.planned)} previste` : null} />
            {showCost && <Tile t={t} label="Costo del personale" value={euro(report.costCents)} note={report.minutes > 0 ? `${euro(Math.round(report.costCents / (report.minutes / 60)))} all'ora in media` : null} />}
            {showIncome && <Tile t={t} label="Su 100 € di incasso" value={report.costShare === null ? "—" : `${Math.round(report.costShare * 100)} €`} note={report.costShare === null ? "Nessun incasso nel periodo" : "vanno in personale"} />}
            {showIncome && <Tile t={t} label="Incasso per ora di lavoro" value={report.revenuePerHour === null ? "—" : euro(report.revenuePerHour)} note={`${euro(report.revenueCents)} di incasso`} />}
            {report.checked > 0 && <Tile t={t} label="Puntualità" value={`${Math.round((1 - report.late / report.checked) * 100)}%`} note={report.late === 0 ? "Nessun ritardo" : `${report.late} ${report.late === 1 ? "ritardo" : "ritardi"} su ${report.checked} turni`} />}
          </Tiles>
          {showCost && report.unpaid.length > 0 && <div role="status" style={{ padding: "12px 14px", borderRadius: 14, border: `1.5px solid ${STATUS.waiting}`, fontSize: 15, lineHeight: 1.4 }}>Il costo non conta {report.unpaid.join(", ")}: manca la paga oraria. Si scrive in Persone.</div>}
          {report.people.length === 0
            ? <Card t={t} title="Ore per persona" hint="Nessuna ora segnata in questo periodo." />
            : <Card t={t} title={all ? "Ore per persona" : "Le tue ore"} hint="Tocca un nome per vedere ogni turno"><PeopleHours t={t} report={report} showCost={showCost} onOpen={open} /></Card>}
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 340px), 1fr))", gap: 14 }}>
            {showIncome && <Card t={t} title="Incasso e personale" hint="Giorno per giorno: tocca una colonna"><CostChart t={t} days={report.byDay} /></Card>}
            {all && report.minutes > 0 && <Card t={t} title="Quante persone, a che ora" hint="In media, nel periodo: più scuro, più persone"><CrowdMap t={t} heat={report.heat} /></Card>}
          </div>
          {all && shifts.length > 0 && <TillButton t={t} icon={Download} onClick={() => download(`ore-${span.from}-${span.to}.csv`, hoursCsv(shifts))}>Scarica le ore per il consulente</TillButton>}
        </>
      )}
    </>
  );
}
