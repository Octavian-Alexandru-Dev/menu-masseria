// Voce definitiva (docs/tutorial.md, «La voce definitiva»), primo passo:
//   node demo/voice/prompts.js [id,id]   testo da far leggere a ElevenLabs, un video per volta
//   node demo/voice/prompts.js --json    battute per split.py
import { SCRIPTS } from "../tutorials/scripts.js";
import { TUTORIALS } from "../../src/core/tutorials.js";

const arg = process.argv[2];
const steps = (id) => SCRIPTS[id].steps.phone;

if (arg === "--json") {
  console.log(JSON.stringify(Object.fromEntries(TUTORIALS.map((v) => [v.id, steps(v.id).map((s) => s.say)]))));
} else {
  const ids = arg ? arg.split(",") : TUTORIALS.map((v) => v.id);
  for (const id of ids) {
    // tra una domanda e la risposta serve un attimo; a fine paragrafo il respiro è lungo
    const text = steps(id).map((s) => s.say.replace(/\? (?=\S)/g, "? [short pause] ") + (s.last ? "\n\n" : " ")).join("");
    console.log(`## ${id}\n[warmly] [calm, unhurried] ${text.trim()}\n`);
  }
}
