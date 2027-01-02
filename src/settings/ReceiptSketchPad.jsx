// Mini lavagna 1-bit (192×96) per lo scontrino: si disegna col dito/mouse
// oppure si carica una foto che viene trasformata sul momento in incisione
// retinata (Floyd-Steinberg) pronta per la stampante termica.
import React, { useEffect, useRef, useState } from "react";
import { Eraser, ImagePlus, Pen, Trash2 } from "lucide-react";
import { grayToMonoBitmap } from "../escpos";
import { SKETCH_WIDTH, SKETCH_HEIGHT } from "../core/receiptStyle";
import { encodeSketchBitmap, decodeSketchBitmap } from "../core/receiptArt";
import { FONT, TOUCH, Segmented, TillButton } from "../TillUi";

const CONTRASTS = [
  { value: "light", label: "Chiaro", lo: 110, hi: 225 },
  { value: "balanced", label: "Equilibrato", lo: 150, hi: 240 },
  { value: "dark", label: "Marcato", lo: 185, hi: 250 },
];

const ROW_BYTES = SKETCH_WIDTH / 8;

function bitsFromEncoded(encoded) {
  const decoded = decodeSketchBitmap(encoded, 1);
  return decoded ? new Uint8Array(decoded.bits) : new Uint8Array(ROW_BYTES * SKETCH_HEIGHT);
}

function paintBits(canvas, bits) {
  if (!canvas) return;
  const ctx = canvas.getContext("2d");
  const img = ctx.createImageData(SKETCH_WIDTH, SKETCH_HEIGHT);
  const data = img.data;
  for (let y = 0; y < SKETCH_HEIGHT; y++) {
    for (let x = 0; x < SKETCH_WIDTH; x++) {
      const black = Boolean(bits[y * ROW_BYTES + (x >> 3)] & (0x80 >> (x & 7)));
      const idx = (y * SKETCH_WIDTH + x) * 4;
      const v = black ? 18 : 255;
      data[idx] = v; data[idx + 1] = v; data[idx + 2] = v; data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
}

function stampCircle(bits, cx, cy, radius, black) {
  const r2 = radius * radius;
  for (let dy = -radius; dy <= radius; dy++) {
    const y = cy + dy;
    if (y < 0 || y >= SKETCH_HEIGHT) continue;
    for (let dx = -radius; dx <= radius; dx++) {
      if (dx * dx + dy * dy > r2) continue;
      const x = cx + dx;
      if (x < 0 || x >= SKETCH_WIDTH) continue;
      const i = y * ROW_BYTES + (x >> 3);
      if (black) bits[i] |= 0x80 >> (x & 7);
      else bits[i] &= ~(0x80 >> (x & 7));
    }
  }
}

function drawSegment(bits, x0, y0, x1, y1, radius, black) {
  const steps = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1);
  for (let i = 0; i <= steps; i++) {
    stampCircle(bits, Math.round(x0 + ((x1 - x0) * i) / steps), Math.round(y0 + ((y1 - y0) * i) / steps), radius, black);
  }
}

function imageToGray(img) {
  const c = document.createElement("canvas");
  c.width = SKETCH_WIDTH;
  c.height = SKETCH_HEIGHT;
  const ctx = c.getContext("2d");
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, SKETCH_WIDTH, SKETCH_HEIGHT);
  const scale = Math.min(SKETCH_WIDTH / img.naturalWidth, SKETCH_HEIGHT / img.naturalHeight);
  const dw = Math.round(img.naturalWidth * scale);
  const dh = Math.round(img.naturalHeight * scale);
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(img, Math.round((SKETCH_WIDTH - dw) / 2), Math.round((SKETCH_HEIGHT - dh) / 2), dw, dh);
  const rgba = ctx.getImageData(0, 0, SKETCH_WIDTH, SKETCH_HEIGHT).data;
  const gray = new Uint8Array(SKETCH_WIDTH * SKETCH_HEIGHT);
  for (let i = 0; i < gray.length; i++) {
    gray[i] = Math.round(0.299 * rgba[i * 4] + 0.587 * rgba[i * 4 + 1] + 0.114 * rgba[i * 4 + 2]);
  }
  return gray;
}

export default function ReceiptSketchPad({ t, value, onChange }) {
  const canvasRef = useRef(null);
  const fileRef = useRef(null);
  const bitsRef = useRef(null);
  const drawingRef = useRef(null);
  const [tool, setTool] = useState("pen"); // pen | eraser
  const [brush, setBrush] = useState(2);
  const [photoGray, setPhotoGray] = useState(null);
  const [contrast, setContrast] = useState("balanced");
  const [error, setError] = useState(null);

  useEffect(() => {
    bitsRef.current = bitsFromEncoded(value);
    paintBits(canvasRef.current, bitsRef.current);
  }, [value]);

  const pointOf = (e) => {
    const rect = canvasRef.current.getBoundingClientRect();
    return {
      x: Math.round(((e.clientX - rect.left) / rect.width) * SKETCH_WIDTH),
      y: Math.round(((e.clientY - rect.top) / rect.height) * SKETCH_HEIGHT),
    };
  };

  const commit = () => onChange(encodeSketchBitmap(bitsRef.current));

  const onPointerDown = (e) => {
    if (e.button !== undefined && e.button !== 0) return;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    const p = pointOf(e);
    drawingRef.current = { id: e.pointerId, x: p.x, y: p.y };
    const radius = tool === "eraser" ? brush + 3 : brush;
    stampCircle(bitsRef.current, p.x, p.y, radius, tool === "pen");
    paintBits(canvasRef.current, bitsRef.current);
  };

  const onPointerMove = (e) => {
    const d = drawingRef.current;
    if (!d || d.id !== e.pointerId) return;
    const p = pointOf(e);
    const radius = tool === "eraser" ? brush + 3 : brush;
    drawSegment(bitsRef.current, d.x, d.y, p.x, p.y, radius, tool === "pen");
    d.x = p.x; d.y = p.y;
    paintBits(canvasRef.current, bitsRef.current);
  };

  const onPointerUp = (e) => {
    if (!drawingRef.current || drawingRef.current.id !== e.pointerId) return;
    drawingRef.current = null;
    commit();
  };

  const applyPhoto = (gray, levelKey) => {
    const cfg = CONTRASTS.find((c) => c.value === levelKey) || CONTRASTS[1];
    const mono = grayToMonoBitmap(gray, SKETCH_WIDTH, SKETCH_HEIGHT, { lo: cfg.lo, hi: cfg.hi });
    bitsRef.current = new Uint8Array(mono.bits);
    paintBits(canvasRef.current, bitsRef.current);
    onChange(encodeSketchBitmap(bitsRef.current));
  };

  const onFile = (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setError(null);
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      try {
        const gray = imageToGray(img);
        setPhotoGray(gray);
        applyPhoto(gray, contrast);
      } catch (err) {
        console.error("[scontrino] Conversione foto fallita:", err);
        setError("Impossibile incidere questa immagine.");
      } finally {
        URL.revokeObjectURL(url);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      setError("Il file scelto non è un'immagine leggibile.");
    };
    img.src = url;
  };

  const onContrast = (next) => {
    setContrast(next);
    if (photoGray) applyPhoto(photoGray, next);
  };

  const clear = () => {
    setPhotoGray(null);
    setError(null);
    bitsRef.current = new Uint8Array(ROW_BYTES * SKETCH_HEIGHT);
    paintBits(canvasRef.current, bitsRef.current);
    onChange("");
  };

  return (
    <div style={{ display: "grid", gap: 10, padding: 12, borderRadius: 14, border: `1.5px solid ${t.line}`, background: t.bg }}>
      <div style={{ fontSize: 14, color: t.inkSoft, lineHeight: 1.4, fontFamily: FONT }}>
        Disegna una firma o uno schizzo col dito, oppure scegli una foto: si trasforma subito in incisione per la carta termica.
      </div>
      <canvas
        ref={canvasRef}
        width={SKETCH_WIDTH}
        height={SKETCH_HEIGHT}
        aria-label="Lavagna incisione scontrino"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        style={{
          width: "100%",
          aspectRatio: `${SKETCH_WIDTH} / ${SKETCH_HEIGHT}`,
          background: "#fff",
          border: `1.5px dashed ${t.primary}`,
          borderRadius: 10,
          touchAction: "none",
          cursor: tool === "pen" ? "crosshair" : "cell",
          imageRendering: "pixelated",
          display: "block",
        }}
      />
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        <TillButton t={t} size={TOUCH} variant={tool === "pen" ? "primary" : "secondary"} icon={Pen} onClick={() => setTool("pen")}>Penna</TillButton>
        <TillButton t={t} size={TOUCH} variant={tool === "eraser" ? "primary" : "secondary"} icon={Eraser} onClick={() => setTool("eraser")}>Gomma</TillButton>
        <TillButton t={t} size={TOUCH} icon={ImagePlus} onClick={() => fileRef.current?.click()}>Incidi foto</TillButton>
        <TillButton t={t} size={TOUCH} variant="ghost" icon={Trash2} onClick={clear} disabled={!value}>Svuota</TillButton>
        <input ref={fileRef} type="file" accept="image/*" aria-label="Scegli foto da incidere" onChange={onFile} style={{ display: "none" }} />
      </div>
      <div style={{ display: "grid", gap: 6 }}>
        <span style={{ fontSize: 14, fontWeight: 600, color: t.inkSoft, fontFamily: FONT }}>Tratto</span>
        <Segmented t={t} label="Spessore tratto" value={brush} onChange={setBrush} options={[{ value: 1, label: "Fine" }, { value: 2, label: "Medio" }, { value: 4, label: "Spesso" }]} />
      </div>
      {photoGray && (
        <div style={{ display: "grid", gap: 6 }}>
          <span style={{ fontSize: 14, fontWeight: 600, color: t.inkSoft, fontFamily: FONT }}>Contrasto foto incisa</span>
          <Segmented t={t} label="Contrasto foto incisa" value={contrast} onChange={onContrast} options={CONTRASTS.map(({ value: v, label }) => ({ value: v, label }))} />
        </div>
      )}
      {error && <div role="alert" style={{ fontSize: 14, fontWeight: 600, color: "#b03a2e", fontFamily: FONT }}>{error}</div>}
    </div>
  );
}
