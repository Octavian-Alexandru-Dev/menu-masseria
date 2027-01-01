// Cronologia delle novità e delle versioni di tutto l'ecosistema
// (Sala e menù, HACCP, Assistente). Si apre da Profilo (telefono) e da
// Impostazioni del menù (cassa), così tutto il personale vede cosa cambia.
import React, { useEffect, useState } from "react";
import { Sparkles } from "lucide-react";
import { FONT, STATUS, SidePanel, StatusPill, TOUCH } from "../TillUi";
import { PanelHeader } from "../settings/SettingsUi";
import {
  CHANGELOG_APPS, CHANGE_KINDS, ECOSYSTEM_VERSION, appLabel, formatReleaseDate, markVersionSeen, releasesFor,
} from "../common/changelog.js";

const KIND_COLOR = {
  novita: STATUS.ok,
  miglioramento: STATUS.waiting,
  correzione: STATUS.info,
};

function ReleaseCard({ t, release, current }) {
  const groups = Object.entries(CHANGE_KINDS)
    .map(([kind, label]) => ({ kind, label, items: release.changes.filter((c) => c.kind === kind) }))
    .filter((g) => g.items.length > 0);
  return (
    <article
      aria-label={`Versione ${release.version}: ${release.title}`}
      style={{
        display: "grid", gap: 12, padding: 16, borderRadius: 16,
        border: `1.5px solid ${current ? t.primary : t.line}`, background: t.card, fontFamily: FONT,
      }}
    >
      <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
        <span style={{ fontSize: 16, fontWeight: 800, color: t.primary }}>v{release.version}</span>
        {current && <StatusPill color={STATUS.ok}>Versione attuale</StatusPill>}
        <span style={{ fontSize: 14, color: t.inkSoft, marginLeft: "auto" }}>{formatReleaseDate(release.date)}</span>
      </div>
      <div>
        <h3 style={{ margin: 0, fontSize: 18, fontWeight: 700, lineHeight: 1.3, color: t.ink }}>{release.title}</h3>
        <p style={{ margin: "4px 0 0", fontSize: 15, lineHeight: 1.45, color: t.inkSoft }}>{release.summary}</p>
      </div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
        {release.apps.map((app) => (
          <span key={app} style={{
            fontSize: 13, fontWeight: 600, padding: "3px 9px", borderRadius: 999,
            background: `${t.primary}14`, color: t.ink, border: `1px solid ${t.line}`,
          }}>{appLabel(app)}</span>
        ))}
      </div>
      <div style={{ display: "grid", gap: 10 }}>
        {groups.map((g) => (
          <div key={g.kind} style={{ display: "grid", gap: 6 }}>
            <div><StatusPill color={KIND_COLOR[g.kind] || t.primary}>{g.label}</StatusPill></div>
            <ul style={{ margin: 0, paddingLeft: 20, display: "grid", gap: 6, fontSize: 15, lineHeight: 1.45, color: t.ink }}>
              {g.items.map((c) => <li key={c.text}>{c.text}</li>)}
            </ul>
          </div>
        ))}
      </div>
    </article>
  );
}

export default function ChangelogPage({ t, sheet = true, backLabel = "Profilo", onBack, initialApp = "all" }) {
  const [app, setApp] = useState(initialApp);
  useEffect(() => { markVersionSeen(); }, []);
  const list = releasesFor(app);

  return (
    <SidePanel
      t={t}
      sheet={sheet}
      label="Novità e versioni"
      header={<PanelHeader t={t} title="Novità e versioni" subtitle={`Versione attuale ${ECOSYSTEM_VERSION} · Sala, HACCP e Assistente`} onBack={onBack} backLabel={backLabel} />}
    >
      <div style={{ display: "grid", gap: 14, paddingTop: 6 }}>
        <div role="group" aria-label="Filtra per app" style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
          {CHANGELOG_APPS.map((opt) => {
            const active = app === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                aria-pressed={active}
                onClick={() => setApp(opt.id)}
                className="mdp-btn"
                style={{
                  minHeight: TOUCH, padding: "0 14px", borderRadius: 12, fontFamily: FONT, fontSize: 15, fontWeight: 700,
                  cursor: "pointer", border: `1.5px solid ${active ? t.primary : t.line}`,
                  background: active ? t.primary : t.card, color: active ? t.bg : t.ink,
                }}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
        {list.length === 0 ? (
          <p style={{ margin: 0, fontSize: 15, color: t.inkSoft, display: "flex", alignItems: "center", gap: 8 }}>
            <Sparkles size={18} aria-hidden="true" /> Nessun aggiornamento per questa selezione.
          </p>
        ) : (
          list.map((release) => (
            <ReleaseCard key={release.version} t={t} release={release} current={release.version === ECOSYSTEM_VERSION} />
          ))
        )}
      </div>
    </SidePanel>
  );
}
