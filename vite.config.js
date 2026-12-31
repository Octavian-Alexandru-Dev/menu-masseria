import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import site from "./site.config.js";
import { GUIDE_FEATURE, featureOn } from "./src/core/features.js";
import { labelsIn } from "./scripts/usage/labels.js";

const escape = (text) => text.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");

// I dati del locale in index.html ({{name}}, {{url}}…).
function siteHtml() {
  const { name, description, url, address, sameAs } = site;
  const schema = {
    "@context": "https://schema.org", "@type": "Restaurant", name, image: `${url}logo.jpg`, url,
    address: { "@type": "PostalAddress", ...address }, sameAs,
  };
  const values = { name: escape(name), description: escape(description), url, schema: JSON.stringify(schema).replace(/</g, "\\u003c") };
  return { name: "site-html", transformIndexHtml: (html) => html.replace(/\{\{(\w+)\}\}/g, (_, key) => values[key]) };
}

// I video della guida di un dispositivo spento (site.config.js > features) non
// si pubblicano: chiunque li aprirebbe dal loro indirizzo.
function withoutHiddenVideos() {
  let outDir;
  return {
    name: "without-hidden-videos", apply: "build",
    configResolved: (config) => { outDir = path.resolve(config.root, config.build.outDir); },
    closeBundle: () => {
      for (const [device, key] of Object.entries(GUIDE_FEATURE)) {
        if (!featureOn(site.features, key, process.env.VITE_FEATURES)) fs.rmSync(path.join(outDir, "tutorial", device), { recursive: true, force: true });
      }
    },
  };
}

// I nomi dei pulsanti dell'area del personale, letti dal codice: i soli testi
// che la raccolta dei tocchi può scrivere (src/usageTracking.js).
function usageLabels() {
  const id = "virtual:usage-labels";
  const src = path.resolve(import.meta.dirname, "src");
  return {
    name: "usage-labels",
    resolveId: (asked) => (asked === id ? `\0${id}` : null),
    load: (asked) => {
      if (asked !== `\0${id}`) return null;
      const files = fs.readdirSync(src, { recursive: true }).filter((f) => f.endsWith(".jsx"));
      const { labels, heads } = labelsIn(files.map((f) => fs.readFileSync(path.join(src, f), "utf8")));
      return `export const labels = ${JSON.stringify(labels)};\nexport const heads = ${JSON.stringify(heads)};`;
    },
  };
}

// La versione pubblicata, per capire da quale arriva un errore (src/appInfo.js).
function appVersion() {
  try { return execFileSync("git", ["log", "-1", "--format=%cd-%h", "--date=format:%Y%m%d"], { encoding: "utf8" }).trim(); } catch { return "senza-git"; }
}
process.env.VITE_APP_VERSION ||= appVersion();

export default defineConfig({
  plugins: [react(), siteHtml(), withoutHiddenVideos(), usageLabels()],
  // In locale l'HACCP a /haccp/ è il suo server di sviluppo (docs/ecosistema.md).
  server: { proxy: { "/haccp/": { target: "http://localhost:5273", ws: true } } },
  preview: { proxy: {} }, // lì /haccp/ è già nella build (scripts/build-site.js)
});
