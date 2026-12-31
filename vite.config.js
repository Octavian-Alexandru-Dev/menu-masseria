import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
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

// Il menù senza rete (public/sw.js): la versione e i soli file di chi guarda il
// menù, cioè l'avvio e il PDF. Le schermate del personale no.
function offlineMenu() {
  let outDir;
  return {
    name: "offline-menu", apply: "build",
    configResolved: (config) => { outDir = path.resolve(config.root, config.build.outDir); },
    writeBundle(_options, bundle) {
      const files = new Set();
      const add = (name) => {
        if (files.has(name) || !bundle[name]) return;
        files.add(name);
        for (const other of [...(bundle[name].imports || []), ...(bundle[name].viteMetadata?.importedCss || [])]) add(other);
      };
      for (const chunk of Object.values(bundle)) if (chunk.isEntry || chunk.facadeModuleId?.endsWith("/src/menuPdf.js")) add(chunk.fileName);
      const assets = [...files].filter((f) => f.startsWith("assets/")).sort().map((f) => `/${f}`);
      const file = path.join(outDir, "sw.js");
      const source = fs.readFileSync(file, "utf8");
      const version = createHash("sha256").update(source + assets.join() + bundle["index.html"].source).digest("hex").slice(0, 12);
      fs.writeFileSync(file, source.replace("__MENU_VERSION__", version).replace("/* __MENU_ASSETS__ */", assets.map((a) => JSON.stringify(a)).join(", ")));
    },
  };
}

// La versione pubblicata, per capire da quale arriva un errore (src/appInfo.js).
function appVersion() {
  try { return execFileSync("git", ["log", "-1", "--format=%cd-%h", "--date=format:%Y%m%d"], { encoding: "utf8" }).trim(); } catch { return "senza-git"; }
}
process.env.VITE_APP_VERSION ||= appVersion();

export default defineConfig({
  plugins: [react(), siteHtml(), withoutHiddenVideos(), usageLabels(), offlineMenu()],
  // In locale l'HACCP a /haccp/ è il suo server di sviluppo (docs/ecosistema.md).
  server: { proxy: { "/haccp/": { target: "http://localhost:5273", ws: true } } },
  preview: { proxy: {} }, // lì /haccp/ è già nella build (scripts/build-site.js)
});
