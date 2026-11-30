// COPIA da HACCP-Control/src/ui/receiptCow.js: non modificarla qui. Si cambia
// nell'HACCP e si ricopia (vedi src/haccp/README.md).
// La mucca dello scontrino dello stato HACCP (anonima): tre espressioni
// secondo lo stato dei registri (core/statusReport.js → mood):
// "happy" tutto compilato, "sad" voci da fare, "worst" registri fermi.
//
// Disegnata in punti della stampante della cassa (203 dpi, 512 punti su
// 42 colonne) e ridotta a 1 bit come il logo del preconto, così
// l'anteprima è uguale alla carta. Solo browser (canvas): la usano
// l'anteprima dell'HACCP e la stazione di stampa del menù (copia).

export const COW_DOTS = 320; // larghezza in punti stampante
export const COW_LABELS = {
  happy: "Mucca felice con gli occhi sorridenti",
  sad: "Mucca triste con una lacrima",
  worst: "Mucca disperata che piange sotto la pioggia",
};

export function drawCow(mood, doc = document) {
  const S = 1.25, W = Math.round(256 * S), H = Math.round(272 * S);
  const c = doc.createElement("canvas"); c.width = W; c.height = H;
    const x = c.getContext("2d");
  x.fillStyle = "#fff"; x.fillRect(0, 0, W, H);
  x.scale(S, S);
  x.lineWidth = 5; x.lineJoin = "round"; x.lineCap = "round"; x.strokeStyle = "#000";
  const ink = () => { x.fillStyle = "#000"; }, paper = () => { x.fillStyle = "#fff"; };
  const dy = 22; x.translate(0, dy);

  // corna
  const horn = (m) => { x.save(); if (m) { x.translate(256, 0); x.scale(-1, 1); }
    x.beginPath(); x.moveTo(94, 84); x.quadraticCurveTo(66, 74, 70, 40); x.quadraticCurveTo(84, 62, 108, 74); x.closePath(); paper(); x.fill(); x.stroke(); x.restore(); };
  horn(false); horn(true);
  // orecchie
  const ear = (m) => { x.save(); if (m) { x.translate(256, 0); x.scale(-1, 1); }
    x.translate(66, mood === "happy" ? 104 : 116); x.rotate(mood === "happy" ? -0.3 : mood === "sad" ? 0.5 : 0.75);
    x.beginPath(); x.ellipse(0, 0, 32, 13, 0, 0, Math.PI * 2); paper(); x.fill(); x.stroke();
    x.beginPath(); x.ellipse(5, 0, 17, 5.5, 0, 0, Math.PI * 2); ink(); x.fill(); x.restore(); };
  ear(false); ear(true);
  // testa
  const headPath = () => { x.beginPath(); x.roundRect(72, 72, 112, 128, 52); };
  headPath(); paper(); x.fill();
  x.save(); headPath(); x.clip(); ink();
  x.beginPath(); x.ellipse(92, 92, 26, 19, 0.35, 0, Math.PI * 2); x.fill();
  x.beginPath(); x.ellipse(184, 150, 18, 26, 0.2, 0, Math.PI * 2); x.fill();
  x.restore(); headPath(); x.stroke();
  // ciuffo
  x.lineWidth = 4; x.beginPath(); x.moveTo(112, 80); x.lineTo(118, 64); x.lineTo(125, 77); x.lineTo(131, 60); x.lineTo(137, 77); x.lineTo(144, 65); x.lineTo(146, 80); x.stroke(); x.lineWidth = 5;
  // muso
  x.beginPath(); x.ellipse(128, 188, 50, 30, 0, 0, Math.PI * 2); paper(); x.fill(); x.stroke();
  ink(); x.beginPath(); x.ellipse(110, 182, 6, 9, -0.2, 0, Math.PI * 2); x.fill(); x.beginPath(); x.ellipse(146, 182, 6, 9, 0.2, 0, Math.PI * 2); x.fill();
  // occhi e sopracciglia
  const EY = 132;
  if (mood === "happy") {
    for (const ex of [106, 150]) { x.beginPath(); x.arc(ex, EY + 6, 10, Math.PI * 1.05, Math.PI * 1.95); x.stroke(); }
  } else {
    const r = mood === "sad" ? 7 : 9;
    for (const ex of [106, 150]) { ink(); x.beginPath(); x.arc(ex, EY, r, 0, Math.PI * 2); x.fill(); paper(); x.beginPath(); x.arc(ex - 2, EY - 3, 2.6, 0, Math.PI * 2); x.fill(); }
    const lift = mood === "sad" ? 8 : 14; x.lineWidth = 4;
    x.beginPath(); x.moveTo(94, EY - 14); x.lineTo(116, EY - 14 - lift); x.stroke();
    x.beginPath(); x.moveTo(162, EY - 14); x.lineTo(140, EY - 14 - lift); x.stroke(); x.lineWidth = 5;
  }
  // bocca
  if (mood === "happy") {
    ink(); x.beginPath(); x.arc(128, 198, 15, 0.08 * Math.PI, 0.92 * Math.PI); x.closePath(); x.fill();
  } else if (mood === "sad") {
    x.beginPath(); x.arc(128, 214, 12, 1.2 * Math.PI, 1.8 * Math.PI); x.stroke();
  } else {
    x.lineWidth = 4; x.beginPath(); x.moveTo(108, 206); for (let i = 1; i <= 8; i++) x.lineTo(108 + i * 5, i % 2 ? 201 : 207); x.stroke(); x.lineWidth = 5;
  }
  // campanaccio
  x.beginPath(); x.moveTo(113, 244); x.lineTo(118, 226); x.quadraticCurveTo(128, 214, 138, 226); x.lineTo(143, 244); x.closePath(); paper(); x.fill(); x.stroke();
  ink(); x.beginPath(); x.arc(128, 247, 4.5, 0, Math.PI * 2); x.fill();

  const drop = (px, py, s) => { x.beginPath(); x.moveTo(px, py - 9 * s); x.quadraticCurveTo(px + 7 * s, py + 1 * s, px, py + 5 * s); x.quadraticCurveTo(px - 7 * s, py + 1 * s, px, py - 9 * s); paper(); x.fill(); x.lineWidth = 3; x.stroke(); x.lineWidth = 5; };
  if (mood === "happy") {
    const star = (sx, sy, s) => { ink(); x.beginPath(); x.moveTo(sx, sy - s); x.quadraticCurveTo(sx, sy, sx + s, sy); x.quadraticCurveTo(sx, sy, sx, sy + s); x.quadraticCurveTo(sx, sy, sx - s, sy); x.quadraticCurveTo(sx, sy, sx, sy - s); x.fill(); };
    star(34, 66, 12); star(222, 56, 14); star(26, 168, 9); star(232, 164, 10); star(48, 112, 6);
  }
  if (mood === "sad") drop(98, 154, 1);
  if (mood === "worst") {
    // lacrime a fiume
    x.lineWidth = 4;
    for (const [sx, dir] of [[100, -1], [156, 1]]) { x.beginPath(); x.moveTo(sx, EY + 10); x.quadraticCurveTo(sx + dir * 6, EY + 30, sx + dir * 2, EY + 46); x.stroke(); }
    x.lineWidth = 5;
    drop(52, 170, 1); drop(204, 176, 1); drop(36, 128, 0.8); drop(220, 132, 0.8);
    // nuvola nera con pioggia
    x.translate(0, -dy); ink();
    for (const [cx, cy, r] of [[104, 26, 16], [128, 18, 20], [154, 26, 16], [118, 32, 14], [142, 32, 14]]) { x.beginPath(); x.arc(cx, cy, r, 0, Math.PI * 2); x.fill(); }
    x.fillRect(96, 26, 64, 20);
    x.lineWidth = 3; for (const rx of [102, 118, 134, 150]) { x.beginPath(); x.moveTo(rx, 52); x.lineTo(rx - 4, 62); x.stroke(); }
  }

  // riduzione a 1 bit (soglia), più le guance retinate come i grigi del logo
  x.setTransform(1, 0, 0, 1, 0, 0);
  const img = x.getImageData(0, 0, W, H), d = img.data;
  for (let i = 0; i < d.length; i += 4) { const v = (d[i] * 0.3 + d[i + 1] * 0.59 + d[i + 2] * 0.11) < 150 ? 0 : 255; d[i] = d[i + 1] = d[i + 2] = v; d[i + 3] = 255; }
  if (mood === "happy") {
    for (const [bx, by] of [[90, 152], [166, 152]]) {
      const cx = bx * S, cy = (by + dy) * S, r = 10 * S;
      for (let py = Math.floor(cy - r); py <= cy + r; py++) for (let px = Math.floor(cx - r); px <= cx + r; px++) {
        if ((px - cx) ** 2 + (py - cy) ** 2 > r * r || (px + py) % 3) continue; const k = (py * W + px) * 4; if (d[k] === 255) d[k] = d[k + 1] = d[k + 2] = 0; }
    }
  }
  x.putImageData(img, 0, 0);
  return c;
}
