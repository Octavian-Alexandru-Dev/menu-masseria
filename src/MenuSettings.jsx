// Settings of the menu editor (TillMenu.jsx > "Impostazioni"), the same on
// the till (side panel) and on phones (full-screen pages): everything about
// the menu that isn't a dish or a category.
//
//  - Locale e grafica: name, place, opening line, footer note, theme;
//  - Coperto e ricerca: cover charge per person, dish search on/off;
//  - Ordini e prenotazioni: quick discounts, booking times
//    (core/orderingOptions.js);
//  - Sala e tavoli: the standard room, drawn on the map (RoomEditor.jsx);
//  - Preparazioni: how many of each thing per person (core/prospetto.js);
//  - Link e social: review buttons and social/shop links in the footer;
//  - Traduzioni: automatic translation of the missing texts, every text
//    correctable by hand, a language removed;
//  - Novità sul sito: events, offers and notices shown in "In evidenza" on
//    the landing page (src/core/siteNews.js, siteNewsData.js);
//  - Personale: who can sign in to the staff area, and with which role
//    (new accounts are created right here, see staffData.js), plus who is
//    the owner;
//  - Blocco cassa: the till's PIN lock (TillLock.jsx);
//  - Stampa stato HACCP: days and time of the till's HACCP status ticket
//    (haccpPrint.js), plus "Stampa ora";
//  - Stampa del menù: printable version (PDF from the browser's print);
//  - Backup: download the whole menu as JSON, restore it.
//
// As everywhere in the editor: form edits apply only on "Salva" and write
// only what changed since the page opened (menuEdit.js, one transaction on
// the menu as it is on the server — MenuApp.jsx > handlePatch).
import React from "react";
import RoomEditor from "./RoomEditor";
import IdentityPanel from "./settings/IdentityPanel";
import CopertoPanel from "./settings/CopertoPanel";
import OrderingPanel from "./settings/OrderingPanel";
import PreparationsPanel from "./settings/PreparationsPanel";
import LinksPanel from "./settings/LinksPanel";
import TranslationsPanel from "./settings/TranslationsPanel";
import StaffPanel from "./settings/StaffPanel";
import TillLockPanel from "./settings/TillLockPanel";
import NewsPanel from "./settings/NewsPanel";
import HaccpPrintPanel from "./settings/HaccpPrintPanel";
import PrintPanel from "./settings/PrintPanel";
import BackupPanel from "./settings/BackupPanel";
import {
  Store, Coins, Link2, Languages, Users, Printer, DatabaseBackup, Eye, ChevronRight, KeyRound, ClipboardCheck, Megaphone, CalendarClock, ChefHat, Map as MapIcon,
} from "lucide-react";
import { LANGUAGES, countMissingTranslations } from "./shared";
import { FONT, STATUS, SidePanel } from "./TillUi";
import { PanelHeader } from "./settings/SettingsUi";

// Una pagina nuova è una voce qui, con il suo file in settings/.
const PAGES = [
  { key: "identity", label: "Locale e grafica", description: "Nome, località, frasi del menù, colori", icon: Store, Panel: IdentityPanel },
  { key: "coperto", label: "Coperto e ricerca", description: "Coperto a persona, ricerca dei piatti", icon: Coins, Panel: CopertoPanel },
  { key: "ordering", label: "Ordini e prenotazioni", description: "Sconti rapidi, orari prenotabili", icon: CalendarClock, Panel: OrderingPanel },
  { key: "room", label: "Sala e tavoli", description: "La piantina: tavoli, posti, panche, arredi", icon: MapIcon, Panel: RoomEditor },
  { key: "preparations", label: "Preparazioni", description: "Quante cose preparare a persona, nel prospetto per la cucina", icon: ChefHat, Panel: PreparationsPanel },
  { key: "links", label: "Link e social", description: "Recensioni, Instagram, Facebook, shop", icon: Link2, Panel: LinksPanel },
  { key: "translations", label: "Traduzioni", description: "Inglese, spagnolo, tedesco, francese", icon: Languages, Panel: TranslationsPanel },
  { key: "news", label: "Novità sul sito", description: "Serate, offerte e avvisi in evidenza sulla pagina principale", icon: Megaphone, Panel: NewsPanel },
  { key: "staff", label: "Personale", description: "Chi accede all'area riservata e con quale ruolo", icon: Users, Panel: StaffPanel },
  { key: "tillLock", label: "Blocco cassa", description: "PIN per sbloccare la cassa, dopo quanto si blocca", icon: KeyRound, Panel: TillLockPanel },
  { key: "haccpPrint", label: "Stampa stato HACCP", description: "Scontrino dei registri HACCP alla cassa: giorni e ora", icon: ClipboardCheck, Panel: HaccpPrintPanel },
  { key: "print", label: "Stampa del menù", description: "Versione da stampare o salvare in PDF", icon: Printer, Panel: PrintPanel },
  { key: "backup", label: "Backup", description: "Scarica o ripristina tutto il menù", icon: DatabaseBackup, Panel: BackupPanel },
];

function HubRow({ t, icon: Icon, label, description, badge, onClick }) {
  return (
    <button type="button" onClick={onClick} className="mdp-btn" style={{
      display: "flex", alignItems: "center", gap: 14, width: "100%", minHeight: 68, padding: "10px 14px",
      borderRadius: 14, border: `1.5px solid ${t.line}`, background: t.card, color: t.ink, textAlign: "left", cursor: "pointer", fontFamily: FONT,
    }}>
      <span style={{ width: 40, height: 40, borderRadius: 12, background: `${t.primary}14`, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
        <Icon size={21} color={t.primary} />
      </span>
      <span style={{ flex: 1, minWidth: 0 }}>
        <span style={{ display: "block", fontSize: 17, fontWeight: 600 }}>{label}</span>
        {description && <span style={{ display: "block", fontSize: 14, color: t.inkSoft, marginTop: 2 }}>{description}</span>}
      </span>
      {badge && <span style={{ fontSize: 13, fontWeight: 700, color: STATUS.waiting, whiteSpace: "nowrap" }}>{badge}</span>}
      <ChevronRight size={20} color={t.inkSoft} />
    </button>
  );
}

function SettingsHub({ t, menu, sheet, onOpen, onClose, onPreview }) {
  const missing = LANGUAGES.filter((l) => l.code !== "it").reduce((s, l) => s + countMissingTranslations(menu, menu.translations?.[l.code]), 0);
  return (
    <SidePanel t={t} sheet={sheet} label="Impostazioni del menù"
      header={<PanelHeader t={t} title="Impostazioni del menù" onBack={onClose} backLabel={sheet ? "Piatti" : "Categoria"} />}>
      <div style={{ display: "grid", gap: 10, paddingTop: 6 }}>
        {PAGES.map((p) => (
          <HubRow key={p.key} t={t} icon={p.icon} label={p.label} description={p.description}
            badge={p.key === "translations" && missing > 0 ? `${missing} da tradurre` : null}
            onClick={() => onOpen(p.key)} />
        ))}
        {onPreview && (
          <HubRow t={t} icon={Eye} label="Vedi il menù dei clienti" description="Apre il menù pubblico com'è adesso" onClick={onPreview} />
        )}
      </div>
    </SidePanel>
  );
}

// page: null (the list) or one of PAGES' keys. admin: { onPatch, onRestore, onExit? }.
export default function MenuSettings({ t, menu, admin, page, onPage, onClose, sheet }) {
  const Panel = PAGES.find((p) => p.key === page)?.Panel;
  if (!Panel) return <SettingsHub t={t} menu={menu} sheet={sheet} onOpen={onPage} onClose={onClose} onPreview={admin.onExit} />;
  return <Panel t={t} menu={menu} onPatch={admin.onPatch} onRestore={admin.onRestore} onBack={() => onPage(null)} sheet={sheet} />;
}
