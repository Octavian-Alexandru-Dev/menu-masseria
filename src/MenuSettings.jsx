// Impostazioni del menù (TillMenu.jsx > "Impostazioni"), condivise tra cassa
// (barra laterale) e telefono (pagine intere).
// La tassonomia gerarchica (categorie, sottocategorie, parole chiave e limiti)
// sta in src/core/settingsTree.js; qui si collegano solo icone, pannelli e stato
// di navigazione (Livello 1: categorie/ricerca → Livello 2: sottocategorie → Pannello).
import React, { useState } from "react";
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
import SettingsHub from "./settings/SettingsHub";
import {
  Store, Coins, Link2, Languages, Printer, DatabaseBackup, Eye, KeyRound, ClipboardCheck,
  Megaphone, CalendarClock, ChefHat, Map as MapIcon, AlarmClock, Network, FileText,
  GraduationCap, MessagesSquare, Armchair, Wifi, Receipt, Zap, Sparkles, UtensilsCrossed,
  Users, Settings2,
} from "lucide-react";
import { LANGUAGES, countMissingTranslations } from "./shared";
import { LegalPanel } from "./LegalScreens";
import TrainingPanel from "./settings/TrainingPanel";
import ArrivalPanel from "./settings/ArrivalPanel";
import ChangelogPage from "./phone/ChangelogPage";
import { ECOSYSTEM_VERSION } from "./common/changelog.js";
import { ARRIVAL_AVAILABLE } from "./workplaceData";
import { DOCUMENTS } from "./legalData";
import { GUIDE_FEATURE } from "./core/features";
import { isOn } from "./features";
import { categoryOfSetting, settingMeta } from "./core/settingsTree";

const CATEGORY_ICONS = {
  locale_menu: Store,
  sala_servizio: UtensilsCrossed,
  stampe_cassa: Printer,
  automazioni_sito: Zap,
  personale_accessi: Users,
  sistema_dati: Settings2,
};

const ITEM_ICONS = {
  identity: Store,
  translations: Languages,
  print: Printer,
  preview: Eye,
  ordering: CalendarClock,
  coperto: Coins,
  room: MapIcon,
  seatKinds: Armchair,
  preparations: ChefHat,
  printers: Network,
  receiptStyle: Receipt,
  printSchedules: AlarmClock,
  haccpPrint: ClipboardCheck,
  tillLock: KeyRound,
  automations: Zap,
  customerAssistant: MessagesSquare,
  news: Megaphone,
  links: Link2,
  arrival: Wifi,
  training: GraduationCap,
  legal: FileText,
  backup: DatabaseBackup,
  changelog: Sparkles,
};

const PANELS = {
  identity: IdentityPanel,
  coperto: CopertoPanel,
  ordering: OrderingPanel,
  customerAssistant: CustomerAssistantPanel,
  room: RoomEditor,
  preparations: PreparationsPanel,
  seatKinds: SeatKindsPanel,
  links: LinksPanel,
  translations: TranslationsPanel,
  news: NewsPanel,
  tillLock: TillLockPanel,
  printSchedules: PrintSchedulesPanel,
  automations: AutomationsPanel,
  printers: PrintersPanel,
  receiptStyle: ReceiptStylePanel,
  haccpPrint: HaccpPrintPanel,
  print: PrintPanel,
  backup: BackupPanel,
  training: TrainingPanel,
  arrival: ArrivalPanel,
  legal: LegalPanel,
  changelog: ChangelogPage,
};

function availableSettingKeys({ hasPreview }) {
  const hidden = new Set();
  if (!hasPreview) hidden.add("preview");
  if (!(DOCUMENTS.length > 0 && Object.values(GUIDE_FEATURE).some(isOn))) hidden.add("training");
  if (!ARRIVAL_AVAILABLE) hidden.add("arrival");
  if (!(DOCUMENTS.length > 0)) hidden.add("legal");
  return [...Object.keys(PANELS), "preview"].filter((k) => !hidden.has(k));
}

// page: null (categorie / sottocategorie) o una chiave di SETTINGS_ITEMS.
// admin: { onPatch, onRestore, onExit? }.
// open: { menu, onPatch } del menù aperto in Gestione menù, quando non è il principale.
export default function MenuSettings({ t, menu, open = null, admin, page, onPage, onClose, sheet }) {
  const [categoryId, setCategoryId] = useState(() => (page ? categoryOfSetting(page)?.id || null : null));
  const [query, setQuery] = useState("");

  const openItem = (key, { fromCategory } = {}) => {
    if (key === "preview") { admin.onExit?.(); return; }
    if (fromCategory) setCategoryId(fromCategory);
    onPage(key);
  };

  const backFromPanel = () => {
    if (!categoryId && page) setCategoryId(categoryOfSetting(page)?.id || null);
    onPage(null);
  };

  const Panel = page ? PANELS[page] : null;
  const meta = page ? settingMeta(page) : null;

  if (Panel && meta?.perMenu && open) {
    return <Panel key={open.menu.variant?.id} t={t} menu={open.menu} onPatch={open.onPatch} onBack={backFromPanel} sheet={sheet} />;
  }
  if (!Panel) {
    const shownMenu = open?.menu || menu;
    const missing = LANGUAGES.filter((l) => l.code !== "it").reduce((s, l) => s + countMissingTranslations(shownMenu, shownMenu.translations?.[l.code]), 0);
    return (
      <SettingsHub
        t={t}
        sheet={sheet}
        availableKeys={availableSettingKeys({ hasPreview: Boolean(admin.onExit) })}
        categoryIcons={CATEGORY_ICONS}
        itemIcons={ITEM_ICONS}
        descriptions={{ changelog: `Versione ${ECOSYSTEM_VERSION} · cosa è cambiato nell'app` }}
        badges={missing > 0 ? { translations: `${missing} da tradurre` } : {}}
        categoryId={categoryId}
        onSelectCategory={setCategoryId}
        query={query}
        onQuery={setQuery}
        onOpenItem={openItem}
        onClose={onClose}
      />
    );
  }
  if (page === "changelog") {
    return <ChangelogPage t={t} sheet={sheet} backLabel="Impostazioni" onBack={backFromPanel} />;
  }
  return <Panel t={t} menu={menu} onPatch={admin.onPatch} onRestore={admin.onRestore} onBack={backFromPanel} sheet={sheet} />;
}
