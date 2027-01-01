// Su quale versione e quale dispositivo gira l'app: accompagna segnalazioni ed
// errori. La versione la scrive vite.config.js al momento della pubblicazione.
import { androidVersion } from "./common/androidApp";
import { ECOSYSTEM_VERSION } from "./common/changelog.js";
import { getDesktopBridge } from "./desktop";
import { USE_EMULATOR } from "./firebase-db";

const BUILD = import.meta.env.VITE_APP_VERSION || "sconosciuta";
const RELEASE = `v${ECOSYSTEM_VERSION} (${BUILD})`;
/** Ambiente: gli errori di prova non si confondono con quelli veri. */
export const APP_VERSION = USE_EMULATOR ? `${RELEASE} (prova)` : RELEASE;

const SYSTEMS = [[/iPhone|iPad/, "iPhone/iPad"], [/Android/, "Android"], [/Windows/, "Windows"], [/Mac OS X/, "Mac"]];
const BROWSERS = [[/Edg\//, "Edge"], [/CriOS|Chrome\//, "Chrome"], [/FxiOS|Firefox\//, "Firefox"], [/Safari\//, "Safari"]];
const find = (list, ua) => list.find(([re]) => re.test(ua))?.[1] || "altro";

export function deviceName() {
  const ua = typeof navigator === "undefined" ? "" : navigator.userAgent;
  if (androidVersion() !== null) return `App Android ${androidVersion()}`.trim();
  return getDesktopBridge() ? "Cassa" : `${find(SYSTEMS, ua)} · ${find(BROWSERS, ua)}`;
}
/** La sezione aperta (?sezione=…), senza altro dell'indirizzo. */
export const currentScreen = () => new URLSearchParams(window.location.search).get("sezione") || (window.location.pathname.startsWith("/prenotazioni") ? "reservations" : "waiter");
