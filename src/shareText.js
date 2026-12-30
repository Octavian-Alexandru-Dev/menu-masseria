// Mandare un testo a qualcuno: la finestra «Condividi» del telefono (WhatsApp,
// messaggi…), o WhatsApp dove non c'è. Il destinatario lo sceglie la persona.
export async function shareText(text) {
  if (navigator.share) {
    try { await navigator.share({ text }); return; } catch (err) { if (err.name === "AbortError") return; }
  }
  window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, "_blank", "noopener");
}
