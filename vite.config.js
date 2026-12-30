import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import site from "./site.config.js";
import { GUIDE_FEATURE, featureOn } from "./src/core/features.js";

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

// La versione pubblicata, per capire da quale arriva un errore (src/appInfo.js).
function appVersion() {
  try { return execFileSync("git", ["log", "-1", "--format=%cd-%h", "--date=format:%Y%m%d"], { encoding: "utf8" }).trim(); } catch { return "senza-git"; }
}
process.env.VITE_APP_VERSION ||= appVersion();

export default defineConfig({
  plugins: [react(), siteHtml(), withoutHiddenVideos()],
});
