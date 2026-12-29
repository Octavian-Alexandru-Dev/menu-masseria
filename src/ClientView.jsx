// Public menu view (what customers see). Deliberately light: no Firebase
// Authentication import, no management-panel code — just React and
// Firestore to read the menu.
import React, { useState, useEffect, useRef, useMemo } from "react";
import { X, Expand, ShoppingBag, Search } from "lucide-react";
import {
  THEMES, ital, LANGUAGES, UI_STRINGS, TRANSLATION_LANG_KEY,
  applyTranslation, TYPE, SPACE, itemMatchesSearch,
  GlobalStyle, BranchDivider, Logo, scrollBehavior,
} from "./shared";
import { optimizedImageUrl } from "./cloudinary";
import { recordMenuView } from "./menuViews";
import { isIncluded } from "./core/menus";

// Google logo (multicolor "G") recreated as a vector SVG: no image to
// download, and the button text stays real HTML (translatable), not pixels
// baked into a graphic.
function GoogleGIcon({ size = 18 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 18 18" aria-hidden="true">
      <path fill="#4285F4" d="M17.64 9.2c0-.637-.057-1.251-.164-1.84H9v3.481h4.844c-.209 1.125-.843 2.078-1.796 2.717v2.258h2.908c1.702-1.567 2.684-3.874 2.684-6.615z" />
      <path fill="#34A853" d="M9 18c2.43 0 4.467-.806 5.956-2.18l-2.908-2.259c-.806.54-1.837.86-3.048.86-2.344 0-4.328-1.584-5.036-3.711H.957v2.332C2.438 15.983 5.482 18 9 18z" />
      <path fill="#FBBC05" d="M3.964 10.71c-.18-.54-.282-1.117-.282-1.71s.102-1.17.282-1.71V4.958H.957C.347 6.173 0 7.548 0 9s.348 2.827.957 4.042l3.007-2.332z" />
      <path fill="#EA4335" d="M9 3.58c1.321 0 2.508.454 3.44 1.345l2.582-2.58C13.463.891 11.426 0 9 0 5.482 0 2.438 2.017.957 4.958L3.964 7.29C4.672 5.163 6.656 3.58 9 3.58z" />
    </svg>
  );
}

// TripAdvisor icon (green eyes/binoculars, inspired by the "Ollie" owl),
// recreated in SVG with the brand's official green (#00AF87).
function TripAdvisorIcon({ size = 18 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <path fill="#00AF87" d="M12 8.3c-1.7-1.6-4.2-2.2-6.6-1.6C6.5 5.8 8 5.3 9.7 5.3h4.6c1.7 0 3.2.5 4.3 1.4-2.4-.6-4.9 0-6.6 1.6z" />
      <circle cx="12" cy="13" r="10.2" fill="none" stroke="#00AF87" strokeWidth="1.6" />
      <circle cx="6.8" cy="13" r="4" fill="#fff" stroke="#00AF87" strokeWidth="1.4" />
      <circle cx="17.2" cy="13" r="4" fill="#fff" stroke="#00AF87" strokeWidth="1.4" />
      <circle cx="6.8" cy="13" r="1.5" fill="#00AF87" />
      <circle cx="17.2" cy="13" r="1.5" fill="#00AF87" />
    </svg>
  );
}

// Instagram icon (camera glyph + the brand's official gradient), recreated
// as a vector SVG.
function InstagramIcon({ size = 18 }) {
  const gradId = "mdp-ig-grad";
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <defs>
        <radialGradient id={gradId} cx="30%" cy="107%" r="150%">
          <stop offset="0%" stopColor="#fdf497" />
          <stop offset="5%" stopColor="#fdf497" />
          <stop offset="45%" stopColor="#fd5949" />
          <stop offset="60%" stopColor="#d6249f" />
          <stop offset="90%" stopColor="#285AEB" />
        </radialGradient>
      </defs>
      <rect x="2" y="2" width="20" height="20" rx="6" fill={`url(#${gradId})`} />
      <rect x="6.5" y="6.5" width="11" height="11" rx="3.2" fill="none" stroke="#fff" strokeWidth="1.6" />
      <circle cx="12" cy="12" r="3.4" fill="none" stroke="#fff" strokeWidth="1.6" />
      <circle cx="16.4" cy="7.6" r="1" fill="#fff" />
    </svg>
  );
}

// Facebook icon (white "f" on the brand's official blue circle).
function FacebookIcon({ size = 18 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="12" cy="12" r="10" fill="#1877F2" />
      <path fill="#fff" d="M13.5 21v-7.2h2.4l.36-2.8h-2.76V9.1c0-.81.22-1.36 1.39-1.36h1.48V5.23A20 20 0 0 0 13.9 5.1c-1.98 0-3.34 1.21-3.34 3.43v1.47H8.1v2.8h2.46V21h2.94z" />
    </svg>
  );
}

// Two-zone button (logo badge + colored text panel), styled like the most
// common "Leave a review" buttons: real text (not baked into an image), so
// it gets translated along with the rest of the menu. Also reused for the
// social buttons and the shop link.
function LinkButton({ href, icon, bg, children }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="mdp-btn"
      style={{
        display: "inline-flex",
        alignItems: "stretch",
        borderRadius: 999,
        overflow: "hidden",
        textDecoration: "none",
        boxShadow: "0 2px 8px rgba(0,0,0,0.18)",
      }}
    >
      <span style={{ background: "#fff", display: "flex", alignItems: "center", padding: "9px 12px" }}>
        {icon}
      </span>
      <span
        style={{
          background: bg, color: "#fff", display: "flex", alignItems: "center",
          padding: "9px 16px", fontSize: TYPE.smallPlus, fontWeight: 600, letterSpacing: 0.2, whiteSpace: "nowrap",
        }}
      >
        {children}
      </span>
    </a>
  );
}

// Quale menù si sta guardando (domenica, operai…) e, se è a prezzo fisso, quanto e cosa comprende.
function ShownMenu({ t, ui, variant }) {
  return (
    <div style={{ marginTop: 18 }}>
      <h1 className="mdp-display" style={{ margin: 0, fontSize: TYPE.display, fontStyle: ital(t), fontWeight: 600, color: t.primary }}>{variant.name}</h1>
      {variant.fixedPrice && <div style={{ marginTop: 6, fontSize: TYPE.subhead, fontWeight: 600, color: t.accent }}>€ {variant.fixedPrice} {ui.perPerson}</div>}
      {variant.included && <div style={{ marginTop: 6, fontSize: TYPE.lead, color: t.inkSoft, maxWidth: 440, marginInline: "auto", overflowWrap: "anywhere" }}>{variant.included}</div>}
    </div>
  );
}

export default function ClientView({ menu, onGoStaff }) {
  const t = THEMES[menu.theme] || THEMES.minimal;

  // One visit a day per device, for Statistiche (menuViews.js).
  useEffect(() => { recordMenuView(); }, []);

  // Language chosen by the customer, remembered across visits.
  const [lang, setLang] = useState(() => {
    try {
      return localStorage.getItem(TRANSLATION_LANG_KEY) || "it";
    } catch {
      return "it";
    }
  });
  const ui = UI_STRINGS[lang] || UI_STRINGS.it;

  // No network call on language change: the translation (if generated by
  // the admin) is already downloaded along with the rest of the menu,
  // inside `menu.translations`. Only which text to show gets read.
  const displayMenu = useMemo(
    () => (lang === "it" ? menu : applyTranslation(menu, menu.translations?.[lang])),
    [menu, lang]
  );

  useEffect(() => {
    try {
      localStorage.setItem(TRANSLATION_LANG_KEY, lang);
    } catch {
      // ignore
    }
  }, [lang]);

  // Only visible categories, and within them only visible dishes.
  const visibleCategories = displayMenu.categories
    .filter((c) => c.visible !== false)
    .map((c) => ({ ...c, items: c.items.filter((i) => i.visible !== false && !i.staffOnly) }))
    .filter((c) => c.items.length > 0);

  // Dish search: client-side, filters live as the user types, in whatever
  // language an entry has been translated into — regardless of the
  // language currently shown on screen. Categories with no matches
  // disappear entirely, so only relevant results stay on screen. Can be
  // disabled by the admin (menu.searchEnabled): missing/true = enabled, so
  // as not to hide the bar on menus saved before this toggle existed.
  const searchEnabled = menu.searchEnabled !== false;
  const [search, setSearch] = useState("");
  const isSearching = searchEnabled && search.trim() !== "";
  const filteredCategories = isSearching
    ? visibleCategories
        .map((c) => ({ ...c, items: c.items.filter((i) => itemMatchesSearch(menu, c.id, i.id, search)) }))
        .filter((c) => c.items.length > 0)
    : visibleCategories;

  // menu.reviewLinks/socialLinks may be missing on menus saved before these fields existed.
  const google = menu.reviewLinks?.google || { url: "", visible: false };
  const tripadvisor = menu.reviewLinks?.tripadvisor || { url: "", visible: false };
  const instagram = menu.socialLinks?.instagram || { url: "", visible: false };
  const facebook = menu.socialLinks?.facebook || { url: "", visible: false };
  const shop = menu.socialLinks?.shop || { url: "", visible: false };

  const [active, setActive] = useState(visibleCategories[0]?.id);
  const refs = useRef({});
  const navRef = useRef(null);
  const tabRefs = useRef({});

  // Zoomed entry (by id, not by reference): so if the translation finishes
  // loading while the screen is open, the text shown stays up to date
  // instead of getting stuck on the initial Italian version.
  const [zoomedItemId, setZoomedItemId] = useState(null);
  const zoomedItem = zoomedItemId
    ? visibleCategories.flatMap((c) => c.items).find((i) => i.id === zoomedItemId) || null
    : null;

  useEffect(() => {
    if (!zoomedItemId) return;
    const onKeyDown = (e) => {
      if (e.key === "Escape") setZoomedItemId(null);
    };
    document.addEventListener("keydown", onKeyDown);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = prevOverflow;
    };
  }, [zoomedItemId]);

  const scrollTo = (id) => {
    setActive(id);
    refs.current[id]?.scrollIntoView({ behavior: scrollBehavior(), block: "start" });
  };

  // Scroll-spy: as the user scrolls the page, figures out which section is
  // right below the sticky nav and marks it active, so the horizontal bar
  // follows the reading instead of staying stuck on the first category.
  const categoryIds = visibleCategories.map((c) => c.id).join("|");
  useEffect(() => {
    const ids = categoryIds ? categoryIds.split("|") : [];
    if (ids.length === 0) return;
    let ticking = false;
    const onScroll = () => {
      if (ticking) return;
      ticking = true;
      requestAnimationFrame(() => {
        const threshold = (navRef.current?.offsetHeight || 0) + 8;
        let currentId = ids[0];
        for (const id of ids) {
          const el = refs.current[id];
          if (el && el.getBoundingClientRect().top <= threshold) {
            currentId = id;
          }
        }
        setActive((prev) => (prev === currentId ? prev : currentId));
        ticking = false;
      });
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, [categoryIds]);

  // Keeps the active entry visible in the horizontal bar, smoothly
  // scrolling it into view when it ends up outside the edges.
  useEffect(() => {
    const nav = navRef.current;
    const btn = tabRefs.current[active];
    if (!nav || !btn) return;
    const navRect = nav.getBoundingClientRect();
    const btnRect = btn.getBoundingClientRect();
    if (btnRect.left < navRect.left || btnRect.right > navRect.right) {
      const target = btn.offsetLeft - nav.clientWidth / 2 + btn.offsetWidth / 2;
      nav.scrollTo({ left: Math.max(0, target), behavior: scrollBehavior() });
    }
  }, [active]);

  const renderPrice = (item) => {
    const { price } = item;
    const isRequest = isIncluded(menu, item) || /richiesta/i.test(price || "");
    return (
      <span className="mdp-display" style={{ fontStyle: ital(t), fontWeight: 600, color: t.accent, fontSize: isRequest ? TYPE.body : TYPE.subhead, letterSpacing: isRequest ? 1 : 0, whiteSpace: "nowrap", flexShrink: 0 }}>
        {isIncluded(menu, item) ? ui.included : isRequest ? ui.onRequest : `€ ${price}`}
      </span>
    );
  };

  return (
    <div className="mdp-root">
      <GlobalStyle t={t} />

      {/* Language selector */}
      <div role="group" aria-label="Lingua / Language" style={{ display: "flex", justifyContent: "center", gap: 6, paddingTop: 16, flexWrap: "wrap" }}>
        {LANGUAGES.map((l) => (
          <button
            key={l.code}
            aria-pressed={lang === l.code}
            onClick={() => setLang(l.code)}
            className="mdp-btn"
            style={{
              border: `1px solid ${t.line}`,
              background: lang === l.code ? t.primary : "transparent",
              color: lang === l.code ? t.card : t.inkSoft,
              borderRadius: 20,
              padding: "4px 12px",
              fontSize: TYPE.labelPlus,
              letterSpacing: 0.5,
              cursor: "pointer",
              fontFamily: t.fontBody,
            }}
          >
            {l.label}
          </button>
        ))}
      </div>
      {/* Hero */}
      <header style={{ padding: "24px 20px 40px", textAlign: "center", position: "relative" }}>
        <div style={{ display: "flex", justifyContent: "center", marginBottom: 18 }}>
          <Logo width={190} />
        </div>
        <div className="mdp-display" style={{ fontSize: TYPE.hero, fontStyle: ital(t), fontWeight: 600, lineHeight: 1.05 }}>
          {displayMenu.restaurantName}
        </div>
        <div style={{ marginTop: 12, fontSize: TYPE.lead, color: t.inkSoft, maxWidth: 440, marginInline: "auto" }}>
          {displayMenu.tagline}
        </div>
        <div style={{ marginTop: 10, fontSize: TYPE.label, letterSpacing: 2, textTransform: "uppercase", color: t.secondary }}>
          {menu.location}
        </div>
        <div style={{ display: "flex", justifyContent: "center", marginTop: 20 }}>
          <BranchDivider color={t.secondary} />
        </div>
        {displayMenu.variant && <ShownMenu t={t} ui={ui} variant={displayMenu.variant} />}
      </header>

      {/* Search bar + category nav, both sticky at the top */}
      <div style={{ position: "sticky", top: 0, zIndex: 10, background: t.bg, borderBottom: `1px solid ${t.line}` }}>
        {searchEnabled && (
          <div style={{ padding: "12px 20px", maxWidth: 720, margin: "0 auto" }}>
            <div style={{ position: "relative" }}>
              <Search size={16} color={t.inkSoft} style={{ position: "absolute", left: 12, top: "50%", transform: "translateY(-50%)", pointerEvents: "none" }} />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={ui.searchPlaceholder}
                aria-label={ui.searchPlaceholder}
                style={{
                  width: "100%", padding: "10px 36px", borderRadius: 20, border: `1px solid ${t.line}`,
                  background: t.card, color: t.ink, fontSize: TYPE.bodyPlus, fontFamily: t.fontBody,
                  boxSizing: "border-box",
                }}
              />
              {isSearching && (
                <button
                  onClick={() => setSearch("")}
                  aria-label={ui.closeZoom}
                  className="mdp-btn"
                  style={{
                    position: "absolute", right: 8, top: "50%", transform: "translateY(-50%)",
                    background: "none", border: "none", cursor: "pointer", color: t.inkSoft,
                    display: "flex", alignItems: "center", padding: 4,
                  }}
                >
                  <X size={16} />
                </button>
              )}
            </div>
          </div>
        )}

        {!isSearching && (
          <nav
            ref={navRef}
            className="mdp-scrollbar"
            style={{
              display: "flex", gap: 22, overflowX: "auto", padding: "0 20px 12px",
            }}
          >
            {visibleCategories.map((c) => (
              <button
                key={c.id}
                ref={(el) => (tabRefs.current[c.id] = el)}
                aria-current={active === c.id ? "true" : undefined}
                onClick={() => scrollTo(c.id)}
                className="mdp-tab"
                style={{
                  background: "none", border: "none", cursor: "pointer",
                  fontFamily: t.fontBody, fontSize: TYPE.smallPlus, letterSpacing: 1,
                  textTransform: "uppercase", paddingBottom: 6,
                  color: active === c.id ? t.primary : t.inkSoft,
                  borderBottom: active === c.id ? `2px solid ${t.accent}` : "2px solid transparent",
                }}
              >
                {c.name}
              </button>
            ))}
          </nav>
        )}
      </div>

      {/* Sections */}
      <main style={{ maxWidth: 720, margin: "0 auto", padding: "10px 20px 80px" }}>
        {isSearching && filteredCategories.length === 0 && (
          <div style={{ textAlign: "center", color: t.inkSoft, fontSize: TYPE.body, padding: "40px 0" }}>
            {ui.searchNoResults}
          </div>
        )}
        {filteredCategories.map((cat) => (
          <section
            key={cat.id}
            ref={(el) => (refs.current[cat.id] = el)}
            style={{ paddingTop: 44, scrollMarginTop: 60 }}
            className="mdp-fade-in"
          >
            <div style={{ fontSize: TYPE.label, letterSpacing: 2, textTransform: "uppercase", color: t.secondary, marginBottom: 4, textAlign: "center" }}>
              {cat.subtitle}
            </div>
            <div className="mdp-display" style={{ fontSize: TYPE.display, fontStyle: ital(t), fontWeight: 600, color: t.primary, textAlign: "center" }}>
              {cat.name}
            </div>
            <div style={{ margin: "10px 0 20px", display: "flex", justifyContent: "center" }}>
              <BranchDivider color={t.secondary} />
            </div>

            <div>
              {cat.items.map((item) => {
                const hasImage = !!item.image;
                return (
                <div
                  key={item.id}
                  className="mdp-row"
                  role={hasImage ? "button" : undefined}
                  tabIndex={hasImage ? 0 : undefined}
                  onClick={hasImage ? () => setZoomedItemId(item.id) : undefined}
                  onKeyDown={hasImage ? (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setZoomedItemId(item.id); } } : undefined}
                  style={{ padding: `${SPACE.md}px ${SPACE.sm}px`, borderRadius: 6, display: "flex", alignItems: "flex-start", gap: 14, cursor: hasImage ? "pointer" : "default" }}
                >
                  {hasImage && (
                    <div style={{ position: "relative", flexShrink: 0 }}>
                      <img
                        src={optimizedImageUrl(item.image, { width: 128 })}
                        alt={item.name}
                        loading="lazy"
                        style={{ width: 64, height: 64, borderRadius: 8, objectFit: "contain", background: t.bgAlt, display: "block", border: t.photoFrame === false ? "none" : `1px solid ${t.line}` }}
                      />
                      <span style={{
                        position: "absolute", bottom: -5, right: -5, width: 20, height: 20, borderRadius: "50%",
                        background: t.primary, color: t.bg, border: `2px solid ${t.bg}`,
                        display: "flex", alignItems: "center", justifyContent: "center",
                      }}>
                        <Expand size={10} />
                      </span>
                    </div>
                  )}
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: 12 }}>
                      <div style={{ display: "flex", alignItems: "baseline", gap: 8, flexWrap: "wrap" }}>
                        <span style={{ fontSize: TYPE.itemName, fontWeight: 500 }}>{item.name}</span>
                        {item.tag && (
                          <span style={{
                            fontSize: TYPE.micro, letterSpacing: 1, textTransform: "uppercase",
                            color: t.bg, background: t.secondary, padding: "2px 7px", borderRadius: 20,
                          }}>
                            {item.tag}
                          </span>
                        )}
                      </div>
                      <div style={{ flex: 1, borderBottom: `1px dotted ${t.line}`, marginBottom: 5, minWidth: 16 }} />
                      {renderPrice(item)}
                    </div>
                    {item.description && (
                      <div style={{ fontSize: TYPE.body, color: t.inkSoft, fontStyle: ital(t), marginTop: 4, maxWidth: 560 }}>
                        {item.description}
                      </div>
                    )}
                  </div>
                </div>
                );
              })}
            </div>
          </section>
        ))}
      </main>

      <footer style={{ textAlign: "center", padding: "30px 20px 40px", borderTop: `1px solid ${t.line}` }}>
        <div className="mdp-display" style={{ fontStyle: ital(t), fontSize: TYPE.lead, color: t.primary }}>
          {displayMenu.restaurantName}
        </div>
        <div style={{ fontSize: TYPE.labelPlus, color: t.inkSoft, marginTop: 4 }}>
          {menu.location} · {displayMenu.footerNote}
        </div>
        <div style={{ fontSize: TYPE.tinyPlus, color: t.inkSoft, opacity: 0.6, marginTop: 14 }}>
          © 2026 {displayMenu.restaurantName}
        </div>

        {(google.visible && google.url) || (tripadvisor.visible && tripadvisor.url) ||
        (instagram.visible && instagram.url) || (facebook.visible && facebook.url) || (shop.visible && shop.url) ? (
          <div style={{ display: "flex", justifyContent: "center", gap: 12, flexWrap: "wrap", marginTop: 22 }}>
            {google.visible && google.url && (
              <LinkButton href={google.url} icon={<GoogleGIcon />} bg="#4285F4">
                {ui.reviewGoogle}
              </LinkButton>
            )}
            {tripadvisor.visible && tripadvisor.url && (
              <LinkButton href={tripadvisor.url} icon={<TripAdvisorIcon />} bg="#00AF87">
                {ui.reviewTripadvisor}
              </LinkButton>
            )}
            {instagram.visible && instagram.url && (
              <LinkButton href={instagram.url} icon={<InstagramIcon />} bg="#C13584">
                {ui.linkInstagram}
              </LinkButton>
            )}
            {facebook.visible && facebook.url && (
              <LinkButton href={facebook.url} icon={<FacebookIcon />} bg="#1877F2">
                {ui.linkFacebook}
              </LinkButton>
            )}
            {shop.visible && shop.url && (
              <LinkButton href={shop.url} icon={<ShoppingBag size={18} color={t.primary} />} bg={t.primary}>
                {ui.linkShop}
              </LinkButton>
            )}
          </div>
        ) : null}

        <button
          onClick={onGoStaff}
          className="mdp-btn"
          style={{
            marginTop: 22, background: "none", border: "none", cursor: "pointer",
            fontSize: TYPE.tinyPlus, letterSpacing: 1, textTransform: "uppercase", color: t.inkSoft, opacity: 0.55,
          }}
        >
          {ui.manageMenu}
        </button>
      </footer>

      {zoomedItem && (
        <div
          className="mdp-modal-backdrop"
          onClick={() => setZoomedItemId(null)}
          style={{
            position: "fixed", inset: 0, background: "rgba(20,15,10,0.75)",
            display: "flex", alignItems: "center", justifyContent: "center",
            padding: 20, zIndex: 100,
          }}
        >
          <div
            className="mdp-modal-card"
            onClick={(e) => e.stopPropagation()}
            style={{
              background: t.card, borderRadius: 14, overflow: "hidden",
              width: "100%", maxWidth: 440, maxHeight: "88vh", overflowY: "auto",
              border: `1px solid ${t.line}`, boxShadow: "0 20px 60px rgba(0,0,0,0.35)",
            }}
          >
            <div style={{ position: "relative", background: t.bgAlt, display: "flex", alignItems: "center", justifyContent: "center" }}>
              <img
                src={optimizedImageUrl(zoomedItem.image, { width: 800 })}
                alt={zoomedItem.name}
                style={{ maxWidth: "100%", maxHeight: "60vh", objectFit: "contain", display: "block" }}
              />
              <button
                onClick={() => setZoomedItemId(null)}
                aria-label={ui.closeZoom}
                className="mdp-btn"
                style={{
                  position: "absolute", top: 10, right: 10, width: 32, height: 32, borderRadius: "50%",
                  background: "rgba(0,0,0,0.55)", color: "#fff", border: "none", cursor: "pointer",
                  display: "flex", alignItems: "center", justifyContent: "center",
                }}
              >
                <X size={16} />
              </button>
            </div>
            <div style={{ padding: "20px 22px 24px" }}>
              <div style={{ display: "flex", alignItems: "baseline", gap: 8, flexWrap: "wrap", marginBottom: 8 }}>
                <span className="mdp-display" style={{ fontStyle: ital(t), fontSize: TYPE.modalTitle, fontWeight: 600, color: t.primary }}>
                  {zoomedItem.name}
                </span>
                {zoomedItem.tag && (
                  <span style={{
                    fontSize: TYPE.tiny, letterSpacing: 1, textTransform: "uppercase",
                    color: t.bg, background: t.secondary, padding: "3px 9px", borderRadius: 20,
                  }}>
                    {zoomedItem.tag}
                  </span>
                )}
              </div>
              <div style={{ marginBottom: zoomedItem.description ? 10 : 0 }}>
                {renderPrice(zoomedItem)}
              </div>
              {zoomedItem.description && (
                <div style={{ fontSize: TYPE.bodyLg, color: t.inkSoft, fontStyle: ital(t), lineHeight: 1.5 }}>
                  {zoomedItem.description}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

