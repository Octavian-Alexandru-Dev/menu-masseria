// Voce definitiva (docs/tutorial.md, «La voce definitiva»), primo passo:
//   node demo/voice/prompts.js [id,id]   testo da far leggere a ElevenLabs, un video per volta
//   node demo/voice/prompts.js id:3,4    solo le scene 3 e 4 (docs/tutorial.md, «Rifare solo un pezzo»)
//   node demo/voice/prompts.js till/id:3,4    lo stesso, dal copione della cassa
//   node demo/voice/prompts.js --json [id:3,4]    battute per split.py
import { SCRIPTS } from "../tutorials/scripts.js";
import { scenesOf } from "../tutorials/patch.js";
import { TUTORIALS } from "../../src/core/tutorials.js";

const arg = process.argv[2];
const asked = process.argv.slice(2).find((a) => a.includes(":")) || ":";
const device = asked.startsWith("till/") ? "till" : "phone";
const [pick, scenes] = asked.replace(/^(till|phone)\//, "").split(":");
const steps = (id) => {
  const all = SCRIPTS[id].steps[device];
  return id === pick ? scenesOf(all).filter((_, n) => scenes.split(",").includes(String(n + 1))).flat().map((i) => all[i]) : all;
};

if (arg === "--json") {
  console.log(JSON.stringify(Object.fromEntries(TUTORIALS.map((v) => [v.id, steps(v.id).map((s) => s.say)]))));
} else {
  const ids = pick ? [pick] : arg ? arg.split(",") : TUTORIALS.map((v) => v.id);
  for (const id of ids) {
    // tra una domanda e la risposta serve un attimo; a fine paragrafo il respiro è lungo
    const text = steps(id).map((s) => s.say.replace(/\? (?=\S)/g, "? [short pause] ") + (s.last ? "\n\n" : " ")).join("");
    console.log(`## ${id}\n[warmly] [calm, unhurried] ${text.trim()}\n`);
  }
}
