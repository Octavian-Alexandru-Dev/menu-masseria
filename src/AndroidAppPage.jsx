// Profilo › Installa l'app Android, o Aggiorna l'app: tre passi e un pulsante.
import React from "react";
import { Download } from "lucide-react";
import site from "../site.config.js";
import { FONT, SidePanel, TillButton } from "./TillUi";
import { HubRow, PanelHeader } from "./settings/SettingsUi";
import { ANDROID_STEPS } from "./core/androidApp.js";

const TEXT = {
  install: { title: "Installa l'app Android", row: "Un'icona sul telefono, con voce, foto e vibrazione", button: "Scarica l'app" },
  update: { title: "Aggiorna l'app", row: "È pronta una versione nuova dell'app sul telefono", button: "Scarica l'aggiornamento" },
};

/** offer: useAndroidRelease */
export function AndroidAppRow({ t, offer, onClick }) {
  const text = TEXT[offer.kind];
  return <HubRow t={t} icon={Download} label={text.title} description={text.row} badge={offer.kind === "update" ? "Nuova" : null} onClick={onClick} />;
}

export function AndroidAppPage({ t, offer, onBack, backLabel }) {
  const text = TEXT[offer.kind];
  return (
    <SidePanel t={t} sheet label={text.title} header={<PanelHeader t={t} title={text.title} subtitle={`${site.androidApp.name} · versione ${offer.version}`} onBack={onBack} backLabel={backLabel} />}
      footer={<a href={offer.url} style={{ textDecoration: "none", display: "grid" }}><TillButton t={t} variant="primary" size={60} icon={Download} tabIndex={-1} style={{ pointerEvents: "none" }}>{text.button}</TillButton></a>}>
      <ol style={{ margin: "6px 0 0", padding: 0, listStyle: "none", display: "grid", gap: 14, fontFamily: FONT }}>
        {ANDROID_STEPS[offer.kind].map((step, i) => (
          <li key={step} style={{ display: "flex", gap: 14, alignItems: "center", padding: 14, borderRadius: 14, border: `1.5px solid ${t.line}`, background: t.card, fontSize: 17, lineHeight: 1.4 }}>
            <span aria-hidden="true" style={{ display: "grid", placeItems: "center", width: 40, height: 40, borderRadius: 40, background: t.primary, color: t.bg, fontSize: 19, fontWeight: 800, flexShrink: 0 }}>{i + 1}</span>
            {step}
          </li>
        ))}
      </ol>
    </SidePanel>
  );
}
