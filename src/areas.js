// Le altre aree viste da qui (common/areas.js): dove portano e come ci si va.
import site from "../site.config.js";
import { areasWith, sameSite } from "./common/areas.js";
import { STAFF_URL, haccpLink } from "./haccpLink";
import { assistantLink } from "./assistantLink";
import { leaveArea } from "./common/areaMotion.js";
import { openAssistant } from "./assistantWidget";
import { openApp } from "./appAccess";

export const MY_AREA = "menu";

export const areasFor = (email) => areasWith({ menu: STAFF_URL, haccp: haccpLink(email), assistente: site.assistantUrl && assistantLink(email) });

/** Si apre un'altra area. L'assistente, se si può, sopra la schermata: chiudendolo si è dov'era. */
export function openArea({ id, href }) {
  if (id === "assistente" && openAssistant()) return;
  leaveArea(MY_AREA, id, () => (sameSite(href, window.location.href) ? window.location.assign(href) : openApp(id, href)));
}
