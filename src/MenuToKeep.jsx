// «Scarica il menù in PDF» e l'avviso di chi lo sta guardando senza rete.
import React, { useEffect, useState } from "react";
import { Download, WifiOff } from "lucide-react";
import site from "../site.config.js";
import { THEMES, TYPE } from "./shared";
import { buildPrintPayload, UPDATED_LABEL } from "./menuPrint";
import { menuIdFor } from "./core/menus";
import { saveFile } from "./common/saveFile.js";
import { followMenuDate, keepMenuOffline, menuDate } from "./offlineMenu";

const logoBytes = async () => {
  try { const res = await fetch("/logo.jpg"); return res.ok ? await res.arrayBuffer() : null; } catch { return null; }
};

async function downloadPdf({ menu, lang, ui }) {
  const [{ menuPdf }, logo] = await Promise.all([import("./menuPdf"), logoBytes()]);
  const payload = { ...buildPrintPayload(menu, { lang, paperSize: "A5" }), generatedDate: menuDate(lang) };
  const address = `${site.url.replace(/^https?:\/\//, "")}${window.location.pathname.slice(1)}`.replace(/\/$/, "");
  const bytes = await menuPdf({ payload, ui, logo, address, qrUrl: window.location.href, theme: THEMES[menu.theme] || THEMES.minimal });
  const name = menuIdFor(["menu", menu.restaurantName, menu.variant?.name].filter(Boolean).join(" "));
  await saveFile(`${name}${lang === "it" ? "" : `-${lang}`}.pdf`, new Blob([bytes], { type: "application/pdf" }));
}

const GRACE_MS = 4000; // una rete lenta non è una rete assente

// Il telefono può credersi collegato a un Wi-Fi senza internet: vale anche se il
// server non conferma il menù.
function useOffline() {
  const [noNetwork, setNoNetwork] = useState(() => navigator.onLine === false);
  const [confirmed, setConfirmed] = useState(false);
  const [unanswered, setUnanswered] = useState(false);
  useEffect(() => {
    const update = () => setNoNetwork(navigator.onLine === false);
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    const stop = followMenuDate(setConfirmed);
    return () => { stop(); window.removeEventListener("online", update); window.removeEventListener("offline", update); };
  }, []);
  useEffect(() => {
    if (confirmed) { setUnanswered(false); return undefined; }
    const timer = setTimeout(() => setUnanswered(true), GRACE_MS);
    return () => clearTimeout(timer);
  }, [confirmed]);
  return noNetwork || unanswered;
}

export default function MenuToKeep({ t, ui, lang, menu }) {
  const offline = useOffline();
  const [kept, setKept] = useState(false);
  const [state, setState] = useState("idle"); // idle | working | failed
  useEffect(() => {
    let here = true;
    keepMenuOffline().then((ok) => { if (here) setKept(ok); });
    return () => { here = false; };
  }, []);

  const download = async () => {
    setState("working");
    try { await downloadPdf({ menu, lang, ui }); setState("idle"); } catch (err) {
      console.error("[menù] PDF non riuscito:", err);
      setState("failed");
    }
  };

  const date = offline && menuDate(lang);
  const small = { fontSize: TYPE.smallPlus, color: t.inkSoft, maxWidth: 440 };
  return (
    <div style={{ marginTop: 22, display: "flex", flexDirection: "column", alignItems: "center", gap: 8 }}>
      <button type="button" onClick={download} disabled={state === "working"} className="mdp-btn" style={{
        minHeight: 48, padding: "0 20px", borderRadius: 24, border: `1px solid ${t.primary}`, background: "transparent", color: t.primary,
        display: "inline-flex", alignItems: "center", gap: 8, fontSize: TYPE.body, fontWeight: 600, fontFamily: t.fontBody, cursor: "pointer",
      }}>
        <Download size={18} aria-hidden="true" />{state === "working" ? ui.pdfWorking : ui.pdfDownload}
      </button>
      {state === "failed" && <div role="alert" style={{ ...small, color: t.ink }}>{ui.pdfFailed}</div>}
      <div role="status" style={{ ...small, display: "flex", alignItems: "center", gap: 6 }}>
        {offline && <WifiOff size={16} aria-hidden="true" style={{ flexShrink: 0 }} />}
        {offline ? `${ui.offlineNow}${date ? ` ${UPDATED_LABEL[lang] || UPDATED_LABEL.it} ${date}.` : ""}` : kept && ui.offlineReady}
      </div>
    </div>
  );
}
