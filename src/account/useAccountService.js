import { useEffect, useState } from "react";
import { accountService } from "../accountData";

/** Cosa è collegato: { accesso, email }. Spento finché non si sa. */
export function useAccountService() {
  const [service, setService] = useState({ accesso: false, email: false });
  useEffect(() => {
    let live = true;
    accountService().then((s) => { if (live) setService(s); });
    return () => { live = false; };
  }, []);
  return service;
}
