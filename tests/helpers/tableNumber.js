// Numeri di tavolo mai usati da un altro test nello stesso momento: ogni worker
// di Playwright ha i suoi cento, presi in ordine. A caso no: la pulizia di fine
// test cancella le comande per numero, e due worker con lo stesso numero si
// cancellerebbero il tavolo a vicenda.
const worker = Number(process.env.TEST_PARALLEL_INDEX || 0);
let used = 0;
export const freshTableNumber = () => 10000 + worker * 100 + (used++ % 100);
