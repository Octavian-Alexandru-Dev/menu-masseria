// Quanto è grande tutta l'interfaccia su questo dispositivo
// (common/displayZoom.js). Un livello si vede subito, sulla pagina stessa, prima
// di decidere: «Salva» lo tiene, tornando indietro resta quello di prima. Al
// computer c'è lo zoom del browser, e la pagina lo dice.
import React, { useState } from "react";
import { ZOOM_LEVELS, zoomLabel, getSavedZoom, saveZoom, applyZoom, zoomSupported } from "../common/displayZoom.js";
import { TillButton, SidePanel, Segmented, SectionTitle } from "../TillUi";
import { PanelHeader } from "../settings/SettingsUi";

export default function ZoomPage({ t, backLabel, onClose, onSaved }) {
  const supported = zoomSupported();
  const [saved] = useState(getSavedZoom);
  const [value, setValue] = useState(saved);
  const choose = (zoom) => { setValue(zoom); applyZoom(zoom); };
  const cancel = () => { applyZoom(saved); onClose(); };
  const save = () => { saveZoom(value); onSaved(); };
  return (
    <SidePanel
      t={t}
      sheet
      label="Zoom"
      header={<PanelHeader t={t} title="Zoom" onBack={cancel} backLabel={backLabel} />}
      footer={supported && (
        <TillButton t={t} variant="primary" size={60} disabled={value === saved} onClick={save}>
          {value === saved ? `Zoom ${zoomLabel(saved)} salvato` : `Salva zoom ${zoomLabel(value)}`}
        </TillButton>
      )}
    >
      <div style={{ maxWidth: 560, margin: "0 auto", display: "grid", gap: 16, paddingTop: 4, fontSize: 16, lineHeight: 1.45 }}>
        {supported ? (
          <>
            <p style={{ margin: 0 }}>
              Ingrandisci o rimpicciolisci testi e pulsanti di tutta l'app, solo su questo dispositivo.
              L'anteprima è immediata: premi «Salva» per tenerla anche le prossime volte.
            </p>
            <SectionTitle t={t}>Livello di zoom</SectionTitle>
            <Segmented t={t} label="Livello di zoom" value={value} onChange={choose}
              options={ZOOM_LEVELS.map((zoom) => ({ value: zoom, label: zoom === 1 ? "100% · normale" : zoomLabel(zoom) }))} />
            <p style={{ margin: 0, fontSize: 14, color: t.inkSoft }}>
              Più grande è più facile da leggere; più piccolo mostra più cose insieme. Su un tablet, ingrandendo
              si passa alla disposizione del telefono (una colonna).
            </p>
          </>
        ) : (
          <p role="status" style={{ margin: 0 }}>
            Su un computer usa lo zoom del browser: <b>Ctrl</b> e <b>+</b> o <b>−</b> (<b>⌘</b> su Mac).
            Questa impostazione serve su telefoni e tablet, dove il browser non ha uno zoom.
          </p>
        )}
      </div>
    </SidePanel>
  );
}
