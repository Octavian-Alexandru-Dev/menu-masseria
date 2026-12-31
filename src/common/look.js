// L'aspetto comune di Sala, HACCP e assistente: carattere, misure e barre. Qui
// una volta sola; ogni app mette solo i suoi colori, con le variabili --ui-*
// (uiColors), così vale anche con un altro tema o con lo scuro.
//
// Regola dei colori: il terracotta dice «sei qui» (barra delle aree, sezione
// aperta); il pulsante principale è nel colore pieno del tema.
export const FONT = "Roboto, system-ui, -apple-system, 'Segoe UI', sans-serif";
export const ACCENT = "#A14A22"; // sul bianco 6:1: si legge anche come testo
export const TOP_BAR_HEIGHT = 60;
export const BOTTOM_BAR_HEIGHT = 68;

/** I colori di un'app per i pezzi comuni. */
export const uiColors = ({ accent, primary, onPrimary, ink, soft, line, card }) => ({
  "--ui-accent": accent, "--ui-primary": primary, "--ui-on-primary": onPrimary,
  "--ui-ink": ink, "--ui-soft": soft, "--ui-line": line, "--ui-card": card,
});

const HERE = "color-mix(in srgb, var(--ui-accent, #A14A22) 14%, var(--ui-card, #FFFFFF))";

// Le misure con 100vw servono con lo zoom del telefono al massimo: al 150% uno
// schermo da 393px è largo 262, e le etichette devono restare tutte.
export const COMMON_CSS = `
.ui-top, .ui-bottom { background: var(--ui-card, #FFFFFF); color: var(--ui-ink, #1A1A1A); font-family: ${FONT}; }
.ui-top { position: sticky; top: 0; z-index: 40; border-bottom: 1px solid var(--ui-line, #E4DFD8); padding: env(safe-area-inset-top) clamp(0px, calc((100vw - 262px) / 6), 8px) 0; }
.ui-top-row { height: ${TOP_BAR_HEIGHT}px; display: flex; align-items: center; gap: 2px; }
.ui-title { flex: 1; min-width: 0; padding: 0 12px; }
.ui-title h1 { margin: 0; font: 700 20px/1.2 ${FONT}; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.ui-title p { margin: 0; font-size: 13px; line-height: 1.3; color: var(--ui-soft, #5F5A54); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.ui-top-end { display: flex; align-items: center; margin-left: auto; flex-shrink: 0; }
@media (max-width: 640px) {
  .ui-title.ui-title-aside { position: absolute; width: 1px; height: 1px; padding: 0; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
}

area-bar { display: block; min-width: 0; flex-shrink: 0; font-family: ${FONT}; }
area-bar nav { display: inline-flex; padding: 2px; border: 1px solid var(--ui-line, #E4DFD8); border-radius: 16px; }
area-bar a { box-sizing: border-box; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 2px; min-width: clamp(48px, calc(100vw - 280px), 60px); height: 48px; padding: 0 clamp(1px, calc((100vw - 262px) / 12), 8px); border-radius: 13px; color: var(--ui-soft, #5F5A54); font-size: 12px; font-weight: 600; line-height: 1.2; letter-spacing: -.1px; text-decoration: none; white-space: nowrap; transition: background .18s, color .18s; -webkit-tap-highlight-color: transparent; }
area-bar a[aria-current] { background: #F1E4DE; background: ${HERE}; color: var(--ui-ink, #1A1A1A); font-weight: 700; }
area-bar a[aria-current] svg { color: var(--ui-accent, #A14A22); }
area-bar a:focus-visible, .ui-bar-button:focus-visible, .ui-section:focus-visible, .ui-back:focus-visible { outline: 3px solid var(--ui-accent, #A14A22); outline-offset: 1px; }
area-bar svg { display: block; }
@media (max-width: 330px) { area-bar a { font-size: 11px; letter-spacing: -.4px; } }

.ui-bar-button { position: relative; box-sizing: border-box; min-width: clamp(48px, calc(100vw - 280px), 58px); min-height: 48px; padding: 2px clamp(0px, calc((100vw - 290px) / 4), 6px); border: 0; border-radius: 12px; background: none; color: var(--ui-soft, #5F5A54); font: 600 12px/1.2 ${FONT}; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 2px; text-decoration: none; cursor: pointer; flex-shrink: 0; }
.ui-bar-button[aria-current] { color: var(--ui-ink, #1A1A1A); }
.ui-bar-button[aria-current] svg { color: var(--ui-accent, #A14A22); }
.ui-badge { position: absolute; min-width: 20px; height: 20px; padding: 0 5px; box-sizing: border-box; border-radius: 10px; display: grid; place-items: center; background: var(--ui-primary, #1A1A1A); color: var(--ui-on-primary, #FFFFFF); font: 700 12px/1 ${FONT}; }

.ui-back { display: inline-flex; align-items: center; gap: 8px; min-height: 48px; padding: 0 16px 0 10px; border: 1.5px solid var(--ui-line, #E4DFD8); border-radius: 12px; background: var(--ui-card, #FFFFFF); color: var(--ui-ink, #1A1A1A); font: 600 16px/1.2 ${FONT}; cursor: pointer; flex-shrink: 0; }

.ui-bottom { position: fixed; left: 0; right: 0; bottom: 0; z-index: 40; border-top: 1px solid var(--ui-line, #E4DFD8); padding-bottom: env(safe-area-inset-bottom); }
.ui-sections { display: grid; height: ${BOTTOM_BAR_HEIGHT}px; max-width: 640px; margin: 0 auto; }
.ui-section { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 3px; min-width: 0; padding: 6px 0; border: 0; background: none; color: var(--ui-soft, #5F5A54); font: 500 12px/1.2 ${FONT}; letter-spacing: -.1px; cursor: pointer; -webkit-tap-highlight-color: transparent; }
.ui-section .ui-pill { position: relative; width: min(60px, 100%); height: 32px; border-radius: 16px; display: grid; place-items: center; transition: background .15s; }
.ui-section .ui-label { max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ui-section[aria-current] { color: var(--ui-ink, #1A1A1A); font-weight: 700; }
.ui-section[aria-current] .ui-pill { background: #F1E4DE; background: ${HERE}; color: var(--ui-accent, #A14A22); }
.ui-many .ui-section { font-size: 11.5px; letter-spacing: -.3px; }
.ui-section .ui-badge { top: -4px; right: 6px; border: 2px solid var(--ui-card, #FFFFFF); }

/* Da un'area all'altra (areaMotion.js): si muove ciò che sta sotto la barra in
   alto. Con «left» e non «transform», che sposterebbe i pulsanti fissi. */
[data-area-leave] .ui-top ~ *:not(.ui-bottom), [data-area-leave] .ui-sections { animation: ui-out .14s ease-in both; }
[data-area-enter] .ui-top ~ *:not(.ui-bottom), [data-area-enter] .ui-sections { animation: ui-in .28s cubic-bezier(.2, .8, .3, 1) backwards; }
[data-area-leave] .ui-slide, [data-area-enter] .ui-slide { position: relative; left: 0; }
[data-area-leave] .ui-top ~ .ui-slide { animation-name: ui-out, ui-slide-out; }
[data-area-enter] .ui-top ~ .ui-slide { animation-name: ui-in, ui-slide-in; }
[data-area-leave=next], [data-area-enter=back] { --ui-from: -48px; }
[data-area-leave=back], [data-area-enter=next] { --ui-from: 48px; }
[data-area-leave], [data-area-enter] { overflow-x: clip; }
@keyframes ui-out { to { opacity: 0; } }
@keyframes ui-in { from { opacity: 0; } }
@keyframes ui-slide-out { to { left: var(--ui-from); } }
@keyframes ui-slide-in { from { left: var(--ui-from); } }

.ui-note { position: fixed; left: 50%; bottom: calc(${BOTTOM_BAR_HEIGHT + 20}px + env(safe-area-inset-bottom)); z-index: 60; box-sizing: border-box; width: max-content; max-width: calc(100vw - 32px); translate: -50% 0; padding: 14px 18px; border-radius: 14px; background: #1A1A1A; color: #FFFFFF; font: 600 16px/1.35 ${FONT}; box-shadow: 0 8px 28px rgba(0, 0, 0, .3); }

@media (prefers-reduced-motion: reduce) { .ui-section .ui-pill, area-bar a { transition: none; } }
@media print { .ui-top, .ui-bottom, area-bar { display: none !important; } }
`;

/** Mette lo stile nella pagina, una volta sola. */
export function applyCommonStyle() {
  if (typeof document === "undefined" || document.getElementById("ui-common")) return;
  const style = document.createElement("style");
  style.id = "ui-common";
  style.textContent = COMMON_CSS;
  document.head.append(style);
}
