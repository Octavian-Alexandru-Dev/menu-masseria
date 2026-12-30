// Da dove si scaricano i video della guida: prima dall'assistente
// (site.config.js > tutorialVideoUrl), dove il traffico non ha un limite al
// giorno, poi da questo sito, che ne tiene una copia. In locale solo da qui,
// così si vedono quelli appena girati.
import site from "../site.config.js";
import { USE_EMULATOR } from "./firebase-db";
import { videoSources } from "./core/tutorials";

// VITE_TUTORIAL_VIDEO_URL lo cambia: nei test è un indirizzo finto.
const ELSEWHERE = import.meta.env.VITE_TUTORIAL_VIDEO_URL || (USE_EMULATOR ? "" : site.tutorialVideoUrl);

export const tutorialVideoSources = (video, device) => videoSources(video, device, ELSEWHERE);
