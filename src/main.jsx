import React from "react";
import ReactDOM from "react-dom/client";
import MenuApp from "./MenuApp.jsx";
import AppErrorBoundary from "./AppErrorBoundary.jsx";
import { initDisplayZoom } from "./displayZoom";
import { USE_EMULATOR } from "./firebase-db";
import { inAndroidApp } from "./androidApp";

// The zoom saved on this device (phones/tablets), before the first render.
initDisplayZoom();

// Dev server on the real project (npm run dev:prod): impossible to miss, since
// every table, reservation or dish saved there is real. Not in the build.
if (import.meta.env.DEV && !USE_EMULATOR) {
  const banner = document.createElement("div");
  banner.textContent = "ATTENZIONE: DATI VERI DI PRODUZIONE — per le prove usa «npm run dev»";
  banner.style.cssText = "position:fixed;top:0;left:0;right:0;z-index:99999;padding:3px 8px;background:#b00020;color:#fff;font:700 12px system-ui;text-align:center;pointer-events:none";
  document.body.append(banner);
}

const render = () => ReactDOM.createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <AppErrorBoundary>
      <MenuApp />
    </AppErrorBoundary>
  </React.StrictMode>
);

// Nell'app Android prima si collega il telefono (voce, stampa, tasto
// indietro); se non riesce, la pagina si apre lo stesso.
if (inAndroidApp()) {
  import("./androidWeb").then((m) => m.installAndroidApp())
    .catch((err) => console.error("[app Android] Collegamento non riuscito:", err))
    .then(render);
} else render();
