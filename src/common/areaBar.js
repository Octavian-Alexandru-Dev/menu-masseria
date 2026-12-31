// <area-bar>: la barra Sala · HACCP · Assistente, la stessa in ogni app. È un
// elemento HTML senza React, così la usa anche l'assistente, che non ne ha.
//
//   bar.areas = areasWith({ … });              cosa mostrare (areas.js)
//   bar.setAttribute("current", "haccp");      dove si è
//   bar.addEventListener("area", (e) => …);    toccata: e.detail = { id, href }
//
// Chi gestisce il tocco chiama e.preventDefault(); se non lo fa nessuno, o con
// Ctrl o ⌘, resta un collegamento come gli altri.
import { applyCommonStyle } from "./look.js";

// Tracciati Lucide (ISC), gli stessi delle icone delle app.
const ICONS = {
  utensils: ["M3 2v7c0 1.1.9 2 2 2h4a2 2 0 0 0 2-2V2", "M7 2v20", "M21 15V2a5 5 0 0 0-5 5v6c0 1.1.9 2 2 2h3Zm0 0v7"],
  clipboard: ["M9 2h6a1 1 0 0 1 1 1v2a1 1 0 0 1-1 1H9a1 1 0 0 1-1-1V3a1 1 0 0 1 1-1z", "M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2", "m9 14 2 2 4-4"],
  sparkles: ["M9.937 15.5A2 2 0 0 0 8.5 14.063l-6.135-1.582a.5.5 0 0 1 0-.962L8.5 9.936A2 2 0 0 0 9.937 8.5l1.582-6.135a.5.5 0 0 1 .963 0L14.063 8.5A2 2 0 0 0 15.5 9.937l6.135 1.581a.5.5 0 0 1 0 .964L15.5 14.063a2 2 0 0 0-1.437 1.437l-1.582 6.135a.5.5 0 0 1-.963 0z", "M20 3v4", "M22 5h-4", "M4 17v2", "M5 18H3"],
  square: ["M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z"], // un'area con un'icona che non si conosce
};
const SVG = "http://www.w3.org/2000/svg";

export function areaIcon(name, size = 22) {
  const svg = document.createElementNS(SVG, "svg");
  const look = { viewBox: "0 0 24 24", width: size, height: size, fill: "none", stroke: "currentColor", "stroke-width": 2, "stroke-linecap": "round", "stroke-linejoin": "round", "aria-hidden": "true" };
  for (const [key, value] of Object.entries(look)) svg.setAttribute(key, value);
  svg.append(...(ICONS[name] || ICONS.square).map((d) => {
    const path = document.createElementNS(SVG, "path");
    path.setAttribute("d", d);
    return path;
  }));
  return svg;
}

const plainClick = (e) => e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey;

function makeElement() {
  return class AreaBar extends HTMLElement {
    static observedAttributes = ["current"];

    #areas = [];

    get areas() { return this.#areas; }

    set areas(list) { this.#areas = list; this.draw(); }

    connectedCallback() { applyCommonStyle(); this.draw(); }

    /** Cambia solo l'area accesa: ridisegnando tutto il passaggio non si vedrebbe. */
    attributeChangedCallback() {
      const here = this.getAttribute("current");
      for (const a of this.querySelectorAll("a")) {
        if (a.dataset.area === here) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current");
      }
    }

    draw() {
      if (!this.isConnected) return;
      const nav = document.createElement("nav");
      nav.setAttribute("aria-label", "Aree dell'app");
      nav.append(...this.#areas.map((area) => this.link(area)));
      this.replaceChildren(nav);
    }

    link(area) {
      const a = document.createElement("a");
      a.href = area.href;
      a.dataset.area = area.id;
      if (area.id === this.getAttribute("current")) a.setAttribute("aria-current", "page");
      a.append(areaIcon(area.icon), area.label);
      a.addEventListener("click", (e) => {
        if (!plainClick(e)) return;
        const taken = !this.dispatchEvent(new CustomEvent("area", { detail: { id: area.id, href: area.href }, cancelable: true }));
        if (taken) e.preventDefault();
      });
      return a;
    }
  };
}

if (typeof customElements !== "undefined" && !customElements.get("area-bar")) customElements.define("area-bar", makeElement());
