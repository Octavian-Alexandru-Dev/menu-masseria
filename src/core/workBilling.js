// Dalle ore e dai token al preventivo. Puro. Tariffa e cambio li scrive chi
// sviluppa nell'app (config/workBilling): mai nel codice, che è pubblico.
export const DEFAULT_BILLING = { hourlyRate: 0, euroPerDollar: 0, includeAi: false, shared: true };
const LIMITS = { hourlyRate: 1000, euroPerDollar: 10 };

const number = (text) => { const clean = String(text ?? "").trim().replace(",", "."); return clean === "" ? 0 : Number(clean); };
/** I campi scritti a mano → { value, error }. */
export function buildBilling({ hourlyRate, euroPerDollar, includeAi, shared }) {
  const value = { hourlyRate: number(hourlyRate), euroPerDollar: number(euroPerDollar), includeAi: Boolean(includeAi), shared: Boolean(shared) };
  const wrong = Object.keys(LIMITS).some((key) => !(value[key] >= 0 && value[key] <= LIMITS[key]));
  if (wrong) return { value: null, error: "Scrivi solo numeri, per esempio 25 oppure 0,92." };
  if (value.includeAi && !value.euroPerDollar) return { value: null, error: "Per contare l'intelligenza artificiale scrivi quanto vale un dollaro in euro." };
  return { value, error: null };
}

const cents = (n) => Math.round(n * 100) / 100;
/** { minutes, cost (dollari) } → { work, ai, total } in euro; null senza tariffa. */
export function estimate({ minutes, cost }, billing) {
  const { hourlyRate, euroPerDollar, includeAi } = { ...DEFAULT_BILLING, ...billing };
  if (!hourlyRate) return null;
  const work = cents((minutes / 60) * hourlyRate);
  const ai = includeAi ? cents((cost || 0) * euroPerDollar) : 0;
  return { work, ai, total: cents(work + ai) };
}

const money = (currency) => (n) => new Intl.NumberFormat("it-IT", { style: "currency", currency, useGrouping: "always" }).format(n);
export const euroText = money("EUR");
/** «578 $»: sotto i dieci dollari anche i centesimi. */
export const dollarText = (n) => `${n.toLocaleString("it-IT", { maximumFractionDigits: n < 10 ? 2 : 0, useGrouping: "always" })} $`;
