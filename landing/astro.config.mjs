// Landing della Masseria: Astro compila tutto in HTML statico (dist/),
// che il pre-push carica su Tophost via FTP (scripts/ftp-deploy-landing.sh).
// Pochi file e tutti nella cartella principale (index.html, en.html, …):
// l'FTP di Tophost non lascia gestire sottocartelle e lo spazio è poco.
// Stile e script stanno dentro ogni pagina, le foto su Cloudinary (images.js).
import { defineConfig } from "astro/config";

export default defineConfig({
  site: "https://www.masseria-della-piana.it",
  trailingSlash: "ignore",
  build: { format: "file", inlineStylesheets: "always" },
});
