// Le barre dell'app sul telefono, uguali in Sala e in HACCP:
//  - AppBar: in alto nelle sezioni. Le aree, poi ciò che serve sempre (Guida, Profilo);
//  - PageBar: in alto nelle pagine interne. «Indietro» e il titolo;
//  - SectionBar: in basso, le sezioni.
// Aspetto e misure in look.js. L'assistente, che non ha React, usa <area-bar>
// e lo stesso stile.
import React, { useLayoutEffect, useRef } from "react";
import { ArrowLeft } from "lucide-react";
import "./areaBar.js";
import { applyCommonStyle } from "./look.js";
import { useBack } from "./backStack.js";
import { arriving, enterArea } from "./areaMotion.js";

applyCommonStyle();

/** onArea({ id, href }): dove andare. Senza, sono collegamenti normali. */
export function AreaBar({ areas, current, onArea }) {
  const bar = useRef(null);
  const choose = useRef(onArea);
  choose.current = onArea;
  useLayoutEffect(() => { bar.current.areas = areas; }, [areas]);
  useLayoutEffect(() => enterArea(current), [current]); // arrivati da un'altra area
  useLayoutEffect(() => {
    const el = bar.current;
    const onTouch = (e) => { if (choose.current) { e.preventDefault(); choose.current(e.detail); } };
    el.addEventListener("area", onTouch);
    return () => el.removeEventListener("area", onTouch);
  }, []);
  return <area-bar ref={bar} current={current} />;
}

/** L'attesa di chi arriva da un'altra area: la barra c'è già, così non sparisce mai. Si tocca quando si sa chi è entrato (inert). */
export function AreaWaiting({ areas, current, children }) {
  if (!arriving()) return children;
  return (
    <>
      <header className="ui-top" ref={(el) => { if (el) el.inert = true; }}><div className="ui-top-row"><area-bar ref={(el) => { if (el) el.areas = areas; }} current={current} /></div></header>
      {children}
    </>
  );
}

/** Il titolo si vede quando c'è posto; sul telefono lo dice già la barra in basso (resta per chi usa un lettore di schermo). */
export function AppBar({ areas, current, onArea, title, detail, children, ...rest }) {
  return (
    <header className="ui-top" {...rest}>
      <div className="ui-top-row">
        <AreaBar areas={areas} current={current} onArea={onArea} />
        {title && <div className="ui-title ui-title-aside"><h1>{title}</h1>{detail && <p>{detail}</p>}</div>}
        <div className="ui-top-end">{children}</div>
      </div>
    </header>
  );
}

export function PageBar({ title, detail, onBack, backLabel = "Indietro", children, ...rest }) {
  useBack(onBack); // anche con il tasto indietro del telefono
  return (
    <header className="ui-top" {...rest}>
      <div className="ui-top-row" style={{ paddingLeft: 4 }}>
        <button type="button" className="ui-back" onClick={onBack}><ArrowLeft size={22} strokeWidth={2.25} aria-hidden="true" /> {backLabel}</button>
        <div className="ui-title"><h1>{title}</h1>{detail && <p>{detail}</p>}</div>
        <div className="ui-top-end">{children}</div>
      </div>
    </header>
  );
}

export function BarButton({ icon: Icon, label, badge = 0, badgeLabel, ...rest }) {
  return (
    <button type="button" className="ui-bar-button" {...rest}>
      <Icon size={22} aria-hidden="true" /> {label}
      {badge > 0 && <span className="ui-badge" aria-label={badgeLabel} style={{ top: 0, right: 4 }}>{badge}</span>}
    </button>
  );
}

/** sections: [{ key, label, icon, badge? }] */
export function SectionBar({ label, sections, current, onChoose }) {
  const many = sections.length > 5;
  return (
    <nav className={`ui-bottom${many ? " ui-many" : ""}`} aria-label={label}>
      <div className="ui-sections" style={{ gridTemplateColumns: many ? `repeat(${sections.length}, minmax(0, auto))` : `repeat(${sections.length}, 1fr)` }}>
        {sections.map((s) => {
          const here = s.key === current;
          return (
            <button key={s.key} type="button" className="ui-section" aria-current={here ? "page" : undefined} onClick={() => onChoose(s.key)}>
              <span className="ui-pill">
                <s.icon size={22} strokeWidth={here ? 2.4 : 2} aria-hidden="true" />
                {s.badge > 0 && <span className="ui-badge" aria-hidden="true">{s.badge}</span>}
              </span>
              <span className="ui-label">{s.label}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
