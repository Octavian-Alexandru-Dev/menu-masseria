// Sitemap con le 5 lingue e i collegamenti hreflang tra loro.
import { LANGS } from "../i18n/content.js";

const SITE = "https://www.masseria-della-piana.it";
const pathOf = (l) => (l === "it" ? "/" : `/${l}.html`);

export function GET() {
  const today = new Date().toISOString().slice(0, 10);
  const alternates = LANGS.map((l) => `    <xhtml:link rel="alternate" hreflang="${l}" href="${SITE}${pathOf(l)}"/>`).join("\n");
  const urls = LANGS.map((l) => `  <url>\n    <loc>${SITE}${pathOf(l)}</loc>\n    <lastmod>${today}</lastmod>\n${alternates}\n  </url>`).join("\n");
  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n${urls}\n</urlset>\n`;
  return new Response(xml, { headers: { "Content-Type": "application/xml" } });
}
