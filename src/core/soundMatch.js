// Nomi che suonano uguali: il telefono scrive a orecchio («caccio e pepe»,
// «una induia», «due di avola»). Qui si confronta il suono, non le lettere, e
// si dice quanto si è sicuri: un nome solo e vicino vale, due vicini o uno
// lontano si chiedono, il resto non è un nome. Puro.
import { fold } from "./text.js";

export const SURE = 0.84;
export const MAYBE = 0.68;
const MARGIN = 0.08; // quanto il primo deve staccare il secondo per non chiedere
const SHORTEST = 5; // suoni: sotto, le parole si somigliano tutte

/** Il suono di una parola o di una frase, in italiano: senza doppie, h mute e spazi. */
export function soundKey(text) {
  return fold(text).replace(/[^a-z0-9]+/g, " ").trim().split(" ").join("")
    .replace(/ch(?=[ei])/g, "k").replace(/gh(?=[ei])/g, "G").replace(/c(?=[ei])/g, "C").replace(/g(?=[ei])/g, "J")
    .replace(/gli/g, "li").replace(/gn/g, "N").replace(/sC/g, "S")
    .replace(/ck|qu|[cqk]/g, "k").replace(/[gG]/g, "g").replace(/h/g, "").replace(/[yj]/g, "i").replace(/w/g, "v").replace(/x/g, "s")
    .replace(/(.)\1+/g, "$1");
}

function distance(a, b) {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i += 1) {
    const next = [i];
    for (let j = 1; j <= b.length; j += 1) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    row = next;
  }
  return row[b.length];
}

/** Da 0 a 1. */
export function soundsLike(a, b) {
  const longest = Math.max(a.length, b.length);
  return longest === 0 ? 0 : 1 - distance(a, b) / longest;
}

const wordsOf = (text) => fold(text).replace(/[^a-z0-9]+/g, " ").trim().split(" ");

// «Vino bianco della casa» non è «Vino rosso della casa»: una parola del tutto
// diversa fa un altro piatto, anche se il resto è uguale.
const SAME_WORD = 0.5;
const otherWord = (said, sounds) => said.length === sounds.length && said.some((w, i) => soundsLike(w, sounds[i]) < SAME_WORD);

// Un nome intero o un suo pezzo di parole vicine («cacio e pepe» in «Tonnarelli cacio e pepe»).
function keysOf(name) {
  const words = wordsOf(name);
  const keys = new Map();
  for (let from = 0; from < words.length; from += 1) {
    for (let to = from + 1; to <= words.length; to += 1) {
      const part = words.slice(from, to);
      const key = soundKey(part.join(" "));
      if (key.length >= SHORTEST) keys.set(key, part.map(soundKey));
    }
  }
  return [...keys].map(([key, sounds]) => ({ key, sounds }));
}

/** names: [testo] → l'elenco pronto per closestNames. */
export const soundIndex = (names) => names.map(keysOf);

/** → { sure: posizione | null, maybe: [posizioni, la più vicina prima], score } */
export function closestNames(text, index) {
  const key = soundKey(text);
  if (key.length < SHORTEST) return { sure: null, maybe: [], score: 0 };
  const said = wordsOf(text).map(soundKey);
  const scoreOf = (k) => Math.min(soundsLike(key, k.key), otherWord(said, k.sounds) ? MAYBE : 1);
  const near = index
    .map((keys, at) => ({ at, score: Math.max(0, ...keys.map(scoreOf)) }))
    .filter((x) => x.score >= MAYBE)
    .sort((a, b) => b.score - a.score);
  if (near.length === 0) return { sure: null, maybe: [], score: 0 };
  const alone = near.filter((x) => x.score > near[0].score - MARGIN);
  return { sure: near[0].score >= SURE && alone.length === 1 ? near[0].at : null, maybe: alone.slice(0, 6).map((x) => x.at), score: near[0].score };
}
