// Settings of the menu editor (TillMenu.jsx > "Impostazioni"), the same on
// the till (side panel) and on phones (full-screen pages): everything about
// the menu that isn't a dish or a category.
//
//  - Locale e grafica: name, place, opening line, footer note, theme;
//  - Coperto e ricerca: cover charge per person, dish search on/off;
//  - Ordini e prenotazioni: quick discounts, booking times
//    (core/orderingOptions.js);
//  - Assistente clienti: answers customers who write or call when nobody
//    can (core/customerAssistant.js, docs/canali-clienti.md), with a trial chat;
//  - Sala e tavoli: the standard room, drawn on the map (RoomEditor.jsx);
//  - Preparazioni: how many of each thing per person (core/prospetto.js);
//  - Tipi di ospite: colour and icon of the chairs on the map (core/seatKinds.js);
//  - Link e social: review buttons and social/shop links in the footer;
//  - Traduzioni: automatic translation of the missing texts, every text
//    correctable by hand, a language removed;
//  - Novità sul sito: events, offers and notices shown in "In evidenza" on
//    the landing page (src/core/siteNews.js, siteNewsData.js);
//  - Blocco cassa: the till's PIN lock (TillLock.jsx);
//  - Stampe automatiche: what the till prints by itself, on which days and
//    when (core/printSchedules.js, core/dailyReports.js);
//  - Stampanti: the restaurant's other printers and what comes out of each
//    (core/printers.js);
//  - Stampa stato HACCP: days and time of the till's HACCP status ticket
//    (haccpPrint.js), plus "Stampa ora";
//  - Stampa del menù: printable version (PDF from the browser's print);
//  - Backup: download the whole menu as JSON, restore it;
//  - Entrata automatica (settings/ArrivalPanel.jsx): clock-in from the
//    restaurant's network (core/arrival.js);
//  - Formazione (settings/TrainingPanel.jsx): who has watched the guide's videos;
//  - Condizioni e privacy (LegalScreens.jsx): here too, so the till
//    reaches them.
//
// As everywhere in the editor: form edits apply only on "Salva" and write
// only what changed since the page opened (menuEdit.js, one transaction on
// the menu as it is on the server — useMenu.js > patchMenu).
import React from "react";
import RoomEditor from "./RoomEditor";
import IdentityPanel from "./settings/IdentityPanel";
import CopertoPanel from "./settings/CopertoPanel";
import OrderingPanel from "./settings/OrderingPanel";
import PreparationsPanel from "./settings/PreparationsPanel";
import SeatKindsPanel from "./settings/SeatKindsPanel";
import LinksPanel from "./settings/LinksPanel";
import TranslationsPanel from "./settings/TranslationsPanel";
import TillLockPanel from "./settings/TillLockPanel";
import NewsPanel from "./settings/NewsPanel";
import HaccpPrintPanel from "./settings/HaccpPrintPanel";
import PrintSchedulesPanel from "./settings/PrintSchedulesPanel";
import AutomationsPanel from "./settings/AutomationsPanel";
import PrintersPanel from "./settings/PrintersPanel";
import ReceiptStylePanel from "./settings/ReceiptStylePanel";
import PrintPanel from "./settings/PrintPanel";
import BackupPanel from "./settings/BackupPanel";
import CustomerAssistantPanel from "./settings/CustomerAssistantPanel";
import {
  Store, Coins, Link2, Languages, Printer, DatabaseBackup, Eye, KeyRound, ClipboardCheck, Megaphone, CalendarClock, ChefHat, Map as MapIcon, AlarmClock, Network, FileText, GraduationCap, MessagesSquare, Armchair, Wifi, Receipt, Zap, Sparkles,
} from "lucide-react";
import { LANGUAGES, countMissingTranslations } from "./shared";
import { SidePanel } from "./TillUi";
import { HubRow, PanelHeader } from "./settings/SettingsUi";
import { LegalPanel } from "./LegalScreens";
import TrainingPanel from "./settings/TrainingPanel";
import ArrivalPanel from "./settings/ArrivalPanel";
import ChangelogPage from "./phone/ChangelogPage";
import { ECOSYSTEM_VERSION } from "./common/changelog.js";
import { ARRIVAL_AVAILABLE } from "./workplaceData";
import { DOCUMENTS } from "./legalData";
import { GUIDE_FEATURE } from "./core/features";
import { isOn } from "./features";

// Una pagina nuova è una voce qui, con il suo file in settings/. perMenu: lavora sul
// menù aperto in Gestione menù (core/menus.js), non sulle impostazioni in comune.
const PAGES = [
  { key: "identity", label: "Locale e grafica", description: "Nome, località, frasi del menù, colori", icon: Store, Panel: IdentityPanel },
  { key: "coperto", label: "Coperto e ricerca", description: "Coperto a persona, ricerca dei piatti", icon: Coins, Panel: CopertoPanel },
  { key: "ordering", label: "Ordini e prenotazioni", description: "Sconti rapidi, orari prenotabili", icon: CalendarClock, Panel: OrderingPanel },
  { key: "customerAssistant", label: "Assistente clienti", description: "Risponde a chi scrive o chiama: quando, dove, con quali regole", icon: MessagesSquare, Panel: CustomerAssistantPanel },
  { key: "room", label: "Sala e tavoli", description: "La piantina: tavoli, posti, arredi", icon: MapIcon, Panel: RoomEditor },
  { key: "preparations", label: "Preparazioni", description: "Quante cose preparare a persona, nel prospetto per la cucina", icon: ChefHat, Panel: PreparationsPanel },
  { key: "seatKinds", label: "Tipi di ospite", description: "Bambino, seggiolone, vegetariano…: colore e disegno delle sedie", icon: Armchair, Panel: SeatKindsPanel },
  { key: "links", label: "Link e social", description: "Recensioni, Instagram, Facebook, shop", icon: Link2, Panel: LinksPanel },
  { key: "translations", label: "Traduzioni", description: "Inglese, spagnolo, tedesco, francese", icon: Languages, Panel: TranslationsPanel, perMenu: true },
  { key: "news", label: "Novità sul sito", description: "Serate, offerte e avvisi in evidenza sulla pagina principale", icon: Megaphone, Panel: NewsPanel },
  { key: "tillLock", label: "Blocco cassa", description: "PIN per sbloccare la cassa, dopo quanto si blocca", icon: KeyRound, Panel: TillLockPanel },
  { key: "printSchedules", label: "Stampe automatiche", description: "Cosa la cassa stampa da sola, in quali giorni e a che ora", icon: AlarmClock, Panel: PrintSchedulesPanel },
  { key: "automations", label: "Automazioni", description: "Regole e azioni eseguite dalla cassa, con galleria pronta", icon: Zap, Panel: AutomationsPanel },
  { key: "printers", label: "Stampanti", description: "Quelle del locale e cosa esce da ognuna", icon: Network, Panel: PrintersPanel },
  { key: "receiptStyle", label: "Scontrino del conto", description: "Grafica, incisioni, frasi a sorpresa e QR sul preconto", icon: Receipt, Panel: ReceiptStylePanel },
  { key: "haccpPrint", label: "Stampa stato HACCP", description: "Scontrino dei registri HACCP alla cassa: giorni e ora", icon: ClipboardCheck, Panel: HaccpPrintPanel },
  { key: "print", label: "Stampa del menù", description: "Versione da stampare o salvare in PDF", icon: Printer, Panel: PrintPanel, perMenu: true },
  { key: "backup", label: "Backup", description: "Scarica o ripristina il menù principale", icon: DatabaseBackup, Panel: BackupPanel },
  // Solo quando i testi ci sono (legalData.js): la formazione si controlla
  // soltanto dopo averlo spiegato nell'informativa, e se i video sono accesi.
  ...(DOCUMENTS.length > 0 && Object.values(GUIDE_FEATURE).some(isOn) ? [{ key: "training", label: "Formazione", description: "Chi ha visto i video della guida", icon: GraduationCap, Panel: TrainingPanel }] : []),
  ...(ARRIVAL_AVAILABLE ? [{ key: "arrival", label: "Entrata automatica", description: "Chi arriva al locale risulta entrato da solo", icon: Wifi, Panel: ArrivalPanel }] : []),
  ...(DOCUMENTS.length > 0 ? [{ key: "legal", label: "Condizioni e privacy", description: "I testi per il personale e chi li ha confermati", icon: FileText, Panel: LegalPanel }] : []),
  { key: "changelog", label: "Novità e versioni", description: `Versione ${ECOSYSTEM_VERSION} · cosa è cambiato nell'app`, icon: Sparkles, Panel: ChangelogPage },
];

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
// open: { menu, onPatch } of the menu being edited, when it isn't the main one.
export default function MenuSettings({ t, menu, open = null, admin, page, onPage, onClose, sheet }) {
  const { Panel, perMenu } = PAGES.find((p) => p.key === page) || {};
  if (Panel && perMenu && open) return <Panel key={open.menu.variant?.id} t={t} menu={open.menu} onPatch={open.onPatch} onBack={() => onPage(null)} sheet={sheet} />;
  if (!Panel) return <SettingsHub t={t} menu={open?.menu || menu} sheet={sheet} onOpen={onPage} onClose={onClose} onPreview={admin.onExit} />;
  if (page === "changelog") return <ChangelogPage t={t} sheet={sheet} backLabel="Impostazioni" onBack={() => onPage(null)} />;
  return <Panel t={t} menu={menu} onPatch={admin.onPatch} onRestore={admin.onRestore} onBack={() => onPage(null)} sheet={sheet} />;
}
