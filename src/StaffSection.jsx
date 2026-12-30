// Personale, uguale su telefono e cassa: chi è al lavoro adesso (e il pulsante
// per entrare e uscire), i turni della settimana, le ore con i costi, le
// persone con i loro permessi. Ognuno vede le proprie ore; il resto dipende
// dai permessi (core/permissions.js). Regole e dati: docs/personale.md.
import React, { useState } from "react";
import { CalendarRange, BarChart3, Clock, UsersRound } from "lucide-react";
import { FONT, SIDE_PANEL_WIDTH, useCompactLayout } from "./TillUi";
import { useCan } from "./usePermissions";
import { usePeople } from "./useStaffHours";
import TodayView from "./staff/TodayView";
import RotaView from "./staff/RotaView";
import HoursView from "./staff/HoursView";
import PeopleView from "./staff/PeopleView";

// Una pagina nuova è una voce qui.
const VIEWS = [
  { key: "today", label: "Oggi", icon: Clock, View: TodayView },
  { key: "rota", label: "Turni", icon: CalendarRange, View: RotaView },
  { key: "hours", label: "Ore", icon: BarChart3, View: HoursView },
  { key: "people", label: "Persone", icon: UsersRound, View: PeopleView, needs: "staff.accounts" },
];

export default function StaffSection({ t, session }) {
  const can = useCan();
  const compact = useCompactLayout();
  const people = usePeople();
  const [view, setView] = useState("today");
  const views = VIEWS.filter((v) => !v.needs || can(v.needs));
  const { View } = views.find((v) => v.key === view) || views[0];
  // (props) => pagina, disegnata qui a ogni cambiamento: i dati restano vivi
  const [panel, setPanel] = useState(null); // la pagina aperta sopra (telefono) o a destra (cassa)
  const go = (key) => { setPanel(null); setView(key); };

  const tabs = (
    <nav aria-label="Pagine del personale" style={{ display: "grid", gridTemplateColumns: `repeat(${views.length}, 1fr)`, gap: 6, padding: 6, borderRadius: 16, border: `1.5px solid ${t.line}`, background: t.card, maxWidth: 560 }}>
      {views.map((v) => {
        const active = v.View === View;
        return (
          <button key={v.key} type="button" className="mdp-btn" aria-current={active ? "page" : undefined} onClick={() => go(v.key)} style={{
            display: "flex", flexDirection: compact ? "column" : "row", alignItems: "center", justifyContent: "center", gap: compact ? 2 : 8, minHeight: 52, minWidth: 0, padding: "4px 2px",
            border: "none", borderRadius: 11, background: active ? t.primary : "transparent", color: active ? t.bg : t.ink, fontSize: compact ? 14 : 16, fontWeight: 600, fontFamily: FONT, cursor: "pointer",
          }}><v.icon size={20} aria-hidden="true" />{v.label}</button>
        );
      })}
    </nav>
  );
  const body = (
    <div style={{ display: "grid", gap: 14, padding: compact ? "14px 16px 28px" : "16px 20px 28px", gridTemplateColumns: "minmax(0, 1fr)", alignContent: "start" }}>
      {tabs}
      <View t={t} session={session} people={people} compact={compact} openPanel={(draw) => setPanel(() => draw)} closePanel={() => setPanel(null)} />
    </div>
  );
  const side = panel ? panel({ sheet: compact, people }) : null;
  if (compact) return <div style={{ fontFamily: FONT, color: t.ink }}>{body}{side}</div>;
  return (
    <div style={{ flex: 1, minHeight: 0, display: "grid", gridTemplateColumns: side ? `minmax(0, 1fr) ${SIDE_PANEL_WIDTH}` : "minmax(0, 1fr)", fontFamily: FONT, color: t.ink }}>
      <div style={{ minHeight: 0, overflowY: "auto" }}>{body}</div>
      {side}
    </div>
  );
}
