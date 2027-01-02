// Printable menu view, opened in a separate tab from Impostazioni › Stampa del menù
// via `?print=1`. Applica lo stesso template grafico (`printStyle`: layout, cornice,
// ornamento, densità, formato foglio e QR opzionale) del generatore PDF vettoriale.
import React, { useEffect, useMemo, useState } from "react";
import site from "../site.config.js";
import { THEMES, ital, Logo, BranchDivider, UI_STRINGS, FALLBACK_STYLE, TYPE } from "./shared";
import { optimizedImageUrl } from "./cloudinary";
import { PRINT_STORAGE_KEY as STORAGE_KEY, printedPrice, UPDATED_LABEL } from "./menuPrint";
import { normalizeMenuPrintStyle, densityScale } from "./core/menuPrintStyle";
import { qrPath } from "./menus/qr";

function socialHandle(url, style) {
  if (!url) return "";
  try {
    const u = new URL(url);
    const segment = u.pathname.replace(/\/+$/, "").split("/").filter(Boolean).pop();
    if (!segment) return u.hostname.replace(/^www\./, "");
    return style === "at" ? `@${segment}` : segment;
  } catch {
    return url;
  }
}

export function MenuOrnament({ ornament, color, scale = 1 }) {
  if (ornament === "none") return null;
  if (ornament === "branch") return <div style={{ transform: `scale(${scale})`, display: "flex", justifyContent: "center" }}><BranchDivider color={color} /></div>;
  if (ornament === "line") {
    return (
      <svg width={Math.round(130 * scale)} height={Math.round(12 * scale)} viewBox="0 0 130 12" aria-hidden="true">
        <line x1="2" y1="6" x2="56" y2="6" stroke={color} strokeWidth="1" />
        <polygon points="65,1 70,6 65,11 60,6" fill={color} />
        <line x1="74" y1="6" x2="128" y2="6" stroke={color} strokeWidth="1" />
      </svg>
    );
  }
  // "wheat": spiga stilizzata
  return (
    <svg width={Math.round(140 * scale)} height={Math.round(16 * scale)} viewBox="0 0 140 16" aria-hidden="true">
      <line x1="10" y1="8" x2="130" y2="8" stroke={color} strokeWidth="1" />
      {[46, 58, 70, 82, 94].map((x) => (
        <g key={x} fill={color}>
          <ellipse cx={x} cy="4.2" rx="4.2" ry="1.8" transform={`rotate(-18 ${x} 4.2)`} />
          <ellipse cx={x} cy="11.8" rx="4.2" ry="1.8" transform={`rotate(18 ${x} 11.8)`} />
        </g>
      ))}
    </svg>
  );
}

export default function PrintMenu() {
  const [payload] = useState(() => {
    try {
      const raw = sessionStorage.getItem(STORAGE_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  });

  useEffect(() => {
    if (!payload) return;
    document.title = payload.restaurantName ? `${payload.restaurantName} — menù` : "Menù";
  }, [payload]);

  const style = useMemo(
    () => (payload ? normalizeMenuPrintStyle(payload.printStyle || { columns: payload.columns, paperSize: payload.paperSize }, { defaultPaper: payload.paperSize || "A4" }) : null),
    [payload],
  );
  const qr = useMemo(() => (style?.showQr ? qrPath(payload?.qrUrl || site.url) : null), [style?.showQr, payload?.qrUrl]);

  if (!payload) {
    return (
      <div style={{ minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", padding: 24, textAlign: "center", ...FALLBACK_STYLE }}>
        Nessun menù da stampare. Apri questa pagina dal pulsante "Esporta PDF / Stampa" nel pannello Admin.
      </div>
    );
  }

  const t = THEMES[payload.theme] || THEMES.minimal;
  const ui = UI_STRINGS[payload.lang] || UI_STRINGS.it;
  const social = payload.socialLinks || {};
  const socialEntries = [
    social.instagram?.visible && social.instagram?.url && { label: "Instagram", value: socialHandle(social.instagram.url, "at") },
    social.facebook?.visible && social.facebook?.url && { label: "Facebook", value: socialHandle(social.facebook.url) },
  ].filter(Boolean);
  const tasting = style.layout === "tasting";
  const twoCols = style.layout === "bistrot" || payload.columns === 2;

  return (
    <>
      <PrintStyle t={t} style={style} />
      <div className="mdp-print-toolbar no-print">
        <span>Anteprima di stampa — premi "Stampa" per continuare</span>
        <div style={{ display: "flex", gap: 8 }}>
          <button onClick={() => window.print()}>Stampa</button>
          <button onClick={() => window.close()}>Chiudi</button>
        </div>
      </div>

      <div className={`mdp-print-page mdp-frame-${style.frame}${tasting ? " mdp-layout-tasting" : ""}`}>
        <div className="mdp-print-frame-inner">
          <header className="mdp-print-header">
            <div className="mdp-print-logo"><Logo width={120} /></div>
            <div className="mdp-print-title">{payload.restaurantName}</div>
            {payload.tagline && <div className="mdp-print-tagline">{payload.tagline}</div>}
            {payload.variant && <div className="mdp-print-title">{payload.variant.name}</div>}
            {payload.variant && <div className="mdp-print-tagline">{[payload.variant.fixedPrice && `€ ${payload.variant.fixedPrice} ${ui.perPerson}`, payload.variant.included].filter(Boolean).join(" · ")}</div>}
            {payload.location && <div className="mdp-print-location">{payload.location}</div>}
            <div className="mdp-print-divider"><MenuOrnament ornament={style.ornament} color={t.secondary} /></div>
          </header>

          {payload.categories.map((cat) => (
            <section
              key={cat.id}
              className={"mdp-print-cat" + (payload.avoidCategorySplit ? " mdp-print-cat-avoid-split" : "")}
            >
              <div className="mdp-print-cat-head">
                {cat.subtitle && <div className="mdp-print-cat-sub">{cat.subtitle}</div>}
                <div className="mdp-print-cat-name">{cat.name}</div>
                <div className="mdp-print-divider mdp-print-divider-sm"><MenuOrnament ornament={style.ornament} color={t.secondary} scale={0.85} /></div>
              </div>
              <div
                className="mdp-print-items"
                style={twoCols ? { columnCount: 2, columnGap: 28 } : undefined}
              >
                {cat.items.map((item) => (
                  <div key={item.id} className="mdp-print-item">
                    {payload.includeImages && item.image && (
                      <img className="mdp-print-item-img" src={optimizedImageUrl(item.image, { width: 160 })} alt="" />
                    )}
                    <div className="mdp-print-item-body">
                      <div className="mdp-print-item-row">
                        <span className="mdp-print-item-name">
                          {item.name}
                          {item.tag && <span className="mdp-print-item-tag">{item.tag}</span>}
                        </span>
                        {item.price && !tasting && (
                          <>
                            <span className="mdp-print-leader" />
                            <span className="mdp-print-item-price">{printedPrice(item, ui)}</span>
                          </>
                        )}
                      </div>
                      {item.price && tasting && <div className="mdp-print-item-price">{printedPrice(item, ui)}</div>}
                      {item.description && <div className="mdp-print-item-desc">{item.description}</div>}
                    </div>
                  </div>
                ))}
              </div>
            </section>
          ))}

          {(payload.footerNote || payload.generatedDate || socialEntries.length > 0 || qr) && (
            <footer className="mdp-print-footer">
              {payload.footerNote && <div className="mdp-print-footer-note">{payload.footerNote}</div>}
              {socialEntries.length > 0 && (
                <div className="mdp-print-footer-social">
                  {socialEntries.map((s) => (
                    <span key={s.label}>{s.label} · {s.value}</span>
                  ))}
                </div>
              )}
              {qr && (
                <div style={{ display: "flex", justifyContent: "center", marginTop: 12 }}>
                  <svg width={76} height={76} viewBox={`0 0 ${qr.size} ${qr.size}`} aria-label="Codice QR del menù">
                    <rect width={qr.size} height={qr.size} fill={t.bg} stroke={t.secondary} strokeWidth="0.6" />
                    <path d={qr.path} fill={t.ink} />
                  </svg>
                </div>
              )}
              {payload.generatedDate && (
                <div className="mdp-print-footer-date">
                  {(UPDATED_LABEL[payload.lang] || UPDATED_LABEL.it)} {payload.generatedDate}
                </div>
              )}
            </footer>
          )}
        </div>
      </div>
    </>
  );
}

function PrintStyle({ t, style }) {
  const k = densityScale(style.density);
  const pageWidth = style.paperSize === "A5" ? "148mm" : style.paperSize === "Letter" ? "216mm" : "190mm";
  const pageCssSize = style.paperSize === "Letter" ? "letter" : style.paperSize === "A5" ? "A5" : "A4";
  return (
    <style>{`
      @import url('https://fonts.googleapis.com/css2?family=Fraunces:ital,opsz,wght@0,9..144,300;0,9..144,500;0,9..144,600;1,9..144,400;1,9..144,600&family=Work+Sans:wght@300;400;500;600&family=Roboto:ital,wght@0,300;0,400;0,500;0,700;1,400&display=swap');

      * { box-sizing: border-box; }
      html, body { margin: 0; padding: 0; }
      body {
        font-family: ${t.fontBody};
        background: #3a3a3a;
        color: ${t.ink};
      }
      .mdp-print-toolbar {
        position: sticky; top: 0; z-index: 10;
        display: flex; align-items: center; justify-content: space-between;
        padding: 10px 20px; background: #1c1c1c; color: #fff; font-size: ${TYPE.body}px;
      }
      .mdp-print-toolbar button {
        font-family: inherit; font-size: ${TYPE.smallPlus}px; padding: 6px 14px; border-radius: 6px;
        border: 1px solid rgba(255,255,255,0.3); background: transparent; color: #fff; cursor: pointer; margin-left: 8px;
      }
      .mdp-print-toolbar button:hover { background: rgba(255,255,255,0.12); }

      .mdp-print-page {
        max-width: ${pageWidth}; margin: 24px auto 60px; padding: ${Math.round(18 * k)}mm ${Math.round(14 * k)}mm;
        background: ${t.bg}; color: ${t.ink};
        box-shadow: 0 0 0 1px rgba(0,0,0,0.12), 0 10px 40px rgba(0,0,0,0.35);
        -webkit-print-color-adjust: exact; print-color-adjust: exact;
      }
      .mdp-frame-single .mdp-print-frame-inner { border: 1.5px solid ${t.secondary}; padding: 18px 20px; }
      .mdp-frame-double .mdp-print-frame-inner { border: 4px double ${t.secondary}; padding: 20px 22px; }

      .mdp-print-header { text-align: center; margin-bottom: ${Math.round(28 * k)}px; }
      .mdp-print-logo { display: flex; justify-content: center; margin-bottom: 12px; }
      .mdp-print-title {
        font-family: ${t.fontDisplay}; font-style: ${ital(t)}; font-weight: 600;
        font-size: ${Math.round(30 * k)}px; color: ${t.ink};
      }
      .mdp-print-tagline { font-size: ${Math.round(TYPE.body * k)}px; color: ${t.inkSoft}; margin-top: 6px; }
      .mdp-print-location {
        font-size: ${Math.round(TYPE.tinyPlus * k)}px; letter-spacing: 1.5px; text-transform: uppercase;
        color: ${t.secondary}; margin-top: 6px;
      }
      .mdp-print-divider { display: flex; justify-content: center; margin-top: ${Math.round(14 * k)}px; }
      .mdp-print-divider-sm { margin-top: ${Math.round(7 * k)}px; margin-bottom: 2px; }

      .mdp-print-cat { margin-bottom: ${Math.round(24 * k)}px; }
      .mdp-print-cat-avoid-split { break-inside: avoid; }
      .mdp-print-cat-head { text-align: center; margin-bottom: ${Math.round(13 * k)}px; break-inside: avoid; break-after: avoid; }
      .mdp-print-cat-sub {
        font-size: ${Math.round(TYPE.tiny * k)}px; letter-spacing: 1.8px; text-transform: uppercase;
        color: ${t.secondary}; margin-bottom: 3px;
      }
      .mdp-print-cat-name {
        font-family: ${t.fontDisplay}; font-style: ${ital(t)}; font-weight: 600;
        font-size: ${Math.round(TYPE.heading * k)}px; color: ${t.primary};
      }

      .mdp-print-item { display: flex; gap: 10px; padding: ${Math.round(7 * k)}px 0; break-inside: avoid; }
      .mdp-print-item-img { width: 46px; height: 46px; border-radius: 6px; object-fit: cover; flex-shrink: 0; background: ${t.bgAlt}; }
      .mdp-print-item-body { flex: 1; min-width: 0; }
      .mdp-print-item-row { display: flex; align-items: baseline; gap: 4px; }
      .mdp-layout-tasting .mdp-print-item { justify-content: center; text-align: center; }
      .mdp-layout-tasting .mdp-print-item-row { justify-content: center; }
      .mdp-print-item-name { font-size: ${Math.round(TYPE.bodyPlus * k)}px; font-weight: 500; color: ${t.ink}; min-width: 0; overflow-wrap: break-word; }
      .mdp-print-item-tag {
        font-size: 8.5px; font-weight: 600; letter-spacing: 0.5px; color: ${t.bg};
        background: ${t.secondary}; border-radius: 20px; padding: 1px 7px; margin-left: 6px; white-space: nowrap;
        -webkit-print-color-adjust: exact; print-color-adjust: exact;
      }
      .mdp-print-leader { flex: 1; border-bottom: 1.5px dotted ${t.line}; margin: 0 5px 3px; min-width: 12px; }
      .mdp-print-item-price {
        font-family: ${t.fontDisplay}; font-style: ${ital(t)}; font-weight: 600;
        font-size: ${Math.round(TYPE.bodyLg * k)}px; color: ${t.accent}; white-space: nowrap;
      }
      .mdp-print-item-desc { font-size: ${Math.round(TYPE.label * k)}px; font-style: italic; color: ${t.inkSoft}; margin-top: 2px; line-height: 1.4; }

      .mdp-print-footer {
        margin-top: ${Math.round(28 * k)}px; padding-top: 14px; border-top: 1px solid ${t.line};
        text-align: center; font-size: ${TYPE.tinyPlus}px; color: ${t.inkSoft};
      }
      .mdp-print-footer-note { font-style: italic; margin-bottom: 4px; }
      .mdp-print-footer-social span { margin: 0 8px; }
      .mdp-print-footer-date { margin-top: 8px; font-size: ${TYPE.micro}px; opacity: 0.75; }

      @media print {
        .no-print { display: none !important; }
        body { background: ${t.bg}; }
        .mdp-print-page { box-shadow: none; margin: 0; padding: 0; max-width: none; }
        @page { size: ${pageCssSize}; margin: 15mm 12mm; }
      }
    `}</style>
  );
}
