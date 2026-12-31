// Oggi: il pulsante grande per entrare e uscire dal lavoro, e la giornata di
// tutti a strisce. Chi può (staff.edit) timbra anche per un collega: alla
// cassa, che è di tutti, è il modo normale.
import React, { useEffect, useState } from "react";
import { LogIn, LogOut, Undo2 } from "lucide-react";
import { FONT, STATUS, Notice, SwitchRow, TillButton } from "../TillUi";
import { useCan } from "../usePermissions";
import { useClocks, useNow, usePay, useRevenue, useRota, useShifts } from "../useStaffHours";
import { clockIn, clockOut, shiftErrorText, undoClockIn } from "../shiftsData";
import { useArrivalMemory, useWorkplaceEnabled } from "../useArrival";
import { canUndo } from "../core/arrival.js";
import { costCents, dayRows, hoursText, timeText, workDay, workedMinutes } from "../core/shifts.js";
import { getDesktopBridge } from "../desktop";
import { Avatar, Card, DayTimeline, Tile, Tiles, dayName, euro } from "./StaffCharts";
import MemberHours from "./MemberHours";

export function useClockAction() {
  const [busy, setBusy] = useState(null);
  const [notice, setNotice] = useState(null);
  useEffect(() => { if (notice?.tone !== "ok") return undefined; const id = setTimeout(() => setNotice(null), 5000); return () => clearTimeout(id); }, [notice]);
  const toggle = async (person, clock) => {
    setBusy(person.uid); setNotice(null);
    try {
      await (clock ? clockOut(person) : clockIn(person));
      setNotice({ tone: "ok", text: clock ? `${person.name}: uscita segnata, ${hoursText(workedMinutes(clock, new Date()))} di lavoro.` : `${person.name}: buon lavoro!` });
    } catch (err) { setNotice({ tone: "error", text: shiftErrorText(err) }); } finally { setBusy(null); }
  };
  return { busy, notice, toggle };
}

function MyClock({ me, clock, now, action }) {
  const inside = Boolean(clock);
  return (
    <button type="button" className="mdp-btn" disabled={action.busy === me.uid} onClick={() => action.toggle(me, clock)} aria-label={inside ? "Esco dal lavoro" : "Entro al lavoro"} style={{
      display: "flex", alignItems: "center", gap: 16, width: "100%", minHeight: 112, padding: "16px 20px", borderRadius: 22, border: "none", cursor: "pointer", textAlign: "left", fontFamily: FONT,
      background: inside ? STATUS.danger : STATUS.ok, color: "#fff",
    }}>
      <span style={{ display: "grid", placeItems: "center", width: 64, height: 64, borderRadius: 64, background: "rgba(255,255,255,.18)", flexShrink: 0 }}>{inside ? <LogOut size={32} aria-hidden="true" /> : <LogIn size={32} aria-hidden="true" />}</span>
      <span style={{ minWidth: 0 }}>
        <span style={{ display: "block", fontSize: 26, fontWeight: 800, lineHeight: 1.15 }}>{inside ? "Esco" : "Entro"}</span>
        <span style={{ display: "block", fontSize: 16, marginTop: 4, lineHeight: 1.35 }}>{inside ? `Dentro dalle ${timeText(clock.start)} · ${hoursText(workedMinutes(clock, now))}` : `Sono le ${timeText(now)}: tocca quando inizi`}</span>
      </span>
    </button>
  );
}

// Entrata automatica (core/arrival.js): togliere quella sbagliata, e decidere
// su questo telefono se usarla.
function MyArrival({ t, uid, clock, now, day }) {
  const enabled = useWorkplaceEnabled();
  const [memory, remember] = useArrivalMemory(uid);
  const [notice, setNotice] = useState(null);
  if (!enabled) return null;
  const undo = async () => {
    remember({ skipped: day });
    try { await undoClockIn(uid); } catch (err) { setNotice({ tone: "error", text: shiftErrorText(err) }); }
  };
  return (
    <>
      <Notice notice={notice} />
      {canUndo(clock, now) && <TillButton t={t} icon={Undo2} onClick={undo}>Non sto lavorando: togli l'entrata</TillButton>}
      <SwitchRow t={t} label="Segna l'entrata da sola" checked={memory.choice === "yes"} onChange={(on) => remember({ choice: on ? "yes" : "no" })} description="Quando apri l'app con il Wi-Fi del locale. Senza Wi-Fi ti propone l'ora, e confermi tu. Vale su questo telefono." />
    </>
  );
}

function ColleagueClocks({ t, people, clocks, action }) {
  return (
    <Card t={t} title="Entra ed esce" hint="Ognuno tocca il suo nome">
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(150px, 1fr))", gap: 10 }}>
        {people.map((p) => {
          const clock = clocks.find((c) => c.uid === p.uid);
          return (
            <button key={p.uid} type="button" className="mdp-btn" disabled={action.busy === p.uid} onClick={() => action.toggle({ uid: p.uid, name: p.name }, clock)} aria-label={`${p.name}: ${clock ? "segna l'uscita" : "segna l'entrata"}`} style={{
              display: "grid", justifyItems: "center", gap: 6, padding: "14px 8px", minHeight: 132, borderRadius: 16, cursor: "pointer", fontFamily: FONT, color: t.ink, background: t.bg, border: `2px solid ${clock ? STATUS.ok : t.line}`,
            }}>
              <Avatar t={t} name={p.name} size={48} live={Boolean(clock)} />
              <span style={{ fontSize: 16, fontWeight: 700, lineHeight: 1.2 }}>{p.name}</span>
              <span style={{ display: "inline-flex", alignItems: "center", gap: 5, fontSize: 15, fontWeight: 600, color: clock ? STATUS.danger : STATUS.ok }}>{clock ? <LogOut size={16} aria-hidden="true" /> : <LogIn size={16} aria-hidden="true" />}{clock ? "Esce" : "Entra"}</span>
            </button>
          );
        })}
      </div>
    </Card>
  );
}

export default function TodayView({ t, session, people, openPanel, closePanel }) {
  const can = useCan();
  const all = can("staff.hours");
  const edits = can("staff.edit");
  const now = useNow();
  const day = workDay(now);
  const uid = session.user.uid;
  const span = { from: day, to: day };
  const mine = all ? null : uid;
  const clocks = useClocks(mine);
  const shifts = useShifts({ ...span, uid: mine });
  const rota = useRota(span);
  const pay = usePay(can("staff.pay"));
  const revenue = useRevenue(span, can("staff.pay") && can("stats.view"), Math.floor(now / 300_000));
  const action = useClockAction();
  const atTill = Boolean(getDesktopBridge()); // il suo account non è una persona: ognuno tocca il suo nome
  const [showAll, setShowAll] = useState(atTill);
  if (!clocks || !shifts || !rota) return <div style={{ fontSize: 16, color: t.inkSoft }}>Caricamento…</div>;

  const rows = dayRows({ rota, shifts, clocks, now });
  const cost = rows.reduce((n, r) => n + costCents(r.minutes, pay[r.uid]), 0);
  const income = revenue?.[day] || 0;
  const open = (id) => openPanel(({ sheet }) => <MemberHours key={id} t={t} sheet={sheet} person={people.find((p) => p.uid === id) || { uid: id, name: rows.find((r) => r.uid === id)?.name || "" }} onBack={closePanel} />);
  const colleagues = edits && (showAll
    ? <ColleagueClocks t={t} people={people} clocks={clocks} action={action} />
    : <TillButton t={t} icon={LogIn} onClick={() => setShowAll(true)}>Segna l'entrata o l'uscita di un collega</TillButton>);
  return (
    <>
      <Notice notice={action.notice} />
      {atTill && colleagues}
      {!atTill && <MyClock me={{ uid, name: session.name }} clock={clocks.find((c) => c.uid === uid)} now={now} action={action} />}
      {!atTill && <MyArrival t={t} uid={uid} clock={clocks.find((c) => c.uid === uid)} now={now} day={day} />}
      {all && (
        <Tiles>
          <Tile t={t} label="Al lavoro adesso" value={clocks.length} note={clocks.map((c) => c.name.split(" ")[0]).join(", ") || "Nessuno"} />
          <Tile t={t} label="Ore di oggi" value={hoursText(rows.reduce((n, r) => n + r.minutes, 0))} note="Fino a questo momento" />
          {can("staff.pay") && <Tile t={t} label="Costo di oggi" value={euro(cost)} note={income > 0 ? `${Math.round((cost / income) * 100)}% dell'incasso di oggi` : "Fino a questo momento"} />}
        </Tiles>
      )}
      <Card t={t} title="La giornata" hint={rows.length === 0 ? "Oggi nessun turno e nessuno al lavoro." : dayName(day, { weekday: "long", day: "numeric", month: "long" })}>
        <DayTimeline t={t} rows={rows} now={now} live onOpen={all ? open : null} />
      </Card>
      {!atTill && colleagues}
    </>
  );
}
