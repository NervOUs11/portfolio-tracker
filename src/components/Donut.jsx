import { useRef, useState } from "react";
import { animate, stagger } from "animejs";
import { fmtUSD } from "../lib/portfolio.js";
import { useAnime } from "../hooks/anime.js";
import { CountUp } from "./common.jsx";

const DRIFT_WARN = 5; // percentage points off target before a row is flagged

/**
 * Donut chart with a legend that is also its filter: click a row to hide or show that slice,
 * hover a row or a slice to highlight it (the centre then shows that slice's amount and share).
 *
 * items:     [{ name, value }] — every item, hidden ones included (value may be null for a hidden one)
 * hidden:    Set of hidden names (omit → nothing can be hidden, rows aren't clickable)
 * onToggle:  name => void, onShowAll: () => void
 * targets:   { name: % } target allocation (optional) — adds a thin outer ring and a drift column
 * onSaveTargets: targets => Promise — when given, the legend gets a "Set targets" editor
 * Slices sweep in clockwise and the total counts up (anime.js) whenever the data changes while visible.
 */
export default function Donut({ id, items, colorOf, active, hidden, onToggle, onShowAll, targets, onSaveTargets,
  emptyText = "No data", format = v => "$" + fmtUSD(v) }) {
  const off = hidden || new Set();
  const all = items.slice().sort((a, b) => (off.has(a.name) - off.has(b.name)) || ((b.value || 0) - (a.value || 0)));
  const shown = all.filter(p => !off.has(p.name) && p.value > 0);
  const total = shown.reduce((s, p) => s + p.value, 0);
  const R = 15.9155, C = 100; // circumference = 100 → percent-based dasharray
  let offset = 25;
  const slices = shown.map(p => {
    const pct = p.value / total * 100;
    const s = { ...p, pct, offset, color: colorOf(p.name) };
    offset -= pct;
    return s;
  });
  const offCount = all.filter(p => off.has(p.name)).length; // ignore stale names no longer in items
  const [hi, setHi] = useState(null);
  const hiSlice = slices.find(s => s.name === hi);

  // Targets: only names that are on the legend count; the outer ring is drawn in legend order
  const tgt = targets || {};
  const hasTargets = all.some(p => tgt[p.name] > 0);
  let tOff = 25;
  const tRing = hasTargets ? all.filter(p => tgt[p.name] > 0).map(p => {
    const r = { name: p.name, pct: tgt[p.name], offset: tOff, color: colorOf(p.name) };
    tOff -= tgt[p.name];
    return r;
  }) : [];

  // Target editor
  const [edit, setEdit] = useState(null); // null | { name: "string %" }
  const [saving, setSaving] = useState(false);
  const editSum = edit ? Object.values(edit).reduce((s, v) => s + (+v || 0), 0) : 0;
  const editOk = edit && (Math.abs(editSum - 100) < 0.05 || editSum === 0);
  const startEdit = () => setEdit(Object.fromEntries(all.map(p => [p.name, tgt[p.name] ? String(tgt[p.name]) : ""])));
  const fillCurrent = () => {
    // Rounded to 0.1; the rounding remainder goes to the largest slice so the sum is exactly 100
    const r = Object.fromEntries(slices.map(s => [s.name, Math.round(s.pct * 10) / 10]));
    if (slices.length) r[slices[0].name] = Math.round((r[slices[0].name] + 100 - Object.values(r).reduce((a, b) => a + b, 0)) * 10) / 10;
    setEdit(Object.fromEntries(all.map(p => [p.name, r[p.name] != null ? String(r[p.name]) : ""])));
  };
  const saveEdit = async () => {
    if (!editOk) return;
    setSaving(true);
    try { await onSaveTargets(Object.fromEntries(Object.entries(edit).filter(([, v]) => +v > 0).map(([k, v]) => [k, +v]))); setEdit(null); }
    finally { setSaving(false); }
  };

  const ref = useRef(null);
  const sig = slices.map(s => s.name + ":" + s.pct.toFixed(3)).join("|");
  useAnime(ref, () => {
    animate(".slice", {
      strokeDasharray: { from: "0 100" }, duration: 700, ease: "outCubic", delay: stagger(90),
    });
    animate(".donut-svg", { rotate: { from: -40, to: 0 }, scale: { from: 0.9, to: 1 }, duration: 900, ease: "outQuart" });
    animate(".dl-row", { opacity: { from: 0, to: 1 }, y: { from: 6, to: 0 }, duration: 380, delay: stagger(25, { start: 150 }) });
  }, [sig], active && total > 0);

  if (!items.length) return <div className="empty">{emptyText}</div>;
  const canToggle = !!onToggle && !edit;
  const driftOf = name => {
    const s = slices.find(x => x.name === name);
    return tgt[name] > 0 ? (s ? s.pct : 0) - tgt[name] : null;
  };
  const worst = hasTargets ? Math.max(...all.map(p => Math.abs(driftOf(p.name) ?? 0))) : 0;

  return (
    <div className="donut-b" ref={ref}>
      <div className="dl-tools">
        {edit
          ? <span>Set a target % per row · they must add up to 100%</span>
          : <span>{onToggle ? `${all.length - offCount} of ${all.length} shown · click a row to hide or show it` : ""}
            {hasTargets && <> · <span className={worst >= DRIFT_WARN ? "dl-warn" : ""}>largest drift {worst.toFixed(1)}pp</span></>}</span>}
        <span className="dl-actions">
          {!edit && offCount > 0 && onShowAll && <button type="button" className="dl-reset" onClick={onShowAll}>Show all</button>}
          {!edit && onSaveTargets && <button type="button" className="dl-reset" onClick={startEdit}>{hasTargets ? "Edit targets" : "Set targets"}</button>}
        </span>
      </div>
      <div className="donut-center">
        <svg id={id} className="donut-svg" width="240" height="240" viewBox="0 0 42 42" onMouseLeave={() => setHi(null)}>
          {tRing.map(t => (
            <circle key={"t" + t.name} className="tring" cx="21" cy="21" r="19.4" fill="transparent" stroke={t.color}
              strokeDasharray={`${Math.max(t.pct - 0.4, 0.1)} ${C - Math.max(t.pct - 0.4, 0.1)}`} strokeDashoffset={t.offset}
              pathLength="100" />
          ))}
          {total > 0 && slices.map(s => (
            <circle key={s.name} className={"slice" + (hi && hi !== s.name ? " dim" : "") + (hi === s.name ? " hi" : "")}
              cx="21" cy="21" r={R} fill="transparent" stroke={s.color}
              strokeDasharray={`${s.pct} ${C - s.pct}`} strokeDashoffset={s.offset}
              onMouseEnter={() => setHi(s.name)} />
          ))}
          {total > 0 ? (
            <>
              <text x="21" y="20.4" textAnchor="middle" className="donut-total">
                {hiSlice ? format(hiSlice.value) : <CountUp value={total} format={format} as="tspan" />}
              </text>
              <text x="21" y="24.3" textAnchor="middle" className="donut-total-lbl">
                {hiSlice ? `${hiSlice.name} · ${hiSlice.pct.toFixed(1)}%${tgt[hiSlice.name] ? ` (target ${tgt[hiSlice.name]}%)` : ""}` : "TOTAL"}
              </text>
            </>
          ) : <text x="21" y="22" textAnchor="middle" className="donut-total-lbl">Nothing selected</text>}
        </svg>
      </div>
      {hasTargets && !edit && <div className="dl-ring-key">Inner ring: now · thin outer ring: target</div>}
      <div className={"dl-grid" + (hasTargets || edit ? " has-tgt" : "")} onMouseLeave={() => setHi(null)}>
        {all.map(p => {
          const isOff = off.has(p.name);
          const s = slices.find(x => x.name === p.name);
          const d = driftOf(p.name);
          const Tag = canToggle ? "button" : "div";
          return (
            <Tag key={p.name} type={canToggle ? "button" : undefined}
              className={"dl-row" + (isOff ? " off" : "") + (hi === p.name ? " hi" : "") + (canToggle ? " clickable" : "")}
              aria-pressed={canToggle ? !isOff : undefined}
              title={canToggle ? (isOff ? "Show " : "Hide ") + p.name : undefined}
              onMouseEnter={() => setHi(isOff ? null : p.name)}
              onClick={canToggle ? () => { onToggle(p.name); setHi(null); } : undefined}>
              <span className="swatch" style={{ background: colorOf(p.name) }} />
              <span className="dl-name">{p.name}</span>
              <span className="dl-val">{!isOff && p.value != null ? format(p.value) : "–"}</span>
              <span className="dl-pct">{s ? s.pct.toFixed(1) + "%" : "–"}</span>
              {edit ? (
                <span className="dl-tin">
                  <input type="number" min="0" max="100" step="0.1" inputMode="decimal" placeholder="–" aria-label={`Target % for ${p.name}`}
                    value={edit[p.name] ?? ""} onChange={e => setEdit(x => ({ ...x, [p.name]: e.target.value }))} />%
                </span>
              ) : (hasTargets || null) && (
                <span className={"dl-tgt" + (d != null && Math.abs(d) >= DRIFT_WARN ? " dl-warn" : "")}
                  title={d == null ? "No target" : `Target ${tgt[p.name]}% · ${Math.abs(d) < 0.05 ? "on target" : `${d > 0 ? "over" : "under"} by ${Math.abs(d).toFixed(1)}pp`}`}>
                  {d == null ? "" : <>{tgt[p.name]}% <em>{Math.abs(d) < 0.05 ? "0.0" : (d > 0 ? "+" : "") + d.toFixed(1)}</em></>}
                </span>
              )}
            </Tag>
          );
        })}
      </div>
      {edit && (
        <div className="dl-edit-bar">
          <span className={editOk ? "" : "dl-warn"}>Total {Math.round(editSum * 10) / 10}%{!editOk && " — must be 100% (or empty to clear)"}</span>
          <span className="dl-actions">
            <button type="button" className="dl-reset" onClick={fillCurrent}>Use current mix</button>
            <button type="button" className="dl-reset" onClick={() => setEdit(Object.fromEntries(all.map(p => [p.name, ""])))}>Clear</button>
            <button type="button" className="btn-secondary" onClick={() => setEdit(null)}>Cancel</button>
            <button type="button" className="btn-primary" disabled={!editOk || saving} onClick={saveEdit}>{saving ? "Saving…" : "Save targets"}</button>
          </span>
        </div>
      )}
    </div>
  );
}
