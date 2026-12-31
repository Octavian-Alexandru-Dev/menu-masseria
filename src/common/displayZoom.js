// Zoom di tutta l'interfaccia, solo su questo dispositivo (localStorage):
// resta dopo un ricaricamento e alla sessione successiva.
//
// - Telefoni e tablet (puntatore "coarse"): come lo zoom del browser. Il meta
//   viewport riceve una larghezza più stretta (zoom > 1) o più larga (< 1)
//   scalata a tutto schermo: la pagina si ridispone (media query, barre fisse,
//   100dvh), non è un'immagine ingrandita.
// - Computer (il meta viewport lì non conta): `zoom` CSS sulla radice, se
//   l'app lo vuole. Le unità vh/dvh lì si ingrandiscono con la pagina: chi
//   occupa l'altezza dello schermo usa FULL_HEIGHT.
// In stampa lo zoom non vale (regola @media print di chi lo usa).
export const ZOOM_LEVELS = [0.8, 0.9, 1, 1.1, 1.25, 1.5];
export const DEFAULT_ZOOM = 1;
export const FULL_HEIGHT = "calc(100vh / var(--zoom, 1))";

let place = { key: "zoom", oldKeys: [], computer: true };
let current = DEFAULT_ZOOM;
let baseViewport = null;
const listeners = new Set();

export const zoomLabel = (zoom) => `${Math.round(zoom * 100)}%`;

const touchDevice = () => typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia("(pointer: coarse)").matches;
export const zoomSupported = () => place.computer || touchDevice();

export function getSavedZoom() {
  try {
    const saved = [place.key, ...place.oldKeys].map((key) => localStorage.getItem(key)).find((v) => v !== null);
    const value = parseFloat(saved);
    return ZOOM_LEVELS.includes(value) ? value : DEFAULT_ZOOM;
  } catch {
    return DEFAULT_ZOOM; // memoria non disponibile (navigazione privata…)
  }
}

export function saveZoom(zoom) {
  try {
    place.oldKeys.forEach((key) => localStorage.removeItem(key));
    if (zoom === DEFAULT_ZOOM) localStorage.removeItem(place.key);
    else localStorage.setItem(place.key, String(zoom));
  } catch { /* lo zoom dura finché la pagina resta aperta */ }
}

// Larghezza dello schermo in px CSS al 100%, nell'orientamento attuale
// (iOS dà sempre screen.width del verticale).
function deviceWidth() {
  const { width, height } = window.screen;
  const type = window.screen.orientation?.type;
  const portrait = type ? type.startsWith("portrait") : window.matchMedia("(orientation: portrait)").matches;
  return portrait ? Math.min(width, height) : Math.max(width, height);
}

function writeViewport(zoom) {
  let meta = document.querySelector('meta[name="viewport"]');
  if (!meta) {
    meta = document.createElement("meta");
    meta.setAttribute("name", "viewport");
    document.head.appendChild(meta);
  }
  if (baseViewport === null) baseViewport = meta.getAttribute("content") || "width=device-width, initial-scale=1";
  // Si tengono le altre voci (es. viewport-fit=cover), si cambiano larghezza e scala.
  const others = baseViewport.split(",").map((p) => p.trim()).filter((p) => p && !/^(width|initial-scale)\s*=/.test(p));
  const content = zoom === DEFAULT_ZOOM ? baseViewport : [`width=${Math.round(deviceWidth() / zoom)}`, `initial-scale=${zoom}`, ...others].join(", ");
  if (meta.getAttribute("content") !== content) meta.setAttribute("content", content);
}

function paint() {
  const root = document.documentElement;
  const touch = touchDevice();
  const page = touch || !place.computer ? DEFAULT_ZOOM : current;
  if (touch) writeViewport(current);
  else if (baseViewport !== null) writeViewport(DEFAULT_ZOOM);
  if (page === DEFAULT_ZOOM) root.style.removeProperty("zoom"); else root.style.zoom = String(page);
  root.style.setProperty("--zoom", String(page));
}

// Applica uno zoom subito (anteprima), senza salvarlo.
export function applyZoom(zoom) {
  current = ZOOM_LEVELS.includes(zoom) ? zoom : DEFAULT_ZOOM;
  if (typeof document !== "undefined") paint();
  listeners.forEach((l) => l(current));
}

export function currentZoom() {
  return current;
}

export function onZoomChange(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/**
 * All'avvio, prima del primo disegno: lo zoom salvato, e la larghezza
 * ricalcolata quando si gira il dispositivo. key: dove si ricorda, la stessa
 * per tutte le aree · oldKeys: dove stava prima · computer: false se al
 * computer basta lo zoom del browser.
 */
export function initDisplayZoom(key, { oldKeys = [], computer = true } = {}) {
  if (typeof document === "undefined") return;
  place = { key, oldKeys, computer };
  applyZoom(getSavedZoom());
  const refresh = () => { if (current !== DEFAULT_ZOOM) paint(); };
  window.screen.orientation?.addEventListener?.("change", refresh);
  window.addEventListener("orientationchange", refresh);
}
