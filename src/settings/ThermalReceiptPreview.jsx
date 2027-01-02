// Anteprima realistica su carta termica da 80 mm (42 colonne, 512 punti):
// usa lo stesso `layoutReceiptBlocks` di escpos.js, così ogni incisione 1-bit,
// cornice, frase e QR mostrati sullo schermo coincidono con la carta stampata.
import React, { useEffect, useMemo, useRef, useState } from "react";
import { wrapText, labelAmountLines, formatEuro, grayToMonoBitmap, PAPER_WIDTH_DOTS, LOGO_WIDTH_DOTS, RECEIPT_COLUMNS } from "../escpos";
import { layoutReceiptBlocks } from "../receiptLayout";

const MONO = "ui-monospace, 'SF Mono', Menlo, Consolas, 'Roboto Mono', monospace";

let cachedLogo = null;
function useThermalLogo(enabled) {
  const [logo, setLogo] = useState(cachedLogo);
  useEffect(() => {
    if (!enabled || cachedLogo) return undefined;
    let alive = true;
    const img = new Image();
    img.onload = () => {
      try {
        const w = LOGO_WIDTH_DOTS;
        const h = Math.max(1, Math.round((img.naturalHeight * w) / img.naturalWidth));
        const c = document.createElement("canvas");
        c.width = w;
        c.height = h;
        const ctx = c.getContext("2d");
        ctx.fillStyle = "#fff";
        ctx.fillRect(0, 0, w, h);
        ctx.imageSmoothingQuality = "high";
        ctx.drawImage(img, 0, 0, w, h);
        const rgba = ctx.getImageData(0, 0, w, h).data;
        const gray = new Uint8Array(w * h);
        for (let i = 0; i < gray.length; i++) {
          gray[i] = Math.round(0.299 * rgba[i * 4] + 0.587 * rgba[i * 4 + 1] + 0.114 * rgba[i * 4 + 2]);
        }
        cachedLogo = grayToMonoBitmap(gray, w, h);
        if (alive) setLogo(cachedLogo);
      } catch (err) {
        console.error("[scontrino] Anteprima logo non convertita:", err);
      }
    };
    img.src = "/logo.jpg";
    return () => { alive = false; };
  }, [enabled]);
  return enabled ? logo : null;
}

function MonoCanvas({ bitmap, role }) {
  const ref = useRef(null);
  const dotWidth = bitmap.bytesPerRow * 8;
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    canvas.width = dotWidth;
    canvas.height = bitmap.height;
    const ctx = canvas.getContext("2d");
    const img = ctx.createImageData(dotWidth, bitmap.height);
    const data = img.data;
    const { bits, bytesPerRow, height } = bitmap;
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < dotWidth; x++) {
        const black = Boolean(bits[y * bytesPerRow + (x >> 3)] & (0x80 >> (x & 7)));
        const idx = (y * dotWidth + x) * 4;
        const v = black ? 18 : 255;
        data[idx] = v;
        data[idx + 1] = v;
        data[idx + 2] = v;
        data[idx + 3] = black ? 255 : 0;
      }
    }
    ctx.putImageData(img, 0, 0);
  }, [bitmap, dotWidth]);

  const widthPct = Math.min(100, (dotWidth / PAPER_WIDTH_DOTS) * 100);
  return (
    <canvas
      ref={ref}
      data-receipt-bitmap={role || "art"}
      style={{
        display: "block",
        margin: role === "divider" ? "5px auto" : "8px auto",
        width: `${widthPct}%`,
        maxWidth: "100%",
        height: "auto",
        imageRendering: "pixelated",
      }}
    />
  );
}

const TEETH = "linear-gradient(135deg, transparent 50%, #fdfcf9 50%), linear-gradient(225deg, transparent 50%, #fdfcf9 50%)";
const TEETH_BOTTOM = "linear-gradient(45deg, transparent 50%, #fdfcf9 50%), linear-gradient(315deg, transparent 50%, #fdfcf9 50%)";

export default function ThermalReceiptPreview({ payload, compact = false }) {
  const wantLogo = payload?.style ? payload.style.showLogo !== false : true;
  const logo = useThermalLogo(wantLogo);
  const blocks = useMemo(
    () => layoutReceiptBlocks(payload, { logo, columns: RECEIPT_COLUMNS, helpers: { wrapText, labelAmountLines, formatEuro } }),
    [payload, logo],
  );

  const fontSize = compact ? 10 : 11.5;

  return (
    <div
      role="region"
      aria-label="Anteprima scontrino termico"
      data-testid="thermal-receipt-preview"
      style={{
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        padding: "10px 4px 12px",
        background: "radial-gradient(circle at 50% 0%, rgba(0,0,0,0.06), rgba(0,0,0,0.02))",
        borderRadius: 14,
      }}
    >
      <div style={{ width: "100%", maxWidth: 332, filter: "drop-shadow(0 6px 14px rgba(0,0,0,0.16))" }}>
        <div aria-hidden="true" style={{ height: 7, backgroundImage: TEETH, backgroundSize: "14px 7px", backgroundRepeat: "repeat-x" }} />
        <div style={{
          background: "#fdfcf9",
          color: "#151515",
          fontFamily: MONO,
          fontSize,
          lineHeight: 1.38,
          padding: "12px 12px 14px",
          overflowX: "hidden",
        }}>
          {blocks.map((b, i) => {
            if (b.kind === "blank") return <div key={i} style={{ height: "0.7em" }} />;
            if (b.kind === "bitmap") return <MonoCanvas key={i} bitmap={b.bitmap} role={b.role} />;
            const style = {
              whiteSpace: "pre-wrap",
              overflowWrap: "anywhere",
              textAlign: b.align === "center" ? "center" : "left",
              fontWeight: b.bold || b.doubleSize || b.doubleHeight ? 700 : 400,
              fontSize: b.doubleSize ? fontSize * 1.55 : b.small ? fontSize * 0.84 : fontSize,
              lineHeight: b.doubleHeight ? 1.7 : 1.38,
              letterSpacing: b.small ? "0.4px" : 0,
              transform: b.doubleHeight && !b.doubleSize ? "scaleY(1.22)" : undefined,
              transformOrigin: "center",
              margin: b.doubleHeight ? "3px 0" : 0,
            };
            return <div key={i} style={style}>{b.text}</div>;
          })}
        </div>
        <div aria-hidden="true" style={{ height: 7, backgroundImage: TEETH_BOTTOM, backgroundSize: "14px 7px", backgroundRepeat: "repeat-x", transform: "rotate(180deg)" }} />
      </div>
    </div>
  );
}
