// Navigazione gerarchica delle Impostazioni in stile Impostazioni di macOS:
//  - Livello 1: barra di ricerca istantanea + 6 categorie a icone colorate
//  - Livello 2: le sottocategorie della categoria scelta (con ritorno pulito)
// Condivisa tra telefono (pagina intera) e cassa (barra laterale).
import React from "react";
import { ChevronRight, Search, X } from "lucide-react";
import { searchSettings, settingsByCategory } from "../core/settingsTree";
import { FONT, STATUS, TOUCH, SidePanel, tillInputStyle } from "../TillUi";
import { HubRow, PanelHeader } from "./SettingsUi";

function CategoryBadge({ icon: Icon, accent }) {
  return (
    <span aria-hidden="true" style={{
      width: 40, height: 40, borderRadius: 11, background: accent, color: "#fff",
      display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0,
      boxShadow: "0 2px 6px rgba(0,0,0,0.12)",
    }}>
      <Icon size={21} strokeWidth={2.2} />
    </span>
  );
}

function CategoryRow({ t, cat, icon, badge, onClick }) {
  const preview = cat.items.map((it) => it.label).join(" · ");
  return (
    <button type="button" onClick={onClick} className="mdp-btn" style={{
      display: "flex", alignItems: "center", gap: 14, width: "100%", minHeight: 74, padding: "12px 14px",
      borderRadius: 14, border: `1.5px solid ${t.line}`, background: t.card, color: t.ink,
      textAlign: "left", cursor: "pointer", fontFamily: FONT,
    }}>
      <CategoryBadge icon={icon} accent={cat.accent} />
      <span style={{ flex: 1, minWidth: 0 }}>
        <span style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          <span style={{ fontSize: 17, fontWeight: 700 }}>{cat.label}</span>
          {badge && (
            <span style={{ fontSize: 12, fontWeight: 700, color: "#fff", background: STATUS.waiting, borderRadius: 10, padding: "2px 8px" }}>
              {badge}
            </span>
          )}
        </span>
        <span style={{ display: "block", fontSize: 13.5, color: t.inkSoft, marginTop: 3, lineHeight: 1.35 }}>
          {preview}
        </span>
      </span>
      <ChevronRight size={20} color={t.inkSoft} style={{ flexShrink: 0 }} />
    </button>
  );
}

export default function SettingsHub({
  t, sheet, availableKeys, categoryIcons, itemIcons, descriptions = {}, badges = {},
  categoryId, onSelectCategory, query, onQuery, onOpenItem, onClose,
}) {
  const groups = settingsByCategory(availableKeys);
  const activeGroup = categoryId ? groups.find((g) => g.id === categoryId) : null;
  const searching = query.trim().length > 0;
  const hits = searching ? searchSettings(query, availableKeys) : [];
  const input = tillInputStyle(t);

  // Livello 2: sottocategorie della categoria aperta
  if (activeGroup && !searching) {
    const CatIcon = categoryIcons[activeGroup.id];
    return (
      <SidePanel
        t={t}
        sheet={sheet}
        label={activeGroup.label}
        header={(
          <PanelHeader
            t={t}
            title={activeGroup.label}
            subtitle={activeGroup.description}
            onBack={() => onSelectCategory(null)}
            backLabel="Impostazioni"
          />
        )}
      >
        <div style={{ display: "grid", gap: 10, paddingTop: 8 }}>
          <div style={{
            display: "flex", alignItems: "center", gap: 12, padding: "10px 12px", borderRadius: 12,
            background: `${activeGroup.accent}12`, border: `1px solid ${activeGroup.accent}33`, fontFamily: FONT,
          }}>
            {CatIcon && <CategoryBadge icon={CatIcon} accent={activeGroup.accent} />}
            <div style={{ minWidth: 0 }}>
              <div style={{ fontSize: 14, fontWeight: 700, color: t.ink }}>{activeGroup.items.length} {activeGroup.items.length === 1 ? "sezione" : "sezioni"}</div>
              <div style={{ fontSize: 13, color: t.inkSoft }}>{activeGroup.description}</div>
            </div>
          </div>

          {activeGroup.items.map((item) => (
            <HubRow
              key={item.key}
              t={t}
              icon={itemIcons[item.key]}
              label={item.label}
              description={descriptions[item.key] || item.description}
              badge={badges[item.key] || null}
              onClick={() => onOpenItem(item.key, { fromCategory: activeGroup.id })}
            />
          ))}
        </div>
      </SidePanel>
    );
  }

  // Livello 1: barra di ricerca + 6 categorie (o risultati di ricerca istantanei)
  return (
    <SidePanel
      t={t}
      sheet={sheet}
      label="Impostazioni del menù"
      header={<PanelHeader t={t} title="Impostazioni del menù" onBack={onClose} backLabel={sheet ? "Piatti" : "Categoria"} />}
    >
      <div style={{ display: "grid", gap: 12, paddingTop: 6 }}>
        <div style={{ position: "relative", display: "flex", alignItems: "center" }}>
          <Search size={19} color={t.inkSoft} aria-hidden="true" style={{ position: "absolute", left: 14, pointerEvents: "none" }} />
          <input
            type="text"
            role="searchbox"
            aria-label="Cerca un'impostazione"
            placeholder="Cerca (es. PIN, QR, stampa, traduzioni…)"
            value={query}
            onChange={(e) => onQuery(e.target.value)}
            style={{ ...input, paddingLeft: 42, paddingRight: searching ? 48 : 14 }}
          />
          {searching && (
            <button
              type="button"
              aria-label="Svuota ricerca impostazioni"
              onClick={() => onQuery("")}
              className="mdp-btn"
              style={{
                position: "absolute", right: 4, width: TOUCH, height: TOUCH, border: "none",
                background: "none", color: t.inkSoft, cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center",
              }}
            >
              <X size={20} />
            </button>
          )}
        </div>

        {searching ? (
          <div role="region" aria-label="Risultati ricerca impostazioni" style={{ display: "grid", gap: 10 }}>
            {hits.length === 0 ? (
              <div role="status" style={{ padding: 20, textAlign: "center", color: t.inkSoft, fontSize: 15, fontFamily: FONT }}>
                Nessuna impostazione trovata per «{query.trim()}».
              </div>
            ) : (
              hits.map((item) => (
                <HubRow
                  key={item.key}
                  t={t}
                  icon={itemIcons[item.key]}
                  label={item.label}
                  description={`${item.categoryMeta?.label || ""} · ${descriptions[item.key] || item.description}`}
                  badge={badges[item.key] || null}
                  onClick={() => onOpenItem(item.key, { fromCategory: item.category })}
                />
              ))
            )}
          </div>
        ) : (
          <div role="list" aria-label="Categorie impostazioni" style={{ display: "grid", gap: 10 }}>
            {groups.map((cat) => {
              const catBadge = cat.items.map((it) => badges[it.key]).find(Boolean) || null;
              return (
                <div key={cat.id} role="listitem">
                  <CategoryRow
                    t={t}
                    cat={cat}
                    icon={categoryIcons[cat.id]}
                    badge={catBadge}
                    onClick={() => onSelectCategory(cat.id)}
                  />
                </div>
              );
            })}
          </div>
        )}
      </div>
    </SidePanel>
  );
}
