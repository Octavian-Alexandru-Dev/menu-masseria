// Landing della Masseria: Astro compila tutto in HTML statico (dist/),
// che il pre-push carica su Tophost via FTP (scripts/ftp-deploy-landing.sh).
import { defineConfig } from "astro/config";

export default defineConfig({
  site: "https://masseria-della-piana.it",
  trailingSlash: "always",
  build: { format: "directory", assets: "assets" },
  i18n: {
    locales: ["it", "en", "es", "de", "fr"],
    defaultLocale: "it",
    routing: { prefixDefaultLocale: false },
  },
});
