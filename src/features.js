// Quali funzioni sono accese in questa app (core/features.js). Nell'emulatore si
// possono cambiare anche dal dispositivo (localStorage "mdp.features"), per i test.
import site from "../site.config.js";
import { USE_EMULATOR } from "./firebase-db";
import { featureOn } from "./core/features";

const FORCED = (USE_EMULATOR && localStorage.getItem("mdp.features")) || import.meta.env.VITE_FEATURES;

export const isOn = (key) => featureOn(site.features, key, FORCED);
