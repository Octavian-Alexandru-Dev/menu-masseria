// Template grafico e impaginazione deterministica del menù stampabile (PDF e anteprima).
// Salvato sul documento del menù (`menu.printStyle`, così resta uguale tra
// stampa in sala e PDF scaricato dai clienti sul telefono). Puro: zero DOM/React/Firebase.

export const MENU_LAYOUTS = [
  { key: "classic", label: "Classico", columns: 1, description: "Una colonna tradizionale con puntini guida e prezzo a destra" },
  { key: "bistrot", label: "Bistrot 2 col.", columns: 2, description: "Due colonne affiancate: ideale per stare in meno pagine" },
  { key: "tasting", label: "Degustazione", columns: 1, description: "Tutto centrato con ritmo ampio, stile carta degustazione" },
];

export const MENU_FRAMES = [
  { key: "none", label: "Nessuna" },
  { key: "single", label: "Filetto fine" },
  { key: "double", label: "Cornice doppia" },
];

export const MENU_ORNAMENTS = [
  { key: "branch", label: "Ramo d'ulivo" },
  { key: "wheat", label: "Spiga" },
  { key: "line", label: "Filetto classico" },
  { key: "none", label: "Nessuno" },
];

export const MENU_DENSITIES = [
  { key: "compact", label: "Compatto", scale: 0.84 },
  { key: "normal", label: "Normale", scale: 1 },
  { key: "airy", label: "Arioso", scale: 1.15 },
];

export const PAPER_SIZES = {
  A4: { key: "A4", label: "A4", width: 595, height: 842, marginX: 46, marginTop: 48, marginBottom: 56 },
  A5: { key: "A5", label: "A5", width: 420, height: 595, marginX: 34, marginTop: 36, marginBottom: 46 },
  Letter: { key: "Letter", label: "Letter", width: 612, height: 792, marginX: 48, marginTop: 46, marginBottom: 54 },
};

export const DEFAULT_MENU_PRINT_STYLE = {
  layout: "classic",
  frame: "none",
  ornament: "branch",
  density: "normal",
  paperSize: "A4",
  showQr: false,
};

const VALID_LAYOUTS = new Set(MENU_LAYOUTS.map((l) => l.key));
const VALID_FRAMES = new Set(MENU_FRAMES.map((f) => f.key));
const VALID_ORNAMENTS = new Set(MENU_ORNAMENTS.map((o) => o.key));
const VALID_DENSITIES = new Set(MENU_DENSITIES.map((d) => d.key));

export function normalizeMenuPrintStyle(raw, { defaultPaper = "A4" } = {}) {
  const r = raw && typeof raw === "object" ? raw : {};
  const layout = VALID_LAYOUTS.has(r.layout)
    ? r.layout
    : r.columns === 2 ? "bistrot" : DEFAULT_MENU_PRINT_STYLE.layout;
  const paperSize = PAPER_SIZES[r.paperSize] ? r.paperSize : (PAPER_SIZES[defaultPaper] ? defaultPaper : "A4");
  return {
    layout,
    frame: VALID_FRAMES.has(r.frame) ? r.frame : DEFAULT_MENU_PRINT_STYLE.frame,
    ornament: VALID_ORNAMENTS.has(r.ornament) ? r.ornament : DEFAULT_MENU_PRINT_STYLE.ornament,
    density: VALID_DENSITIES.has(r.density) ? r.density : DEFAULT_MENU_PRINT_STYLE.density,
    paperSize,
    showQr: r.showQr === true,
  };
}

export const menuPrintStyleOf = (menu, opts) => normalizeMenuPrintStyle(menu?.printStyle, opts);

export function densityScale(density) {
  return MENU_DENSITIES.find((d) => d.key === density)?.scale || 1;
}

export function paperSpec(paperSize) {
  return PAPER_SIZES[paperSize] || PAPER_SIZES.A4;
}

const estimateLines = (text, charsPerLine) => {
  const clean = String(text || "").trim();
  if (!clean) return 0;
  return Math.max(1, Math.ceil(clean.length / Math.max(10, charsPerLine)));
};

/**
 * Distribuisce categorie e piatti in fogli reali (A4 / A5 / Letter), tenendo
 * conto di colonne, densità e «Non spezzare una categoria»: usato dall'anteprima
 * a fogli vivi nello Studio Stampa per mostrare subito quante pagine escono e
 * dove cadono i salti pagina.
 */
export function paginateMenuPayload(payload, rawStyle) {
  const style = normalizeMenuPrintStyle(rawStyle || payload?.printStyle || { paperSize: payload?.paperSize, columns: payload?.columns });
  const paper = paperSpec(style.paperSize);
  const k = densityScale(style.density);
  const cols = style.layout === "bistrot" ? 2 : 1;
  const colGap = cols === 2 ? 22 : 0;
  const contentWidth = paper.width - paper.marginX * 2;
  const colWidth = (contentWidth - colGap * (cols - 1)) / cols;
  const usableHeight = paper.height - paper.marginTop - paper.marginBottom;

  const charsName = Math.max(16, Math.floor((colWidth - (style.layout === "tasting" ? 12 : 68)) / (6.3 * k)));
  const charsDesc = Math.max(18, Math.floor((colWidth - 20) / (5.1 * k)));

  const headerHeight = Math.round(
    (56 + (payload?.tagline ? 20 : 0) + (payload?.location ? 16 : 0) + (payload?.variant ? 46 : 0) + 26) * k,
  );
  const catHeadHeight = (cat) => Math.round((38 + (cat.subtitle ? 14 : 0) + (style.ornament !== "none" ? 14 : 4)) * k);
  const itemHeight = (item) => {
    const nameL = estimateLines(item.name, charsName);
    const descL = estimateLines(item.description, charsDesc);
    const priceExtra = style.layout === "tasting" && (item.price || item.included) ? 14 : 0;
    const tagExtra = item.tag ? 12 : 0;
    const imgMin = payload?.includeImages && item.image ? 44 : 0;
    return Math.max(imgMin, Math.round((nameL * 15 + priceExtra + tagExtra + descL * 12 + 10) * k));
  };

  const pages = [];
  const openPage = (hasHeader) => {
    const startY = hasHeader ? headerHeight : 0;
    const columns = Array.from({ length: cols }, () => ({ y: startY, entries: [] }));
    const p = { number: pages.length + 1, hasHeader, columns, hasFooter: false };
    pages.push(p);
    return p;
  };

  let page = openPage(true);
  let colIdx = 0;

  const nextSlot = () => {
    if (colIdx + 1 < cols) {
      colIdx += 1;
    } else {
      page = openPage(false);
      colIdx = 0;
    }
  };

  const currentCol = () => page.columns[colIdx];
  const fits = (h) => currentCol().y + h <= usableHeight;

  for (const cat of payload?.categories || []) {
    const heights = cat.items.map(itemHeight);
    const headH = catHeadHeight(cat);
    const fullCatH = headH + heights.reduce((a, b) => a + b, 0) + 12 * k;

    if (payload?.avoidCategorySplit && fullCatH <= usableHeight && !fits(fullCatH)) {
      nextSlot();
    } else if (!fits(headH + (heights[0] || 0))) {
      nextSlot();
    }

    let section = { id: cat.id, name: cat.name, subtitle: cat.subtitle, continued: false, items: [] };
    currentCol().entries.push(section);
    currentCol().y += headH;

    cat.items.forEach((item, idx) => {
      const h = heights[idx];
      if (section.items.length > 0 && !fits(h)) {
        nextSlot();
        section = { id: cat.id, name: cat.name, subtitle: "", continued: true, items: [] };
        currentCol().entries.push(section);
        currentCol().y += Math.round(22 * k);
      }
      section.items.push(item);
      currentCol().y += h;
    });
    currentCol().y += Math.round(12 * k);
  }

  const footerNeed = Math.round(((payload?.footerNote ? 34 : 0) + (style.showQr ? 74 : 0) + 18) * k);
  const maxColY = Math.max(...page.columns.map((c) => c.y));
  if (footerNeed > 18 && maxColY + footerNeed > usableHeight) {
    page = openPage(false);
  }
  page.hasFooter = true;

  return { style, paper, pages, totalPages: pages.length };
}
