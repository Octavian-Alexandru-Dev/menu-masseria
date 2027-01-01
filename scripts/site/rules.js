// Regole pure per pubblicare menù e HACCP allo stesso indirizzo (build-site.js).
export const HACCP_BASE = "/haccp/";

/** Le intestazioni che l'HACCP vuole sul suo sito, spostate sotto /haccp/ (e /haccp senza barra finale). */
export function headersInside(headers, base = HACCP_BASE) {
  const bare = base.replace(/\/$/, "");
  const out = [];
  for (const h of headers) {
    const clean = h.source.replace(/^\//, "");
    if (clean === "**") out.push({ ...h, source: bare });
    out.push({ ...h, source: `${base}${clean}` });
  }
  return out;
}

/** firebase.json del menù con le regole dell'HACCP: prima quelle del menù, se ne ha. */
export function withHaccpHeaders(menuConfig, haccpConfig) {
  const bare = HACCP_BASE.replace(/\/$/, "");
  const own = (menuConfig.hosting.headers || []).filter((h) => !h.source.startsWith(HACCP_BASE) && h.source !== bare);
  return { ...menuConfig, hosting: { ...menuConfig.hosting, headers: [...own, ...headersInside(haccpConfig.hosting.headers || [])] } };
}

/**
 * Le variabili per la build dell'HACCP: le sue (HACCP_VITE_…) diventano VITE_…,
 * quelle del menù non passano, o prenderebbe le impostazioni di un'altra app.
 */
export function haccpEnv(env) {
  const own = Object.entries(env).filter(([k]) => k.startsWith("HACCP_VITE_")).map(([k, v]) => [k.slice("HACCP_".length), v]);
  const rest = Object.entries(env).filter(([k]) => !k.startsWith("VITE_") && !k.startsWith("HACCP_VITE_"));
  return Object.fromEntries([...rest, ...own]);
}

/** Cosa non va nella cartella pubblicata; [] se è tutto a posto. */
export function siteProblems({ menuHtml, menuWorker, haccpHtml, haccpWorker }) {
  const out = [];
  if (!menuHtml) out.push("manca la pagina del menù");
  else if (!/ASSETS = \["\/assets\//.test(menuWorker)) out.push("il menù non si aprirebbe senza rete");
  if (!haccpHtml) out.push("manca l'HACCP");
  else if (!/src="\/haccp\/assets\//.test(haccpHtml)) out.push("l'HACCP cerca i suoi file fuori da /haccp/");
  if (haccpHtml && !haccpWorker?.includes("/haccp/assets/")) out.push("l'HACCP non si aprirebbe senza rete");
  return out;
}
