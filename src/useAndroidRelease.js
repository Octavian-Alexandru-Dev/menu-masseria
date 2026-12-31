// L'ultima versione dell'app Android pubblicata (GitHub, release fissa: vedi
// docs/app-android.md). Si chiede solo su un telefono Android e al più ogni
// sei ore; senza rete non si propone niente e si riprova la volta dopo.
import { useEffect, useState } from "react";
import site from "../site.config.js";
import { androidOffer, isAndroid, releaseInfo, releaseUrl } from "./core/androidApp.js";
import { androidVersion } from "./common/androidApp";
import { getDesktopBridge } from "./desktop";

// VITE_ANDROID_RELEASE_URL lo cambia: nei test è un indirizzo spento.
const RELEASE_URL = import.meta.env?.VITE_ANDROID_RELEASE_URL || releaseUrl(site.androidApp);
const KEY = "mdp.androidRelease";
const FRESH_MS = 6 * 60 * 60_000;

function saved() {
  try {
    const { at, release } = JSON.parse(localStorage.getItem(KEY));
    const age = Date.now() - at;
    return age >= 0 && age < FRESH_MS ? release : null;
  } catch { return null; }
}

async function lastRelease() {
  const known = saved();
  if (known) return known;
  const res = await fetch(RELEASE_URL, { headers: { Accept: "application/vnd.github+json" } });
  if (res.status === 404) return null; // non ancora pubblicata
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const release = releaseInfo(await res.json(), site.androidApp.fileName);
  try { if (release) localStorage.setItem(KEY, JSON.stringify({ at: Date.now(), release })); } catch { /* si richiede la prossima volta */ }
  return release;
}

/** → { kind: "install" | "update", version, url } o null: cosa proporre su questo telefono. */
export function useAndroidRelease() {
  const [release, setRelease] = useState(null);
  const possible = isAndroid(navigator.userAgent) && !getDesktopBridge();
  useEffect(() => {
    if (!possible) return undefined;
    let left = false;
    lastRelease().then((r) => { if (!left) setRelease(r); }, (err) => console.warn("[app Android] Versione non letta:", err?.message || err));
    return () => { left = true; };
  }, [possible]);
  const kind = androidOffer({ userAgent: navigator.userAgent, installed: androidVersion(), release });
  return kind && { kind, ...release };
}
