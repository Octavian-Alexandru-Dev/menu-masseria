// L'azione principale di una schermata sul telefono: un pulsante fisso sopra la
// barra in basso, sempre nello stesso posto, a portata di pollice. Finché c'è,
// chi mette altri pulsanti fissi (l'assistente) gli sta sopra.
import React from "react";
import { FONT } from "./common/look.js";

export const FLOATING_SPACE = 72;

let shown = 0;
const watchers = new Set();
const count = (n) => { shown += n; watchers.forEach((tell) => tell()); };
const watch = (tell) => { watchers.add(tell); return () => watchers.delete(tell); };
export const useFloatingAction = () => React.useSyncExternalStore(watch, () => shown > 0);

export function FloatingAction({ t, icon: Icon, onClick, children }) {
  React.useEffect(() => { count(1); return () => count(-1); }, []);
  return (
    <button type="button" onClick={onClick} className="mdp-btn" style={{
      position: "fixed", right: 16, bottom: "calc(var(--mdp-bottom-nav, 0px) + 16px)", zIndex: 30,
      minHeight: 60, padding: "0 22px 0 18px", borderRadius: 18, border: "none", background: t.primary, color: t.bg,
      fontSize: 17, fontWeight: 700, fontFamily: FONT, cursor: "pointer", display: "flex", alignItems: "center", gap: 10,
      boxShadow: "0 6px 18px rgba(0,0,0,0.22)",
    }}>
      <Icon size={24} strokeWidth={2.5} /> {children}
    </button>
  );
}
