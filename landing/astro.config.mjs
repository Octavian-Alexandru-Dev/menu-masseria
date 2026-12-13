// Landing della Masseria: Astro compila tutto in HTML statico (dist/),
// che il pre-push carica su Tophost via FTP (scripts/ftp-deploy-landing.sh).
// Pagine nella cartella principale (index.html, en.html, …); stile, script e
// caratteri in _astro/ con il nome che cambia a ogni modifica, così il
// browser li tiene in memoria tra una lingua e l'altra. Foto su Cloudinary.
import { defineConfig } from "astro/config";

export default defineConfig({
  site: "https://www.masseria-della-piana.it",
  trailingSlash: "ignore",
  build: { format: "file", inlineStylesheets: "never" },
  // news.js usa le regole delle novità dell'app (../src/core/siteNews.js).
  vite: { server: { fs: { allow: [".."] } } },
});
