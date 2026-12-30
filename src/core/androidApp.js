// L'app Android del personale (android/, docs/app-android.md): quale versione
// c'è da scaricare e se quella sul telefono è vecchia. Puro.

/** «App Android 1.0.12» → [1, 0, 12]; null se non c'è una versione. */
export function versionParts(text) {
  const found = /(\d+)\.(\d+)\.(\d+)/.exec(text || "");
  return found ? found.slice(1).map(Number) : null;
}

/** Una versione che non si legge non è né vecchia né nuova. */
export function isNewer(latest, current) {
  const [a, b] = [versionParts(latest), versionParts(current)];
  if (!a || !b) return false;
  const i = a.findIndex((n, k) => n !== b[k]);
  return i !== -1 && a[i] > b[i];
}

export const isAndroid = (userAgent) => /\bAndroid\b/.test(userAgent || "");

/** Dove chiedere la release fissa dell'app (API pubblica di GitHub). */
export const releaseUrl = ({ repo, releaseTag }) => `https://api.github.com/repos/${repo}/releases/tags/${releaseTag}`;

/** La pagina della release di GitHub (API) → { version, url }, o null se manca il file da installare. */
export function releaseInfo(release, fileName) {
  const version = versionParts(release?.name)?.join(".");
  const url = release?.assets?.find((a) => a.name === fileName && a.state !== "starter")?.browser_download_url;
  return version && url ? { version, url } : null;
}

/** Cosa proporre nel Profilo: "install", "update" o null. installed: la versione dell'app, se si è dentro. */
export function androidOffer({ userAgent, installed, release }) {
  if (!release || !isAndroid(userAgent)) return null;
  if (installed === null) return "install";
  return isNewer(release.version, installed) ? "update" : null;
}

const OPEN = "Tocca il file scaricato e premi «Installa»";
export const ANDROID_STEPS = {
  install: [
    "Premi «Scarica l'app» e aspetta che finisca",
    `${OPEN}. Se il telefono chiede di consentire le app da questa fonte, consentilo`,
    "Apri l'app ed entra con il tuo solito nome e password",
  ],
  update: [
    "Premi «Scarica l'aggiornamento» e aspetta che finisca",
    `${OPEN} o «Aggiorna»`,
    "Riapri l'app: resti dentro con il tuo account",
  ],
};
