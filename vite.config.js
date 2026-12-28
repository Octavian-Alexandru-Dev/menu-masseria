import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import site from "./site.config.js";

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

export default defineConfig({
  plugins: [react(), siteHtml()],
});
