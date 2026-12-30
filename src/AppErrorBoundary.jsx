// L'ultima rete: se una schermata non si scarica o si rompe, si legge cosa fare
// invece di restare davanti a una pagina bianca. I piatti non ancora inviati
// sono salvati sul dispositivo (orderDrafts.js): ricaricare non li perde.
import React from "react";
import { FALLBACK_STYLE } from "./shared";
import { mayReload, siteAnswers } from "./lazyScreen";
import { reportError } from "./errorTracking";

export default class AppErrorBoundary extends React.Component {
  state = { failed: false };

  static getDerivedStateFromError() { return { failed: true }; }

  // Prova a rimettersi in piedi da sola: una volta al minuto, e solo se il sito
  // risponde. Se si rompe di nuovo resta il messaggio, e «Ricarica».
  async componentDidCatch(error) {
    reportError("crash", error);
    console.error("[app] Schermata interrotta:", error);
    if (await siteAnswers() && mayReload()) window.location.reload();
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div role="alert" style={{ minHeight: "100vh", boxSizing: "border-box", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 16, padding: 24, textAlign: "center", fontSize: 18, lineHeight: 1.4, ...FALLBACK_STYLE }}>
        <strong style={{ fontSize: 22 }}>La pagina non si è caricata</strong>
        <span>Controlla la connessione e ricarica: quello che hai già salvato non si perde.</span>
        <button type="button" onClick={() => window.location.reload()} style={{ minHeight: 56, padding: "0 28px", border: "none", borderRadius: 12, background: FALLBACK_STYLE.color, color: FALLBACK_STYLE.background, font: "inherit", fontWeight: 700, cursor: "pointer" }}>Ricarica</button>
      </div>
    );
  }
}
