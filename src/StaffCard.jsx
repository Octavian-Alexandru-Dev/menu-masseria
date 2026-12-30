import React from "react";
import { GlobalStyle, Logo } from "./shared";
import { FONT } from "./TillUi";

// The card the staff screens before the app (login, messages) sit in: same
// look as the rest of the staff area (TillUi.jsx).
export function StaffCard({ t, children }) {
  return (
    <div className="mdp-root" style={{ minHeight: "100dvh", display: "flex", alignItems: "center", justifyContent: "center", padding: 16, background: t.bg, fontFamily: FONT, color: t.ink }}>
      <GlobalStyle t={t} />
      <div style={{ width: "100%", maxWidth: 400, padding: "28px 22px", borderRadius: 20, border: `1.5px solid ${t.line}`, background: t.card, boxShadow: "0 10px 30px rgba(0,0,0,0.06)" }}>
        {children}
      </div>
    </div>
  );
}

export function CardTitle({ t, title, subtitle }) {
  return (
    <div style={{ textAlign: "center", display: "grid", gap: 6, justifyItems: "center" }}>
      <Logo width={110} />
      <div style={{ fontSize: 24, fontWeight: 700, marginTop: 6 }}>{title}</div>
      {subtitle && <div style={{ fontSize: 15, color: t.inkSoft, lineHeight: 1.4 }}>{subtitle}</div>}
    </div>
  );
}
