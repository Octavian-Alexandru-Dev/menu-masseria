// I disegni del personale: la giornata a strisce, le ore per persona, costo e
// incasso giorno per giorno, le ore più affollate. I numeri arrivano pronti da
// core/shifts.js. Un solo colore (quello del tema) e ogni valore anche scritto.
import React, { useState } from "react";
import { FONT, STATUS } from "../TillUi";
import { WEEKDAYS, dayScale, hoursText, initials, rowStatus, timeText, toDate } from "../core/shifts.js";

const money = (digits) => new Intl.NumberFormat("it-IT", { minimumFractionDigits: digits, maximumFractionDigits: digits, useGrouping: "always" });
/** «€ 82,50»; dai mille in su senza centesimi: «€ 8.704». */
export const euro = (cents) => `€ ${money(cents >= 100_000 ? 0 : 2).format(cents / 100)}`;
export const dayName = (day, options = { weekday: "short", day: "numeric" }) => new Date(`${day}T12:00:00`).toLocaleDateString("it-IT", options);
const mix = (color, share, base) => `color-mix(in srgb, ${color} ${Math.round(share * 100)}%, ${base})`;

export function Avatar({ t, name, size = 44, live = false }) {
  return (
    <span aria-hidden="true" style={{ position: "relative", width: size, height: size, borderRadius: size, flexShrink: 0, display: "grid", placeItems: "center", background: mix(t.primary, 0.13, t.card), color: t.ink, fontSize: size * 0.36, fontWeight: 700, fontFamily: FONT }}>
      {initials(name)}
      {live && <span style={{ position: "absolute", right: -1, bottom: -1, width: size * 0.3, height: size * 0.3, borderRadius: size, background: STATUS.ok, border: `2px solid ${t.card}` }} />}
    </span>
  );
}

export function Tile({ t, label, value, note }) {
  return (
    <div style={{ padding: "12px 14px", borderRadius: 16, border: `1.5px solid ${t.line}`, background: t.card, minWidth: 0 }}>
      <div style={{ fontSize: 14, fontWeight: 600, color: t.inkSoft }}>{label}</div>
      <div style={{ fontSize: 26, fontWeight: 800, marginTop: 4, whiteSpace: "nowrap" }}>{value}</div>
      {note && <div style={{ fontSize: 13, color: t.inkSoft, marginTop: 2, lineHeight: 1.35 }}>{note}</div>}
    </div>
  );
}
export const Tiles = ({ children }) => <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: 10 }}>{children}</div>;

export function Card({ t, title, hint, right, children }) {
  return (
    <section aria-label={title} style={{ padding: 16, borderRadius: 18, border: `1.5px solid ${t.line}`, background: t.card, minWidth: 0 }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
        <div style={{ minWidth: 0 }}>
          <div style={{ fontSize: 19, fontWeight: 700 }}>{title}</div>
          {hint && <div style={{ fontSize: 14, color: t.inkSoft, marginTop: 2, lineHeight: 1.35 }}>{hint}</div>}
        </div>
        {right}
      </div>
      <div style={{ marginTop: 12 }}>{children}</div>
    </section>
  );
}
function Key({ t, items }) {
  return (
    <div style={{ display: "flex", gap: 16, flexWrap: "wrap", fontSize: 13, color: t.inkSoft, marginBottom: 10 }}>
      {items.map((i) => <span key={i.label} style={{ display: "inline-flex", alignItems: "center", gap: 6 }}><span aria-hidden="true" style={{ width: 16, height: 10, borderRadius: 3, boxSizing: "border-box", ...i.style }} />{i.label}</span>)}
    </div>
  );
}

/** La giornata: una striscia per persona. Contorno = turno previsto, piena = ore fatte. */
export function DayTimeline({ t, rows, now, live, onOpen }) {
  const scale = dayScale(rows.flatMap((r) => [...r.planned, ...r.done, ...(r.clock ? [r.clock] : [])]), live ? now : null);
  if (!scale) return null;
  const box = (s) => { const from = scale.pct(s.start); return { left: `${from}%`, width: `max(4px, ${scale.pct(toDate(s.end) || now) - from}%)` }; };
  const planned = { border: `1.5px dashed ${t.inkSoft}`, background: "transparent" };
  const lines = (
    <div aria-hidden="true" style={{ position: "absolute", inset: 0, pointerEvents: "none" }}>
      {scale.ticks.map((k) => <span key={k.at} style={{ position: "absolute", top: 0, bottom: 0, left: `${k.at}%`, width: 1, background: t.line }} />)}
      {live && <span style={{ position: "absolute", top: 0, bottom: 0, left: `${scale.pct(now)}%`, width: 2, marginLeft: -1, background: STATUS.danger }} />}
    </div>
  );
  return (
    <div>
      <Key t={t} items={[{ label: "Previsto", style: planned }, { label: "Fatto", style: { background: t.primary } }, ...(live ? [{ label: "Adesso", style: { width: 3, height: 14, background: STATUS.danger } }] : [])]} />
      <div role="list" aria-label="La giornata, persona per persona" style={{ display: "grid", gap: 4 }}>
        {rows.map((r) => {
          const status = rowStatus(r, now);
          const Row = onOpen ? "button" : "div";
          return (
            <div role="listitem" key={r.uid}>
              <Row {...(onOpen ? { type: "button", onClick: () => onOpen(r.uid), className: "mdp-btn" } : {})} style={{ display: "block", width: "100%", padding: "8px 0", border: "none", background: "none", color: t.ink, fontFamily: FONT, textAlign: "left", cursor: onOpen ? "pointer" : "default" }}>
                <span style={{ display: "flex", alignItems: "center", gap: 10 }}>
                  <Avatar t={t} name={r.name} size={38} live={Boolean(r.clock)} />
                  <span style={{ flex: 1, minWidth: 0 }}>
                    <span style={{ display: "block", fontSize: 17, fontWeight: 600 }}>{r.name}</span>
                    <span style={{ display: "block", fontSize: 14, fontWeight: 600, color: STATUS[status.tone] }}>{status.text}</span>
                  </span>
                  <span style={{ fontSize: 17, fontWeight: 700, whiteSpace: "nowrap" }}>{r.minutes > 0 ? hoursText(r.minutes) : ""}</span>
                </span>
                <span aria-hidden="true" style={{ display: "block", position: "relative", height: 26, marginTop: 6 }}>
                  {lines}
                  {r.planned.map((s) => <span key={s.id} title={`Previsto ${s.from}–${s.to}`} style={{ position: "absolute", top: 1, height: 24, boxSizing: "border-box", borderRadius: 7, ...planned, ...box(s) }} />)}
                  {[...r.done, ...(r.clock ? [r.clock] : [])].map((s) => <span key={s.id} title={`${timeText(s.start)}–${s.end ? timeText(s.end) : "adesso"}`} style={{ position: "absolute", top: 6, height: 14, borderRadius: 4, background: t.primary, ...box(s) }} />)}
                </span>
              </Row>
            </div>
          );
        })}
      </div>
      <div aria-hidden="true" style={{ position: "relative", height: 18, marginTop: 2, fontSize: 12, color: t.inkSoft }}>
        {scale.ticks.map((k) => <span key={k.at} style={{ position: "absolute", left: `${k.at}%`, transform: `translateX(${k.at < 3 ? 0 : k.at > 97 ? -100 : -50}%)` }}>{k.label}</span>)}
      </div>
    </div>
  );
}

/** Le ore di ognuno, con la tacca dei turni previsti e i giorni in piccolo. */
export function PeopleHours({ t, report, showCost, onOpen }) {
  const max = Math.max(1, ...report.people.map((p) => Math.max(p.minutes, p.planned)));
  const dayMax = Math.max(1, ...report.people.flatMap((p) => p.days));
  const tick = { position: "absolute", top: -3, width: 3, height: 16, marginLeft: -1, borderRadius: 2, background: t.ink };
  return (
    <div>
      <Key t={t} items={[{ label: "Ore fatte", style: { background: t.primary } }, { label: "Ore previste", style: { width: 3, height: 14, background: t.ink } }]} />
      <div role="list" aria-label="Ore per persona">
        {report.people.map((p) => (
          <div role="listitem" key={p.uid} style={{ borderTop: `1px solid ${t.line}` }}>
            <button type="button" className="mdp-btn" onClick={() => onOpen(p.uid)} style={{ display: "flex", alignItems: "center", gap: 12, width: "100%", padding: "12px 0", border: "none", background: "none", color: t.ink, fontFamily: FONT, textAlign: "left", cursor: "pointer" }}>
              <Avatar t={t} name={p.name} />
              <span style={{ flex: 1, minWidth: 0 }}>
                <span style={{ display: "flex", justifyContent: "space-between", gap: 8, fontSize: 17, fontWeight: 600 }}>
                  <span style={{ minWidth: 0, overflow: "hidden", textOverflow: "ellipsis" }}>{p.name}</span>
                  <span style={{ whiteSpace: "nowrap", fontWeight: 700 }}>{hoursText(p.minutes)}</span>
                </span>
                <span aria-hidden="true" style={{ display: "block", position: "relative", height: 10, borderRadius: 5, margin: "8px 0", background: t.line }}>
                  <span style={{ display: "block", height: 10, borderRadius: 5, width: `${(p.minutes / max) * 100}%`, background: t.primary }} />
                  {p.planned > 0 && <span style={{ ...tick, left: `${(p.planned / max) * 100}%` }} />}
                </span>
                <span style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", gap: 10, fontSize: 14, color: t.inkSoft }}>
                  <span>{p.shifts} {p.shifts === 1 ? "turno" : "turni"}{showCost && p.costCents > 0 ? ` · ${euro(p.costCents)}` : ""}{p.late > 0 ? ` · ${p.late} ${p.late === 1 ? "ritardo" : "ritardi"}` : ""}</span>
                  <span aria-hidden="true" style={{ display: "flex", alignItems: "flex-end", gap: 1, height: 20 }}>
                    {p.days.map((m, i) => <span key={i} style={{ width: 4, borderRadius: "1.5px 1.5px 0 0", height: m ? Math.max(3, (m / dayMax) * 20) : 1, background: m ? t.primary : t.line }} />)}
                  </span>
                </span>
              </span>
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}

/** Ogni giorno due colonne: l'incasso e quanto se ne va in personale. Si tocca per i numeri. */
export function CostChart({ t, days }) {
  const [picked, setPicked] = useState(null);
  const max = Math.max(1, ...days.flatMap((d) => [d.revenueCents, d.costCents]));
  const shown = days.find((d) => d.day === picked) || [...days].reverse().find((d) => d.costCents || d.revenueCents) || days.at(-1);
  const light = mix(t.primary, 0.28, t.card);
  const every = Math.ceil(days.length / 7);
  const bar = (cents, color) => <span style={{ flex: 1, maxWidth: 16, borderRadius: "4px 4px 0 0", background: cents ? color : t.line, height: cents ? `max(3px, ${(cents / max) * 100}%)` : 2 }} />;
  return (
    <div>
      <Key t={t} items={[{ label: "Incasso", style: { background: light, border: `1px solid ${t.primary}` } }, { label: "Costo del personale", style: { background: t.primary } }]} />
      <div aria-live="polite" style={{ fontSize: 15, color: t.inkSoft, minHeight: 42, lineHeight: 1.4 }}>
        <span style={{ textTransform: "capitalize" }}>{dayName(shown.day, { weekday: "long", day: "numeric", month: "long" })}</span><br />
        <strong style={{ color: t.ink }}>{euro(shown.revenueCents)}</strong> di incasso, <strong style={{ color: t.ink }}>{euro(shown.costCents)}</strong> di personale
      </div>
      <div role="group" aria-label="Incasso e costo del personale, giorno per giorno" style={{ display: "flex", alignItems: "stretch", gap: 2, height: 150, marginTop: 6, borderBottom: `1px solid ${t.line}` }}>
        {days.map((d) => (
          <button key={d.day} type="button" aria-pressed={shown.day === d.day} onClick={() => setPicked(d.day)} onPointerEnter={(e) => { if (e.pointerType === "mouse") setPicked(d.day); }}
            aria-label={`${dayName(d.day)}: incasso ${euro(d.revenueCents)}, personale ${euro(d.costCents)}`}
            style={{ flex: 1, minWidth: 0, padding: 0, border: "none", borderRadius: 6, cursor: "pointer", display: "flex", alignItems: "flex-end", justifyContent: "center", gap: days.length > 12 ? 1 : 2, background: shown.day === d.day ? mix(t.ink, 0.08, t.card) : "none" }}>
            {bar(d.revenueCents, light)}{bar(d.costCents, t.primary)}
          </button>
        ))}
      </div>
      <div aria-hidden="true" style={{ display: "flex", gap: 2, marginTop: 4 }}>
        {days.map((d, i) => <span key={d.day} style={{ flex: 1, minWidth: 0, fontSize: 12, color: t.inkSoft, textAlign: "center", whiteSpace: "nowrap" }}>{i % every === 0 ? (days.length > 7 ? Number(d.day.slice(8)) : dayName(d.day, { weekday: "short" })) : ""}</span>)}
      </div>
    </div>
  );
}

const people = (n) => (n < 0.05 ? "nessuno" : `${n.toFixed(1).replace(".", ",").replace(",0", "")} ${n > 0.94 && n < 1.05 ? "persona" : "persone"}`);
/** Quante persone ci sono in media, per giorno della settimana e ora. */
export function CrowdMap({ t, heat }) {
  const [picked, setPicked] = useState(null);
  const used = Array.from({ length: 24 }, (_, i) => (i + 5) % 24).filter((h, i, all) => { const on = (x) => heat.some((row) => row[x] > 0); return all.slice(0, i + 1).some(on) && all.slice(i).some(on); });
  const max = Math.max(...heat.flat(), 0.01);
  if (used.length === 0) return null;
  const best = heat.flatMap((row, d) => used.map((h) => ({ d, h, n: row[h] }))).reduce((a, b) => (b.n > a.n ? b : a));
  const shown = picked || best;
  return (
    <div>
      <div aria-live="polite" style={{ fontSize: 15, color: t.inkSoft, minHeight: 22, marginBottom: 8 }}>{picked ? "" : "Il momento più pieno: "}{WEEKDAYS[shown.d]} dalle {shown.h} alle {(shown.h + 1) % 24}: <strong style={{ color: t.ink }}>{people(heat[shown.d][shown.h])}</strong></div>
      <div role="group" aria-label="Persone al lavoro, per giorno e ora" style={{ display: "grid", gridTemplateColumns: `34px repeat(${used.length}, minmax(0, 1fr))`, gap: 2 }}>
        {heat.map((row, d) => (
          <React.Fragment key={d}>
            <span style={{ fontSize: 13, color: t.inkSoft, alignSelf: "center" }}>{WEEKDAYS[d]}</span>
            {used.map((h) => (
              <button key={h} type="button" aria-label={`${WEEKDAYS[d]} ore ${h}: ${people(row[h])}`} aria-pressed={shown.d === d && shown.h === h} onClick={() => setPicked({ d, h })} onPointerEnter={(e) => { if (e.pointerType === "mouse") setPicked({ d, h }); }}
                style={{ height: 30, padding: 0, border: "none", borderRadius: 5, cursor: "pointer", background: row[h] > 0 ? mix(t.primary, 0.15 + 0.85 * (row[h] / max), t.card) : mix(t.ink, 0.05, t.card), outline: shown.d === d && shown.h === h ? `2px solid ${t.ink}` : "none", outlineOffset: 1 }} />
            ))}
          </React.Fragment>
        ))}
        <span />
        {used.map((h, i) => <span key={h} aria-hidden="true" style={{ fontSize: 12, color: t.inkSoft, textAlign: "center" }}>{i % Math.ceil(used.length / 8) === 0 ? h : ""}</span>)}
      </div>
      <div aria-hidden="true" style={{ display: "flex", alignItems: "center", gap: 6, marginTop: 10, fontSize: 13, color: t.inkSoft }}>
        nessuno {[0, 0.25, 0.5, 0.75, 1].map((x) => <span key={x} style={{ width: 22, height: 10, borderRadius: 3, background: x ? mix(t.primary, 0.15 + 0.85 * x, t.card) : mix(t.ink, 0.05, t.card) }} />)} {people(max)}
      </div>
    </div>
  );
}
