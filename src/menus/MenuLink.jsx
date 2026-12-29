// Il link di un menù e il suo QR, da mandare o stampare.
import React, { useMemo, useState } from "react";
import { Copy, Download, ExternalLink } from "lucide-react";
import { TillButton, Notice } from "../TillUi";
import { downloadQr, qrPath } from "./qr";

export default function MenuLink({ t, link, fileName, hint }) {
  const qr = useMemo(() => qrPath(link), [link]);
  const [notice, setNotice] = useState(null);
  const copy = async () => {
    try { await navigator.clipboard.writeText(link); setNotice({ tone: "ok", text: "Link copiato: incollalo dove vuoi." }); } catch { setNotice({ tone: "error", text: "Copia non riuscita: tieni premuto sul link e copialo." }); }
  };
  return (
    <div style={{ display: "grid", gap: 10 }}>
      <div style={{ fontSize: 15, color: t.inkSoft, lineHeight: 1.45 }}>{hint}</div>
      <div style={{ display: "flex", gap: 14, alignItems: "center" }}>
        <svg role="img" aria-label="Codice QR del menù" viewBox={`0 0 ${qr.size} ${qr.size}`} width="132" height="132" shapeRendering="crispEdges" style={{ background: "#fff", borderRadius: 10, border: `1.5px solid ${t.line}`, flexShrink: 0 }}>
          <path d={qr.path} fill="#000" />
        </svg>
        <a href={link} target="_blank" rel="noreferrer" style={{ color: t.ink, fontSize: 16, fontWeight: 600, overflowWrap: "anywhere", lineHeight: 1.4, minHeight: 48, display: "flex", alignItems: "center", gap: 8 }}>
          <span>{link.replace(/^https?:\/\//, "").replace(/\/$/, "")}</span><ExternalLink size={18} aria-hidden="true" style={{ flexShrink: 0 }} />
        </a>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
        <TillButton t={t} icon={Copy} onClick={copy}>Copia il link</TillButton>
        <TillButton t={t} icon={Download} onClick={() => downloadQr(link, fileName)}>Scarica il QR</TillButton>
      </div>
      <Notice notice={notice} />
    </div>
  );
}
