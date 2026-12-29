// Finto riconoscimento della voce (window.SpeechRecognition): say(page, frase)
// tiene premuto il pulsante, "dice" la frase e lo lascia.
import { expect } from "@playwright/test";

export async function installSpeechMock(page) {
  await page.addInitScript(() => {
    globalThis.SpeechRecognition = class {
      start() { globalThis.__speech = this; globalThis.__speechStarts = (globalThis.__speechStarts || 0) + 1; }
      stop() { setTimeout(() => this.onend?.(), 0); }
      abort() { setTimeout(() => this.onend?.(), 0); }
    };
    globalThis.__hear = (text, isFinal = true) => globalThis.__speech.onresult({ results: [Object.assign([{ transcript: text }], { isFinal })] });
    globalThis.__speechError = (error) => { globalThis.__speech.onerror({ error }); globalThis.__speech.onend(); };
  });
}

export async function removeSpeech(page) {
  await page.addInitScript(() => { delete globalThis.SpeechRecognition; delete globalThis.webkitSpeechRecognition; });
}

export const talkButton = (page) => page.getByRole("button", { name: "Parla: tieni premuto" });
export const voiceCard = (page) => page.getByLabel("Comando a voce");

export async function say(page, text) {
  const button = talkButton(page);
  await button.dispatchEvent("pointerdown", { pointerId: 1, button: 0, isPrimary: true });
  const listening = page.getByRole("button", { name: "Ti ascolto: lascia per finire" });
  await expect(listening).toBeVisible();
  await page.evaluate((t) => globalThis.__hear(t), text);
  // Un tocco veloce finisce da solo alla prima frase; una pressione quando si lascia.
  await listening.dispatchEvent("pointerup", { pointerId: 1, button: 0, isPrimary: true });
  await page.evaluate((t) => globalThis.__speech && globalThis.__hear(t), text);
}
