// Anteprima dal vivo dei fogli impaginati del menù (A4 / A5 / Letter):
// usa paginateMenuPayload per mostrare subito quante pagine escono, dove
// cadono i salti pagina, le colonne, le cornici, gli ornamenti e il QR.
import React, { useMemo } from "react";
import site from "../../site.config.js";
import { THEMES, UI_STRINGS, ital } from "../shared";
import { printedPrice } from "../menuPrint";
import { paginateMenuPayload, densityScale } from "../core/menuPrintStyle";
import { MenuOrnament } from "../PrintMenu";
import { qrPath } from "../menus/qr";
import { FONT } from "../TillUi";

function MiniSheet({ sheet, totalPages, payload, style, paper, theme, ui, qr }) {
  const k = densityScale(style.density);
  const tasting = style.layout === "tasting";
  const twoCols = style.layout === "bistrot";
  const borderStyle = style.frame === "double"
    ? { border: `3px double ${theme.secondary}`, padding: "8px 9px" }
    : style.frame === "single"
      ? { border: `1px solid ${theme.secondary}`, padding: "8px 9px" }
      : { padding: "4px 4px" };

  return (
    <div style={{ flex: "0 0 auto", width: 210, display: "grid", gap: 6 }}>
      <div
        data-testid="menu-preview-sheet"
        style={{
          width: 210,
          aspectRatio: `${paper.width} / ${paper.height}`,
          background: theme.bg,
          color: theme.ink,
          borderRadius: 4,
          padding: 10,
          boxSizing: "border-box",
          boxShadow: "0 4px 14px rgba(0,0,0,0.18), 0 0 0 1px rgba(0,0,0,0.08)",
          overflow: "hidden",
          display: "flex",
          flexDirection: "column",
        }}
      >
        <div style={{ ...borderStyle, flex: 1, minHeight: 0, display: "flex", flexDirection: "column", overflow: "hidden" }}>
          {sheet.hasHeader && (
            <div style={{ textAlign: "center", marginBottom: Math.round(7 * k) }}>
              <div style={{ fontFamily: theme.fontDisplay, fontStyle: ital(theme), fontWeight: 600, fontSize: 10.5 * k, lineHeight: 1.15, color: theme.ink }}>
                {payload.restaurantName}
              </div>
              {payload.tagline && <div style={{ fontSize: 5.5 * k, color: theme.inkSoft, marginTop: 1.5 }}>{payload.tagline}</div>}
              {payload.variant && (
                <div style={{ fontSize: 6.5 * k, fontWeight: 700, color: theme.primary, marginTop: 2 }}>{payload.variant.name}</div>
              )}
              {style.ornament !== "none" && (
                <div style={{ display: "flex", justifyContent: "center", marginTop: 3 }}>
                  <MenuOrnament ornament={style.ornament} color={theme.secondary} scale={0.34} />
                </div>
              )}
            </div>
          )}

          <div style={{
            flex: 1,
            minHeight: 0,
            overflow: "hidden",
            display: "grid",
            gridTemplateColumns: twoCols ? "1fr 1fr" : "1fr",
            gap: twoCols ? 8 : 0,
            alignContent: "start",
          }}>
            {sheet.columns.map((col, ci) => (
              <div key={ci} style={{ minWidth: 0, display: "grid", gap: Math.round(5 * k), alignContent: "start" }}>
                {col.entries.map((sec, si) => (
                  <div key={`${sec.id}-${si}`} style={{ display: "grid", gap: Math.round(2.5 * k) }}>
                    <div style={{ textAlign: "center" }}>
                      {!sec.continued && sec.subtitle && (
                        <div style={{ fontSize: 4 * k, textTransform: "uppercase", letterSpacing: 0.6, color: theme.secondary }}>{sec.subtitle}</div>
                      )}
                      <div style={{ fontFamily: theme.fontDisplay, fontStyle: ital(theme), fontWeight: 600, fontSize: (twoCols ? 7 : 8) * k, color: theme.primary, lineHeight: 1.15 }}>
                        {sec.name}{sec.continued ? " (cont.)" : ""}
                      </div>
                      {!sec.continued && style.ornament !== "none" && (
                        <div style={{ display: "flex", justifyContent: "center", marginTop: 1 }}>
                          <MenuOrnament ornament={style.ornament} color={theme.secondary} scale={0.26} />
                        </div>
                      )}
                    </div>
                    {sec.items.map((item) => (
                      <div key={item.id} style={{ textAlign: tasting ? "center" : "left", lineHeight: 1.2 }}>
                        {tasting ? (
                          <>
                            <div style={{ fontSize: 5.5 * k, fontWeight: 600, color: theme.ink }}>{item.name}</div>
                            {(item.price || item.included) && (
                              <div style={{ fontSize: 5.2 * k, fontWeight: 700, color: theme.accent }}>{printedPrice(item, ui)}</div>
                            )}
                          </>
                        ) : (
                          <div style={{ display: "flex", alignItems: "baseline", gap: 2 }}>
                            <span style={{ fontSize: 5.3 * k, fontWeight: 500, color: theme.ink, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{item.name}</span>
                            {(item.price || item.included) && (
                              <>
                                <span style={{ flex: 1, borderBottom: `0.6px dotted ${theme.line}`, minWidth: 4 }} />
                                <span style={{ fontSize: 5.1 * k, fontWeight: 700, color: theme.accent, whiteSpace: "nowrap" }}>{printedPrice(item, ui)}</span>
                              </>
                            )}
                          </div>
                        )}
                        {item.description && (
                          <div style={{ fontSize: 4.3 * k, fontStyle: "italic", color: theme.inkSoft, overflow: "hidden", display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical" }}>
                            {item.description}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                ))}
              </div>
            ))}
          </div>

          {sheet.hasFooter && (payload.footerNote || qr) && (
            <div style={{ marginTop: "auto", paddingTop: 4, borderTop: `0.5px solid ${theme.line}`, textAlign: "center" }}>
              {payload.footerNote && <div style={{ fontSize: 4.3 * k, fontStyle: "italic", color: theme.inkSoft }}>{payload.footerNote}</div>}
              {qr && (
                <div style={{ display: "flex", justifyContent: "center", marginTop: 3 }}>
                  <svg width={24} height={24} viewBox={`0 0 ${qr.size} ${qr.size}`} aria-hidden="true">
                    <rect width={qr.size} height={qr.size} fill={theme.bg} stroke={theme.secondary} strokeWidth="0.6" />
                    <path d={qr.path} fill={theme.ink} />
                  </svg>
                </div>
              )}
            </div>
          )}

          <div style={{ marginTop: 3, textAlign: "center", fontSize: 4.2, color: theme.inkSoft, opacity: 0.8 }}>
            {sheet.number}/{totalPages}
          </div>
        </div>
      </div>
      <div style={{ textAlign: "center", fontSize: 13, fontWeight: 600, color: "#5c554b", fontFamily: FONT }}>
        Pagina {sheet.number}
      </div>
    </div>
  );
}

export default function MenuPagesPreview({ t, payload, style }) {
  const layout = useMemo(() => (payload ? paginateMenuPayload(payload, style) : null), [payload, style]);
  const qr = useMemo(() => (style?.showQr ? qrPath(site.url) : null), [style?.showQr]);

  if (!payload || !layout) {
    return (
      <div role="status" style={{ padding: 16, borderRadius: 14, border: `1.5px dashed ${t.line}`, textAlign: "center", color: t.inkSoft, fontSize: 15, fontFamily: FONT }}>
        Scegli almeno una categoria per vedere i fogli del menù.
      </div>
    );
  }

  const theme = THEMES[payload.theme] || THEMES.minimal;
  const ui = UI_STRINGS[payload.lang] || UI_STRINGS.it;

  return (
    <div
      role="region"
      aria-label="Anteprima fogli del menù"
      data-testid="menu-pages-preview"
      style={{ display: "grid", gap: 10, padding: "12px 10px", borderRadius: 14, background: "rgba(0,0,0,0.04)", border: `1px solid ${t.line}` }}
    >
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, padding: "0 4px", fontFamily: FONT }}>
        <span data-testid="menu-page-count" style={{ fontSize: 15, fontWeight: 700, color: t.ink }}>
          {layout.totalPages} {layout.totalPages === 1 ? "pagina" : "pagine"} · {layout.paper.label}
        </span>
        <span style={{ fontSize: 13, color: t.inkSoft }}>
          {layout.style.layout === "bistrot" ? "2 colonne" : layout.style.layout === "tasting" ? "Centrato" : "1 colonna"}
        </span>
      </div>
      <div style={{ display: "flex", gap: 12, overflowX: "auto", padding: "4px 4px 6px", maxWidth: "100%" }}>
        {layout.pages.map((sheet) => (
          <MiniSheet
            key={sheet.number}
            sheet={sheet}
            totalPages={layout.totalPages}
            payload={payload}
            style={layout.style}
            paper={layout.paper}
            theme={theme}
            ui={ui}
            qr={qr}
          />
        ))}
      </div>
    </div>
  );
}
