// Lo schermo resta acceso mentre si prende una comanda: con il telefono in una
// mano e i clienti che pensano, non deve spegnersi. Fuori di lì torna normale.
import { useEffect } from "react";
import { tellAndroid } from "./common/androidApp";

export function useKeepAwake() {
  useEffect(() => {
    if (tellAndroid("keepAwake", { on: true })) return () => { tellAndroid("keepAwake", { on: false }); };
    if (!navigator.wakeLock) return undefined;
    let lock = null;
    let left = false;
    // Il browser lo toglie da solo quando si cambia app: tornando si richiede.
    const ask = async () => {
      if (document.hidden) return;
      try {
        const got = await navigator.wakeLock.request("screen");
        if (left) got.release(); else lock = got;
      } catch { /* batteria scarica o non permesso: lo schermo si spegne come sempre */ }
    };
    ask();
    document.addEventListener("visibilitychange", ask);
    return () => {
      left = true;
      document.removeEventListener("visibilitychange", ask);
      lock?.release().catch(() => {});
    };
  }, []);
}
