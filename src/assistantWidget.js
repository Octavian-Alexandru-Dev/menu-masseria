// Assistente a comparsa nell'area staff: pulsante fisso in basso a destra,
// chat in un riquadro (a schermo intero sul telefono). Pulsante, riquadro e
// chat sono tutti nel bot (repo Automation-BOT, public/widget.js, vedi
// docs/widget.md lì): qui solo il caricamento e l'accesso, così una modifica
// all'assistente arriva qui senza toccare questo repo. L'HACCP ha lo stesso
// collegamento (src/ui/assistantWidget.js) con app: "haccp".
//
// Accesso: il widget chiede il token a getIdToken (lo stesso utente Firebase
// dell'area staff), niente secondo login. Se il bot non risponde (offline) il
// pulsante semplicemente non c'è: "Assistente" nella barra in alto resta un
// collegamento all'assistente a schermo intero.
import { useEffect, useRef } from "react";
import { ASSISTANT_URL, assistantLink } from "./assistantLink";
import { openApp } from "./appAccess";

// VITE_ASSISTANT_WIDGET_URL lo cambia (i test E2E lo puntano a un indirizzo
// spento e lo simulano dove serve); vuoto = niente widget.
export const ASSISTANT_WIDGET_URL = import.meta.env?.VITE_ASSISTANT_WIDGET_URL ?? new URL("widget.js", ASSISTANT_URL).href;

let loading = null;

export function loadAssistantWidget() {
  if (typeof window === "undefined" || !ASSISTANT_WIDGET_URL) return Promise.resolve(null);
  if (window.Assistente) return Promise.resolve(window.Assistente);
  loading ||= new Promise((resolve) => {
    const script = document.createElement("script");
    script.src = ASSISTANT_WIDGET_URL;
    script.async = true;
    script.onload = () => resolve(window.Assistente || null);
    // Si riprova al prossimo accesso (o al prossimo avvio dell'app).
    script.onerror = () => { loading = null; script.remove(); resolve(null); };
    document.head.append(script);
  });
  return loading;
}

// "Assistente" nella barra in alto: apre il riquadro se c'è, altrimenti il
// collegamento (href) porta all'assistente a schermo intero.
export function openAssistant(event) {
  const widget = typeof window !== "undefined" ? window.Assistente : null;
  if (!widget?.mounted?.()) return;
  event?.preventDefault();
  widget.open();
}

/** Come sopra, da un'azione che non è un collegamento (es. un comando a voce non capito). */
export function askAssistant(email) {
  if (window.Assistente?.mounted?.()) window.Assistente.open();
  else openApp("assistente", assistantLink(email));
}

// Tema scuro (Notte di Cirò): sfondo poco luminoso.
function isDark(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex || "");
  if (!m) return false;
  const n = parseInt(m[1], 16);
  return (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) < 128;
}

// user: utente Firebase della sessione; t: tema del menù (THEMES in
// shared.jsx); bottom: px dal fondo; hidden: niente pulsante (schermate con
// una barra d'azione in basso a tutta larghezza).
export function useAssistantWidget({ user, t, bottom, hidden = false }) {
  const look = { accento: t.primary, accentoTesto: t.bg, tema: isDark(t.bg) ? "dark" : "light" };
  const uid = user?.uid;
  // Com'è lo schermo adesso: widget.js può arrivare quando si è già dentro un tavolo.
  const current = useRef(null);
  current.current = { basso: bottom, nascosto: hidden, ...look };

  useEffect(() => {
    if (!user) return undefined;
    let cancelled = false;
    loadAssistantWidget().then((widget) => {
      if (cancelled || !widget) return;
      widget.mount({ app: "menu", getIdToken: () => user.getIdToken(), ...current.current });
    });
    return () => {
      cancelled = true;
      window.Assistente?.unmount();
    };
    // Si rimonta solo per un altro utente: posizione, tema e visibilità con update().
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [uid]);

  useEffect(() => {
    if (window.Assistente?.mounted?.()) window.Assistente.update({ basso: bottom, nascosto: hidden, ...look });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bottom, hidden, look.accento, look.accentoTesto, look.tema]);
}
