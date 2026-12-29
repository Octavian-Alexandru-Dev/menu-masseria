// I disegni dei tipi di ospite: uno per ogni voce di SEAT_ICONS (core/seatKinds.js).
import React from "react";
import { Accessibility, Baby, Cake, Dog, Heart, Leaf, MilkOff, Smile, Sprout, Star, TriangleAlert, WheatOff } from "lucide-react";
import { SEAT_COLORS } from "../core/seatKinds";

// lucide non ha un seggiolone: schienale, vassoio e gambe larghe.
function HighChair({ size = 24, color = "currentColor", strokeWidth = 2, ...rest }) {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" {...rest}>
      <path d="M8 2v11h9M8 9h12M9 13 6 22M16 13l3 9M7.5 18h10" />
    </svg>
  );
}

const ICONS = { child: Smile, highchair: HighChair, baby: Baby, leaf: Leaf, sprout: Sprout, gluten: WheatOff, milk: MilkOff, alert: TriangleAlert, wheelchair: Accessibility, cake: Cake, star: Star, heart: Heart, dog: Dog };

export function SeatIcon({ icon, ...rest }) {
  const Icon = ICONS[icon];
  return <Icon aria-hidden="true" {...rest} />;
}

/** Il tipo com'è sulla mappa: colore e disegno. */
export function KindBadge({ kind, size = 32 }) {
  return (
    <span aria-hidden="true" style={{ width: size, height: size, borderRadius: size * 0.28, background: SEAT_COLORS[kind.color].hex, display: "inline-flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
      <SeatIcon icon={kind.icon} size={size * 0.66} color="#fff" strokeWidth={2.4} />
    </span>
  );
}
