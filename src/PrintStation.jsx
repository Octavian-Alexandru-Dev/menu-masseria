// Print station — mounted by MenuApp.jsx only inside the Windows till client
// (desktop-client/, detected via window.mdpDesktop): listens for pending
// print jobs (printJobs.js: receipts and kitchen tickets) from any device and sends them to the
// thermal printer through the client's native bridge. Also shows the
// floating "Cassa" button (a gear with the printer status dot; tap → menu
// with virtual keyboard, fullscreen, printer settings, close the program)
// and the update banners (UpdateBanner.jsx).
//
// Also prints the "Stato dei registri HACCP" ticket (jobs of type "haccp",
// src/haccpStatus.js) and queues it by itself at the time chosen in
// Impostazioni › Stampa stato HACCP (haccpPrint.js, useHaccpAutoPrint), and
// the automatic prints of Impostazioni › Stampe automatiche
// (usePrintSchedules.js, jobs of type "report").
//
// Each job goes to its own printer (core/printers.js): the till's, or one of
// those registered in Impostazioni › Stampanti, which the client (≥ 1.6.0)
// reaches on the restaurant's network.
//
// The menu only offers what the installed client supports: a till still on
// an older client version (bridge without toggleKeyboard/setFullscreen/
// quitApp) gets just "Impostazioni stampante".
//
// Lazy-loaded: never part of the public menu bundle, and never loaded at all
// in a normal browser.
import React, { useEffect, useRef, useState } from "react";
import { Keyboard, Maximize, Minimize, Settings, Power } from "lucide-react";
import { canCloseTill, closeTill } from "./closeTill";
import UpdateBanner from "./UpdateBanner";
import { FONT } from "./common/look.js";
import { useStaffSession, tillLogout } from "./staffSession";
import { useWorkplaceBeacon } from "./useArrival";
import { getDesktopBridge } from "./desktop";
import { buildReceipt, buildKitchenTicket, buildHaccpStatusTicket, buildPrinterTestTicket, buildProspettoTicket, buildReportTickets, buildRoomTicket, buildListTicket, grayToMonoBitmap, LOGO_WIDTH_DOTS } from "./escpos";
import {
  subscribePendingPrintJobs, claimPrintJob, finishPrintJob, expirePrintJob,
  isPrintJobExpired, purgeOldPrintJobs,
} from "./printJobs";
import { subscribePrinters } from "./printersData";
import { usePrintSchedules } from "./usePrintSchedules";
import { useAutomations } from "./useAutomations";
import { printerFor } from "./core/printers.js";
import { subscribeHaccpPrint, autoPrintDue, claimAutoPrintDay, dayKey } from "./haccpPrint";

// Bytes of the HACCP status ticket, read from the registers right now.
// Errors carry a message meant for whoever is at the till.
async function haccpTicketBytes() {
  const { loadHaccpStatusLines, haccpReadError, cowBitmap } = await import("./haccpStatus");
  let lines;
  try {
    lines = await loadHaccpStatusLines();
  } catch (err) {
    throw new Error(haccpReadError(err));
  }
  const mood = lines.find((l) => l.cow)?.cow;
  const cow = mood ? await cowBitmap(mood, grayToMonoBitmap).catch((err) => { console.error("[print] Mucca non convertita:", err); return null; }) : null;
  return buildHaccpStatusTicket(lines, { cow });
}

// Automatic HACCP status print: every 30 s, once the chosen time of a chosen
// day has passed, the first till that gets there books the day
// (claimAutoPrintDay) and queues the print. A till switched on later that
// day still prints it, once.
const AUTO_CHECK_MS = 30_000;
function useHaccpAutoPrint(active) {
  useEffect(() => {
    if (!active) return undefined;
    let config = null;
    let doneDay = null;
    let checking = false;
    const check = async () => {
      const now = new Date();
      const today = dayKey(now);
      if (!config || checking || doneDay === today || !autoPrintDue(config, now)) return;
      checking = true;
      try {
        await claimAutoPrintDay(today, { enqueue: true });
        doneDay = today;
      } catch (err) {
        console.error("[print] Stampa HACCP programmata non avviata:", err);
      } finally {
        checking = false;
      }
    };
    const unsubscribe = subscribeHaccpPrint((c) => { config = c; check(); }, (err) => console.error("[print] Impostazioni stampa HACCP non lette:", err));
    const id = setInterval(check, AUTO_CHECK_MS);
    return () => { clearInterval(id); unsubscribe(); };
  }, [active]);
}

let logoPromise = null;

// The same logo used by the web app, converted once per session to the
// printer's 1-bit format. Any failure falls back to a text header
// (buildReceipt with logo: null) rather than blocking the print.
export function loadReceiptLogo() {
  if (!logoPromise) {
    logoPromise = new Promise((resolve) => {
      const img = new Image();
      img.onload = () => {
        try {
          const width = LOGO_WIDTH_DOTS;
          const height = Math.round((img.naturalHeight * width) / img.naturalWidth);
          const canvas = document.createElement("canvas");
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext("2d");
          ctx.fillStyle = "#fff";
          ctx.fillRect(0, 0, width, height);
          ctx.imageSmoothingQuality = "high";
          ctx.drawImage(img, 0, 0, width, height);
          const rgba = ctx.getImageData(0, 0, width, height).data;
          const gray = new Uint8Array(width * height);
          for (let i = 0; i < gray.length; i++) {
            gray[i] = Math.round(0.299 * rgba[i * 4] + 0.587 * rgba[i * 4 + 1] + 0.114 * rgba[i * 4 + 2]);
          }
          resolve(grayToMonoBitmap(gray, width, height));
        } catch (err) {
          console.error("[print] Conversione logo fallita:", err);
          resolve(null);
        }
      };
      img.onerror = () => resolve(null);
      img.src = "/logo.jpg";
    });
  }
  return logoPromise;
}

// Payload → bytes, per tipo di stampa. HACCP e stampe automatiche leggono i
// dati adesso: se non riescono, la stampante non c'entra.
const BYTES_BY_TYPE = {
  receipt: async (payload) => buildReceipt(payload, { logo: await loadReceiptLogo() }),
  kitchen: buildKitchenTicket,
  prospetto: buildProspettoTicket,
  room: buildRoomTicket,
  haccp: haccpTicketBytes,
  report: async (payload) => buildReportTickets(await (await import("./dailyReportsData")).loadReportTickets(payload)),
  notice: buildListTicket,
  test: buildPrinterTestTicket,
};

// Alla stampante della cassa, o a un'altra del locale. Un client vecchio
// conosce solo la sua: meglio dirlo che stampare nel posto sbagliato.
async function sendToPrinter(bridge, printer, bytes) {
  if (!printer) return bridge.printRaw(bytes);
  if (typeof bridge.printTo !== "function") throw new Error(`Per stampare su «${printer.name}» il programma della cassa va aggiornato.`);
  try {
    return await bridge.printTo({ host: printer.host, port: printer.port }, bytes);
  } catch (err) {
    throw new Error(`«${printer.name}»: ${(err && err.message) || err}`);
  }
}

// Le stampanti registrate, sempre aggiornate. ready: la prima lettura è
// arrivata (o fallita): prima non si sa dove mandare le stampe.
function watchPrinters() {
  const state = { list: [] };
  state.ready = new Promise((resolve) => {
    state.stop = subscribePrinters((list) => { state.list = list; resolve(); }, (err) => {
      console.error("[print] Stampanti non lette, uso quella della cassa:", err);
      resolve();
    });
  });
  return state;
}

const MARK_RETRY_MS = 2000;
async function markPrinted(jobId, printerName) {
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    try {
      await finishPrintJob(jobId, null, printerName);
      return;
    } catch (err) {
      console.error("[print] Stampa uscita, ma esito non scritto:", err);
      if (attempt < 3) await new Promise((r) => setTimeout(r, MARK_RETRY_MS));
    }
  }
}

function usePrintStation(bridge, active) {
  const [state, setState] = useState({ phase: "idle", lastError: null, printedCount: 0 });
  const inFlight = useRef(new Set());
  const queue = useRef(Promise.resolve());

  useEffect(() => {
    if (!active) return;
    let cancelled = false;
    let stationName = "Cassa";
    bridge.getConfig().then((cfg) => { if (cfg?.stationName) stationName = cfg.stationName; }).catch(() => {});
    const printers = watchPrinters();
    const runPurge = () => purgeOldPrintJobs().catch((err) => console.error("[print] Pulizia vecchie stampe fallita:", err));
    runPurge();
    const purgeTimer = setInterval(runPurge, 6 * 60 * 60 * 1000);

    const processJob = async (job) => {
      if (cancelled) return;
      if (isPrintJobExpired(job)) {
        await expirePrintJob(job.id).catch(() => {});
        return;
      }
      const won = await claimPrintJob(job.id, stationName).catch((err) => {
        console.error("[print] Presa in carico fallita:", err);
        return false;
      });
      if (!won) return;
      setState((s) => ({ ...s, phase: "printing" }));
      // Not prepared (e.g. the HACCP registers can't be read): the printer is
      // fine, so the error stays on the job (shown where the print was asked)
      // and the station doesn't turn red.
      let bytes;
      try {
        bytes = await (BYTES_BY_TYPE[job.type] || BYTES_BY_TYPE.receipt)(job.payload);
      } catch (err) {
        console.error("[print] Stampa non preparata:", err);
        await finishPrintJob(job.id, (err && err.message) || String(err)).catch(() => {});
        setState((s) => ({ ...s, phase: "idle" }));
        return;
      }
      let printer;
      try {
        await printers.ready;
        printer = printerFor(printers.list, job);
        await sendToPrinter(bridge, printer, bytes);
      } catch (err) {
        const message = (err && err.message) || String(err) || "Errore sconosciuto";
        console.error("[print] Stampa fallita:", err);
        await finishPrintJob(job.id, message).catch(() => {});
        setState((s) => ({ ...s, phase: "error", lastError: message }));
        return;
      }
      // Il foglio è uscito: se l'esito non si riesce a scrivere non è una stampa
      // fallita, altrimenti si proporrebbe di ristamparla.
      await markPrinted(job.id, printer?.name || null);
      setState((s) => ({ phase: "idle", lastError: null, printedCount: s.printedCount + 1 }));
    };

    // One job at a time, in arrival order: the printer is a single device.
    // The query comes back in document-id (random) order: after the till
    // was off, a table's "AGGIUNTA" must not print before its first ticket.
    const createdMs = (job) => job.createdAt?.toMillis?.() ?? 0;
    const unsubscribe = subscribePendingPrintJobs((jobs) => {
      const byArrival = [...jobs].sort((a, b) => createdMs(a) - createdMs(b) || a.id.localeCompare(b.id));
      for (const job of byArrival) {
        if (inFlight.current.has(job.id)) continue;
        inFlight.current.add(job.id);
        queue.current = queue.current
          .then(() => processJob(job))
          .finally(() => inFlight.current.delete(job.id));
      }
    }, (err) => {
      console.error("[print] Ascolto coda di stampa fallito:", err);
      setState((s) => ({ ...s, phase: "error", lastError: "Impossibile leggere la coda di stampa." }));
    });

    return () => { cancelled = true; clearInterval(purgeTimer); unsubscribe(); printers.stop(); };
  }, [bridge, active]);

  return state;
}

// Does this computer print? Not one that only opens the app (e.g. a Mac at
// home): it would take the prints meant for the till. null until known.
function usePrintsHere(bridge) {
  const [prints, setPrints] = useState(null);
  useEffect(() => {
    let gone = false;
    bridge.getConfig().then((c) => c?.printing !== false, () => true).then((v) => { if (!gone) setPrints(v); });
    return () => { gone = true; };
  }, [bridge]);
  return prints;
}

export default function PrintStation() {
  const bridge = getDesktopBridge();
  const session = useStaffSession();
  const printsHere = usePrintsHere(bridge);
  const active = session.status === "ready" && printsHere === true;
  const station = usePrintStation(bridge, active);
  useHaccpAutoPrint(active);
  usePrintSchedules(active);
  useAutomations(active);
  useWorkplaceBeacon(active);
  const [menuOpen, setMenuOpen] = useState(false);
  const [fullscreen, setFullscreen] = useState(null);
  const [actionError, setActionError] = useState(null);

  // "Esci dall'account" in the client's settings window (client ≥ 1.4.0):
  // the web app has no "Esci" button at the till any more.
  useEffect(() => {
    if (typeof bridge.onLogoutRequest !== "function") return;
    return bridge.onLogoutRequest(() => {
      tillLogout().catch((err) => console.error("[till] Logout fallito:", err));
    });
  }, [bridge]);

  const canKeyboard = typeof bridge.toggleKeyboard === "function";
  const canFullscreen = typeof bridge.setFullscreen === "function";
  const canQuit = canCloseTill();

  const openMenu = () => {
    setActionError(null);
    setMenuOpen((open) => !open);
    if (canFullscreen) bridge.setFullscreen().then(setFullscreen).catch(() => {});
  };

  const run = async (fn) => {
    setActionError(null);
    try {
      await fn();
    } catch (err) {
      setActionError((err && err.message) || String(err));
    }
  };

  // The keyboard is for the screen underneath: close the menu first.
  const onKeyboard = () => run(async () => { setMenuOpen(false); await bridge.toggleKeyboard(); });
  const onFullscreen = () => run(async () => setFullscreen(await bridge.setFullscreen(!fullscreen)));
  const onSettings = () => { setMenuOpen(false); bridge.openSettings(); };
  const onQuit = () => { setMenuOpen(false); closeTill(); };

  const menuItem = {
    display: "flex", alignItems: "center", gap: 12, width: "100%", minHeight: 54, padding: "0 16px",
    border: "none", borderTop: "1px solid #eee5d4", background: "#fff", color: "#2b2620",
    fontSize: 16, fontFamily: FONT, textAlign: "left", cursor: "pointer",
  };

  const dot = !active ? "#9a9a9a" : station.phase === "error" ? "#c0392b" : station.phase === "printing" ? "#d68910" : "#2e8b57";
  const label = printsHere === false
    ? "Questo computer non stampa: lo fa la cassa del locale"
    : !active
    ? "Stampante non attiva: serve il login"
    : station.phase === "error"
      ? `Stampante: errore — ${station.lastError}`
      : station.phase === "printing"
        ? "Stampante: stampa in corso"
        : "Stampante: pronta";

  return (
    <>
      <button
        type="button"
        onClick={openMenu}
        aria-label={`${label}. Apri menu cassa`}
        aria-expanded={menuOpen}
        title={label}
        data-print-station-phase={active ? station.phase : "inactive"}
        style={{
          position: "fixed", left: 14, bottom: 14, zIndex: 150, width: 52, height: 52, borderRadius: 26,
          border: "1px solid rgba(0,0,0,0.12)", background: "#fff", boxShadow: "0 4px 14px rgba(0,0,0,0.15)",
          display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer", padding: 0,
        }}
      >
        {/* A gear rather than a printer: the button opens the whole till
            menu (keyboard, fullscreen, settings, close), not just printing.
            The dot still shows the printer's state. */}
        <Settings size={24} color="#333" />
        <span style={{ position: "absolute", top: 8, right: 8, width: 12, height: 12, borderRadius: 6, background: dot, border: "2px solid #fff" }} />
      </button>
      {menuOpen && (
        <>
          <div onClick={() => setMenuOpen(false)} style={{ position: "fixed", inset: 0, zIndex: 151 }} />
          <div role="menu" aria-label="Menu cassa" style={{
            position: "fixed", left: 14, bottom: 76, zIndex: 152, width: 290, maxWidth: "calc(100vw - 28px)",
            background: "#fff", borderRadius: 14, overflow: "hidden", boxShadow: "0 10px 30px rgba(0,0,0,0.22)",
            fontFamily: FONT,
          }}>
            <div style={{ padding: "12px 16px", fontSize: 14, color: station.phase === "error" && active ? "#c0392b" : "#5c554b", lineHeight: 1.4 }}>
              {label}
            </div>
            {canKeyboard && (
              <button type="button" role="menuitem" onClick={onKeyboard} style={menuItem}>
                <Keyboard size={20} /> Tastiera
              </button>
            )}
            {canFullscreen && (
              <button type="button" role="menuitem" onClick={onFullscreen} style={menuItem}>
                {fullscreen ? <><Minimize size={20} /> Esci da schermo intero</> : <><Maximize size={20} /> Schermo intero</>}
              </button>
            )}
            <button type="button" role="menuitem" onClick={onSettings} style={menuItem}>
              <Settings size={20} /> Impostazioni stampante
            </button>
            {canQuit && (
              <button type="button" role="menuitem" onClick={onQuit} style={{ ...menuItem, color: "#b03a2e" }}>
                <Power size={20} /> Chiudi programma
              </button>
            )}
          </div>
        </>
      )}
      {actionError && (
        <div role="alert" style={{
          position: "fixed", left: 76, bottom: 18, zIndex: 150, maxWidth: "min(420px, calc(100vw - 100px))",
          padding: "8px 12px", borderRadius: 10, background: "#c0392b", color: "#fff",
          fontFamily: FONT, fontSize: 14,
        }}>
          {actionError}
        </div>
      )}
      {active && station.phase === "error" && !actionError && (
        <button type="button" onClick={() => bridge.openSettings()} style={{
          position: "fixed", left: 76, bottom: 18, zIndex: 150, maxWidth: "min(420px, calc(100vw - 100px))",
          padding: "8px 12px", borderRadius: 10, border: "none", background: "#c0392b", color: "#fff",
          fontFamily: FONT, fontSize: 14, lineHeight: 1.35, textAlign: "left", cursor: "pointer",
          boxShadow: "0 4px 14px rgba(0,0,0,0.15)",
        }}>
          {station.lastError}
        </button>
      )}
      <UpdateBanner bridge={bridge} />
    </>
  );
}
