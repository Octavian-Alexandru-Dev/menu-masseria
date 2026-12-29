// Interruttori delle funzioni (feature flag): cosa è acceso sta in
// site.config.js > features, spento se non c'è scritto. Una funzione nuova è
// una voce lì, letta con isOn("nome") di src/features.js. Puro.
//
// `forced` serve per provarle senza accenderle a tutti (VITE_FEATURES quando si
// costruisce l'app): "all", "none" o i nomi separati da virgole. Se c'è, vale al
// posto della configurazione.
export function featureOn(features, key, forced = "") {
  const names = String(forced || "").split(",").map((n) => n.trim()).filter(Boolean);
  if (names.length === 0) return features?.[key] === true;
  return names.includes("all") || names.includes(key);
}

/** L'interruttore dei video della guida, per dispositivo (core/tutorials.js > DEVICES). */
export const GUIDE_FEATURE = { phone: "guidePhone", till: "guideTill" };
