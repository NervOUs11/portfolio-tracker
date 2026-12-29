import { useRef, useState } from "react";
import { animate, stagger } from "animejs";
import { fmtUSD, loadPref, savePref } from "../lib/portfolio.js";
import { balanceTargets } from "../lib/targets.js";
import { moneyToReachTargets, planRebalance } from "../lib/rebalance.js";
import { REBALANCE_MODES, useRebalanceMode } from "../lib/rebalanceMode.js";
import { useAnime } from "../hooks/anime.js";
import { CountUp, Icon } from "./common.jsx";
import PieSlices, { TargetRing } from "./PieRing.jsx";
import Fridge from "./Fridge.jsx";
import { ChipRail, TrayHead, TrayPicture } from "./ChipTray.jsx";
import { CASH_CHIP, chipRails } from "../lib/chipTray.js";
import { useChartStyle } from "../lib/chartStyle.js";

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
 * cashName:  the row that is cash, for the "reach the targets by" plan under the legend
 * packOf:    name → its pack; when given, a fridge of packs (Fridge.jsx) takes the place of the ring, in the same space
 * tray:      true → no ring: the legend itself is a dealer's chip tray (ChipTray.jsx), a rail of chips in every row
 * Slices sweep in clockwise and the total counts up (anime.js) whenever the data changes while visible.
 */
export default function Donut({ id, items, colorOf, active, hidden, onToggle, onShowAll, targets, onSaveTargets, cashName = "CASH", packOf, tray,
  emptyText = "No data", format = v => "$" + fmtUSD(v) }) {
  const off = hidden || new Set();
  const all = items.slice().sort((a, b) => (off.has(a.name) - off.has(b.name)) || ((b.value || 0) - (a.value || 0)));
  const shown = all.filter(p => !off.has(p.name) && p.value > 0);
  const total = shown.reduce((s, p) => s + p.value, 0);
  const styleId = useChartStyle();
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
  // Auto-adjust: rows you type in are locked, the others share the rest so the total stays 100%.
  // The proportions come from the targets being edited, or from the current mix when there are none.
  const [auto, setAutoState] = useState(() => loadPref("targetAuto", true) !== false);
  const [locked, setLocked] = useState([]);
  const [weights, setWeights] = useState({});
  const mix = () => Object.fromEntries(slices.map(s => [s.name, s.pct]));
  const begin = (values, w) => { setEdit(values); setWeights(w); setLocked([]); };
  const balance = (values, lock, name) => {
    const r = balanceTargets(values, weights, lock, name);
    setEdit(r.values); setLocked(r.locked);
  };
  const typeIn = (name, v) => {
    const next = { ...edit, [name]: v };
    if (auto) balance(next, [...locked.filter(n => n !== name), name], name); else setEdit(next);
  };
  const toggleLock = name => (locked.includes(name) ? balance(edit, locked.filter(n => n !== name), name) : setLocked([...locked, name]));
  const setAuto = on => {
    setAutoState(on); savePref("targetAuto", on); setLocked([]);
    // Turned on halfway: what is typed so far becomes the proportions
    if (on && editSum > 0) setWeights(Object.fromEntries(Object.entries(edit).map(([k, v]) => [k, +v || 0])));
  };
  const startEdit = () => begin(Object.fromEntries(all.map(p => [p.name, tgt[p.name] ? String(tgt[p.name]) : ""])), hasTargets ? tgt : mix());
  const fillCurrent = () => {
    // Rounded to 0.1; the rounding remainder goes to the largest slice so the sum is exactly 100
    const r = Object.fromEntries(slices.map(s => [s.name, Math.round(s.pct * 10) / 10]));
    if (slices.length) r[slices[0].name] = Math.round((r[slices[0].name] + 100 - Object.values(r).reduce((a, b) => a + b, 0)) * 10) / 10;
    begin(Object.fromEntries(all.map(p => [p.name, r[p.name] != null ? String(r[p.name]) : ""])), mix());
  };
  const saveEdit = async () => {
    if (!editOk) return;
    setSaving(true);
    try { await onSaveTargets(Object.fromEntries(Object.entries(edit).filter(([, v]) => +v > 0).map(([k, v]) => [k, +v]))); setEdit(null); }
    finally { setSaving(false); }
  };

  // What to trade to reach the targets (the ones being typed, once they add up), hidden rows included.
  // A hidden tag has no value, so there is no plan until every row with a target is shown.
  const [mode, setMode] = useRebalanceMode();
  const planTgt = edit ? (editOk && editSum > 0 ? edit : null) : hasTargets ? tgt : null;
  let plan = null, needs = 0;
  const cash = all.find(p => p.name === cashName)?.value || 0;
  if (onSaveTargets && planTgt && all.every(p => p.value != null || !(+planTgt[p.name] > 0))) {
    const q = { items: all.filter(p => p.name !== cashName && p.value > 0), targets: planTgt, cashName, cash };
    if (mode === "buy") needs = moneyToReachTargets(q);
    const r = planRebalance({ ...q, mode, newMoney: needs });
    if (!r.empty) plan = r;
  }
  const tradeOf = r => (!r || Math.abs(r.trade) < 0.005 ? null
    : r.isCash ? { cls: "", text: `${r.trade > 0 ? "+" : "−"}${format(Math.abs(r.trade))}` }
    : { cls: r.trade > 0 ? "pos" : "neg", text: `${r.trade > 0 ? "Buy" : "Sell"} ${format(Math.abs(r.trade))}` });
  const unlisted = plan ? plan.rows.filter(r => tradeOf(r) && !all.some(p => p.name === r.name)) : [];
  const planText = !plan ? (edit ? "Shown once the targets add up to 100%" : "Show every row that has a target to see the amounts")
    : mode === "buy" ? (needs > 0.005 ? `Needs ${format(needs)} of new money to reach every target without selling`
        + (cash > 0.005 && !(+planTgt[cashName] > 0) ? ` · you have ${format(cash)} in cash` : "") : "Everything is on target")
    : mode === "sell" ? (plan.totSell > 0.005 ? `Sells ${format(plan.totSell)} of what is above target · the money stays as cash` : "Nothing is above its target")
    : plan.totSell + plan.totBuy > 0.005 ? `Sells ${format(plan.totSell)} and buys ${format(plan.totBuy)} · no new money needed` : "Everything is on target";

  // The tray: chips by share, and the target of every row that has one
  const railSet = tray ? chipRails(slices, hasTargets ? Object.fromEntries(tRing.map(t => [t.name, t.pct])) : null) : null;
  const chipColor = name => (name === cashName ? CASH_CHIP : colorOf(name));

  const ref = useRef(null);
  const sig = slices.map(s => s.name + ":" + s.pct.toFixed(3)).join("|");
  useAnime(ref, () => {
    // Pixel slices appear one after the other; the rings' slices sweep in
    if (tray) {
      animate(".tray-rail svg", { opacity: { from: 0 }, x: { from: -14, to: 0 }, duration: 420, ease: "outCubic", delay: stagger(30) });
      return;
    }
    if (packOf) {
      animate(".fr-pack", { opacity: { from: 0 }, duration: 250, ease: "outQuad", delay: stagger(7) });
      animate(".dl-row", { opacity: { from: 0, to: 1 }, y: { from: 6, to: 0 }, duration: 380, delay: stagger(25, { start: 150 }) });
      return;
    }
    if (styleId === "pixel") animate(".slice", { opacity: { from: 0 }, duration: 300, ease: "outQuad", delay: stagger(70) });
    else animate(".slice", { strokeDasharray: { from: "0 100" }, duration: 700, ease: "outCubic", delay: stagger(90) });
    animate(".donut-svg", { rotate: { from: -40, to: 0 }, scale: { from: 0.9, to: 1 }, duration: 900, ease: "outQuart" });
    animate(".dl-row", { opacity: { from: 0, to: 1 }, y: { from: 6, to: 0 }, duration: 380, delay: stagger(25, { start: 150 }) });
  }, [sig, styleId, !!packOf, !!tray], active && total > 0);

  if (!items.length) return <div className="empty">{emptyText}</div>;
  const canToggle = !!onToggle && !edit;
  const driftOf = name => {
    const s = slices.find(x => x.name === name);
    return tgt[name] > 0 ? (s ? s.pct : 0) - tgt[name] : null;
  };
  const worst = hasTargets ? Math.max(...all.map(p => Math.abs(driftOf(p.name) ?? 0))) : 0;

  const grid = (
    <div className={"dl-grid" + (hasTargets || edit ? " has-tgt" : "") + (edit ? " editing" : "")} onMouseLeave={() => setHi(null)}>
      {all.map(p => {
        const isOff = off.has(p.name);
        const s = slices.find(x => x.name === p.name);
        const d = driftOf(p.name);
        const t = tradeOf(plan?.rows.find(r => r.name === p.name));
        const Tag = canToggle ? "button" : "div";
        return (
          <Tag key={p.name} type={canToggle ? "button" : undefined}
            className={"dl-row" + (isOff ? " off" : "") + (hi === p.name ? " hi" : "") + (canToggle ? " clickable" : "")}
            aria-pressed={canToggle ? !isOff : undefined}
            title={canToggle ? (isOff ? "Show " : "Hide ") + p.name : undefined}
            onMouseEnter={() => setHi(isOff ? null : p.name)}
            onClick={canToggle ? () => { onToggle(p.name); setHi(null); } : undefined}>
            <span className="swatch" style={{ background: packOf ? packOf(p.name).look?.can || packOf(p.name).colors[0] : colorOf(p.name), boxShadow: packOf && "0 0 0 1px rgba(var(--ink),.3)" }} />
            <span className="dl-name">{p.name}</span>
            <span className="dl-val">{!isOff && p.value != null ? format(p.value) : "–"}</span>
            {tray && <ChipRail rail={railSet.rails.get(p.name)} room={railSet.room} color={chipColor(p.name)} held={!!s} />}
            <span className="dl-pct">{s ? s.pct.toFixed(1) + "%" : "–"}</span>
            {edit ? (
              <span className="dl-tin">
                {auto && <button type="button" className={"dl-lock" + (locked.includes(p.name) ? " on" : "")} aria-pressed={locked.includes(p.name)}
                  aria-label={`Lock ${p.name}`} title={locked.includes(p.name) ? "Locked: keeps its % · click to let it adjust" : "Adjusts with the rest · click to lock"}
                  onClick={() => toggleLock(p.name)}>{locked.includes(p.name) ? <Icon.lock /> : <Icon.unlock />}</button>}
                <input type="number" min="0" max="100" step="0.1" inputMode="decimal" placeholder="–" aria-label={`Target % for ${p.name}`}
                  value={edit[p.name] ?? ""} onChange={e => typeIn(p.name, e.target.value)} />%
              </span>
            ) : (hasTargets || null) && (
              <span className={"dl-tgt" + (d != null && Math.abs(d) >= DRIFT_WARN ? " dl-warn" : "")}
                title={d == null ? "No target" : `Target ${tgt[p.name]}% · ${Math.abs(d) < 0.05 ? "on target" : `${d > 0 ? "over" : "under"} by ${Math.abs(d).toFixed(1)}pp`}`}>
                {d == null ? "" : <>{tgt[p.name]}% <em>{Math.abs(d) < 0.05 ? "0.0" : (d > 0 ? "+" : "") + d.toFixed(1)}</em></>}
              </span>
            )}
            {t && <span className={"dl-trade " + t.cls}>{t.text}</span>}
          </Tag>
        );
      })}
    </div>
  );

  return (
    <div className="donut-b" ref={ref}>
      <div className="dl-tools">
        {edit
          ? <span>{auto ? "Type a target % · the unlocked rows adjust to keep the total at 100%" : "Set a target % per row · they must add up to 100%"}</span>
          : <span>{onToggle ? `${all.length - offCount} of ${all.length} shown · click a row to hide or show it` : ""}
            {hasTargets && <> · <span className={worst >= DRIFT_WARN ? "dl-warn" : ""}>largest drift {worst.toFixed(1)}pp</span></>}</span>}
        <span className="dl-actions">
          {!edit && offCount > 0 && onShowAll && <button type="button" className="dl-reset" onClick={onShowAll}>Show all</button>}
          {!edit && onSaveTargets && <button type="button" className="dl-reset" onClick={startEdit}>{hasTargets ? "Edit targets" : "Set targets"}</button>}
        </span>
      </div>
      {tray ? null : packOf && total > 0 ? <Fridge id={id} slices={slices} targets={hasTargets ? Object.fromEntries(tRing.map(t => [t.name, t.pct])) : null}
        packOf={packOf} hi={hi} onHover={setHi} total={total} format={format} /> : <div className="donut-center">
        <svg id={id} className="donut-svg" width="240" height="240" viewBox="0 0 42 42" onMouseLeave={() => setHi(null)}>
          <TargetRing styleId={styleId} items={tRing} />
          {total > 0 && <PieSlices styleId={styleId} slices={slices} hi={hi} onHover={setHi} />}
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
      </div>}
      {hasTargets && !edit && <div className="dl-ring-key">{tray ? "Dashed: to buy · line: target" : packOf ? "Dashed: to buy · door or drawer: above target" : "Inner ring: now · thin outer ring: target"}</div>}
      {tray ? (
        <div className="tray">
          <TrayHead>{total > 0 ? <CountUp value={total} format={format} /> : "Nothing selected"}</TrayHead>
          {grid}
          {total > 0 && <TrayPicture room={railSet.room} rows={slices.map(x => ({
            name: x.name, color: chipColor(x.name), amount: format(x.value), share: x.pct.toFixed(1) + "%", rail: railSet.rails.get(x.name) }))} />}
        </div>
      ) : grid}
      {onSaveTargets && (edit || hasTargets) && (
        <div className="dl-plan">
          <span>Reach the targets by</span>
          <div className="chart-range seg-sm" role="group" aria-label="Trades allowed to reach the targets">
            {REBALANCE_MODES.map(([v, l]) => (
              <button key={v} type="button" aria-pressed={mode === v} className={"cr-btn" + (mode === v ? " active" : "")} onClick={() => setMode(v)}>{l}</button>
            ))}
          </div>
          <span className="dl-plan-sum">{planText}{unlisted.map(r => ` · ${r.name}: ${tradeOf(r).text}`)}</span>
        </div>
      )}
      {edit && (
        <div className="dl-edit-bar">
          <span className={editOk ? "" : "dl-warn"}>Total {Math.round(editSum * 10) / 10}%{!editOk && " — must be 100% (or empty to clear)"}</span>
          <span className="dl-actions">
            <label className="dl-auto"><input type="checkbox" checked={auto} onChange={e => setAuto(e.target.checked)} />Auto-adjust</label>
            <button type="button" className="dl-reset" onClick={fillCurrent}>Use current mix</button>
            <button type="button" className="dl-reset" onClick={() => begin(Object.fromEntries(all.map(p => [p.name, ""])), mix())}>Clear</button>
            <button type="button" className="btn-secondary" onClick={() => setEdit(null)}>Cancel</button>
            <button type="button" className="btn-primary" disabled={!editOk || saving} onClick={saveEdit}>{saving ? "Saving…" : "Save targets"}</button>
          </span>
        </div>
      )}
    </div>
  );
}
