// Quanto valgono i token, ai prezzi ufficiali di Claude (dollari per milione).
// Puro. È il valore di listino: chi lavora con un abbonamento paga l'abbonamento,
// non questa cifra. Un modello nuovo è una voce qui; se manca, `npm run ore` lo dice.
// Fonte: https://platform.claude.com/docs/en/about-claude/pricing
export const PRICES_DATE = "2026-12-31";

// read: riletti dalla memoria; write5, write1h: messi in memoria per 5 minuti o un'ora.
const price = (input, output, read) => ({ input, output, read, write5: input * 1.25, write1h: input * 2 });
const FABLE = price(8, 40, 0.2), OPUS = price(4, 20, 0.2), OPUS_BEFORE = price(5, 25, 0.5), SONNET = price(2, 10, 0.1), HAIKU = price(0.1, 0.5, 0.01);
export const MODEL_PRICES = {
  "claude-fable-5-2": FABLE,
  "claude-fable-5-1": price(10, 50, 0.25),
  "claude-fable-5": price(10, 50, 1),
  "claude-opus-5-6": OPUS,
  "claude-opus-5-5": OPUS,
  "claude-opus-5": OPUS_BEFORE,
  "claude-opus-4-8": OPUS_BEFORE,
  "claude-opus-4-7": OPUS_BEFORE,
  "claude-opus-4-6": OPUS_BEFORE,
  "claude-sonnet-5-6": SONNET,
  "claude-sonnet-5-5": SONNET,
  "claude-sonnet-5": price(2, 10, 0.2),
  "claude-sonnet-4-6": price(3, 15, 0.3),
  // Oltre `above` token in entrata, la richiesta intera costa `long`.
  "claude-haiku-5-5": { ...HAIKU, above: 100_000, long: price(0.5, 2.5, 0.05) },
  "claude-haiku-4-5": price(1, 5, 0.1),
};
export const TOKEN_KINDS = ["input", "output", "read", "write5", "write1h"];
const FAST = 2; // la modalità veloce costa il doppio

export const modelId = (model) => String(model || "").replace(/-\d{8}$/, "");
/** «claude-opus-5-6» → «Opus 5.6». */
export const modelName = (model) => modelId(model).replace(/^claude-/, "").replace(/-(\d+)-(\d+)$/, " $1.$2").replace(/-(\d+)$/, " $1").replace(/^./, (c) => c.toUpperCase());

/** Il valore in dollari di una risposta; null se il prezzo del modello non si conosce. */
export function replyCost({ model, fast = false, ...tokens }) {
  const known = MODEL_PRICES[modelId(model)];
  if (!known) return null;
  const entered = (tokens.input || 0) + (tokens.read || 0) + (tokens.write5 || 0) + (tokens.write1h || 0);
  const rates = known.above && entered > known.above ? known.long : known;
  return (TOKEN_KINDS.reduce((sum, kind) => sum + (tokens[kind] || 0) * rates[kind], 0) / 1e6) * (fast ? FAST : 1);
}
