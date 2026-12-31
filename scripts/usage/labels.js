// I nomi dei pulsanti, presi dal codice delle schermate: sono gli unici testi
// che la raccolta dei tocchi (src/usageTracking.js) può scrivere. Ciò che nel
// codice non c'è (un cliente, un piatto, un tavolo) non può finirci dentro.
const TEXTS = [
  />\s*([^<>{}\n;=]{2,40}?)\s*</g,
  /(?:label|aria-label|title|name|backLabel)(?:=|: )\{?"([^"\n]{2,45})"/g,
  /\? "([A-ZÈ][^"\n]{2,40})" : "/g,
  /" : "([A-ZÈ][^"\n]{2,40})"/g,
];
// `Aumenta quantità di ${piatto}` → solo la parte scritta nel codice.
const HEADS = /(?:label|aria-label|title)(?:=|: )\{?`([^`$]{3,40}?)\s*\$\{/g;
const clean = (s) => s.replace(/[:,«·\s]+$/, "").trim();
const isLabel = (s) => /^[A-ZÈ]/.test(s);

const sorted = (set) => [...set].filter(isLabel).sort();

/** sources: i testi dei file .jsx → { labels, heads } */
export function labelsIn(sources) {
  const labels = new Set();
  const heads = new Set();
  for (const s of sources) {
    for (const re of TEXTS) for (const [, text] of s.matchAll(re)) labels.add(clean(text));
    for (const [, text] of s.matchAll(HEADS)) heads.add(clean(text));
  }
  return { labels: sorted(labels), heads: sorted(heads) };
}
