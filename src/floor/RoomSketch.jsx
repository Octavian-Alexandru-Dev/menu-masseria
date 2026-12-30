// La sala in piccolo, solo da guardare: come saranno i tavoli, con i loro numeri,
// e in evidenza quelli di chi si sta sistemando.
import React from "react";
import { floorInfo, freeGroups } from "../core/seating";
import { planBounds, unitsOf } from "../core/floorPlan";

const LINE = "#b9a98c";

/** plan, standard, parties: come sarà quel turno (core/tablePlanner.js) · mine: i tavoli da mettere in evidenza */
export default function RoomSketch({ t, plan, standard, parties, mine, height = 260 }) {
  const info = floorInfo(plan, parties, {}, freeGroups(plan, standard, parties));
  const units = unitsOf(plan, (n) => info.get(n).unit);
  const b = planBounds(plan, 20);
  const busy = (u) => Boolean(info.get(u.number).party);
  const look = (u) => (u.tables.some((x) => mine.includes(x.number)) ? { fill: t.primary, ink: t.bg } : { fill: busy(u) ? "#f8d48a" : "#fffdf8", ink: "#1b1b1a" });
  return (
    <svg role="img" aria-label={`Disegno della sala: tavolo ${mine[0]} in evidenza`} viewBox={`${b.x} ${b.y} ${b.w} ${b.h}`} style={{ width: "100%", maxHeight: height, display: "block", borderRadius: 12, background: t.card, border: `1.5px solid ${t.line}`, boxSizing: "border-box" }}>
      <polygon points={plan.walls.map((p) => p.join()).join(" ")} fill="none" stroke={LINE} strokeWidth="8" />
      {plan.furniture.map((f) => <rect key={f.id} x={f.x} y={f.y} width={f.w} height={f.h} rx="8" fill="#ded6c8" />)}
      {units.map((u) => {
        const { fill, ink } = look(u);
        const { face } = u;
        return (
          <g key={u.number}>
            {u.tables.map((x) => <rect key={x.number} x={x.x} y={x.y} width={x.w} height={x.h} rx="8" fill={fill} stroke={fill === "#fffdf8" ? LINE : fill} strokeWidth="4" />)}
            <text x={face.x + face.w / 2} y={face.y + face.h / 2 + 19} textAnchor="middle" fontSize="54" fontWeight="800" fill={ink}>{u.number}</text>
          </g>
        );
      })}
    </svg>
  );
}
