import { useEffect, useMemo, useRef, useState } from "react";
import { animate, stagger } from "animejs";
import {
  fmtUSD, fmtSh, fmtPct, plClass, holdingValue, COLORS, CASH_COLOR, UNTAGGED_COLOR,
  parseTags, allTags, setTagsFor, loadPref, savePref, loadColOrder,
} from "../lib/portfolio.js";
import * as api from "../lib/api.js";
import { useAnime } from "../hooks/anime.js";
import { Icon, Hint, SaveButton, useColumnDrag, sortRows } from "../components/common.jsx";
import Donut, { PieFilter } from "../components/Donut.jsx";

// Persisted "unchecked" set for a pie filter
function useUncheckedSet(key) {
  const [set, setSet] = useState(() => new Set(loadPref(key, [])));
  const toggle = name => setSet(prev => {
    const next = new Set(prev);
    next.has(name) ? next.delete(name) : next.add(name);
    savePref(key, [...next]);
    return next;
  });
  return [set, toggle];
}

export default function HoldingsPage({ active, holdings, cash, setCash, usdthb, cashUSD, notes, setNotes, tags, onTagsChange }) {
  return (
    <>
      <section>
        <h2>Holdings</h2>
        <div className="panel table-wrap">
          <HoldingsTable holdings={holdings} tags={tags} onTagsChange={onTagsChange} active={active} />
          <Hint style={{ fontSize: 12, marginTop: 10 }}>
            * Current value / P&amp;L use live Yahoo Finance prices when available; otherwise snapshot values from the CSV.
            Drag column headers to reorder — your layout is remembered.
          </Hint>
        </div>
      </section>

      <section>
        <h2>Cash</h2>
        <CashPanel cash={cash} setCash={setCash} usdthb={usdthb} />
      </section>

      <section>
        <TickerPies holdings={holdings} cashUSD={cashUSD} active={active} />
      </section>

      <section>
        <h2>Allocation by tag</h2>
        <div className="panel">
          <TagPie holdings={holdings} tags={tags} cashUSD={cashUSD} active={active} />
          <Hint>
            Only the tags you select are charted, normalized to 100% among themselves. A stock with several selected tags splits its value equally across them; stocks with no selected tag are excluded. Cash appears as its own slice.
          </Hint>
        </div>
      </section>

      <section>
        <h2>Notes per ticker</h2>
        <NotesPanel holdings={holdings} notes={notes} setNotes={setNotes} />
      </section>
    </>
  );
}

// ---------- Holdings table (sortable, reorderable columns, inline tags) ----------
const HOLDING_COLS = {
  ticker:   { label: "Ticker", left: true, sort: p => p.ticker },
  price:    { label: "Price", sort: p => p.livePrice ?? null },
  shares:   { label: "Shares", sort: p => p.shares },
  curValue: { label: "Current value*", sort: p => p.hasCur ? p.curValue : null },
  avgCost:  { label: "Avg invested/share", sort: p => p.shares ? p.cost / p.shares : null },
  cost:     { label: "Invested", sort: p => p.cost },
  pl:       { label: "Unrealized P/L", sort: p => p.hasCur ? p.curValue - p.cost : null },
  plPct:    { label: "P/L %", sort: p => (p.hasCur && p.cost) ? (p.curValue - p.cost) / p.cost * 100 : null },
  tags:     { label: "Tags", left: true },
};
const DEFAULT_COL_ORDER = ["ticker", "price", "shares", "curValue", "avgCost", "cost", "pl", "plPct", "tags"];

function HoldingCell({ k, p, tags, onTagsChange }) {
  const pl = p.hasCur ? p.curValue - p.cost : null;
  switch (k) {
    case "ticker": return <td className="ticker left">{p.ticker}</td>;
    case "price": return <td>{p.live
      ? <>${fmtUSD(p.livePrice)} <span className={plClass(p.liveChangePct)} style={{ fontSize: 11 }}>{fmtPct(p.liveChangePct)}</span></>
      : "–"}</td>;
    case "shares": return <td>{fmtSh(p.shares)}</td>;
    case "curValue": return <td>{p.hasCur ? "$" + fmtUSD(p.curValue) : "–"}</td>;
    case "avgCost": return <td>${fmtUSD(p.shares ? p.cost / p.shares : null)}</td>;
    case "cost": return <td>${fmtUSD(p.cost)}</td>;
    case "pl": return <td className={plClass(pl)}>{pl == null ? "–" : (pl >= 0 ? "+$" : "-$") + fmtUSD(Math.abs(pl))}</td>;
    case "plPct": {
      const pct = pl != null && p.cost ? pl / p.cost * 100 : null;
      return <td className={plClass(pct)}>{fmtPct(pct)}</td>;
    }
    case "tags": return <TagsCell ticker={p.ticker} tags={tags} onTagsChange={onTagsChange} />;
    default: return <td />;
  }
}

function TagsCell({ ticker, tags, onTagsChange }) {
  const list = parseTags(tags[ticker]);
  const commit = next => onTagsChange(setTagsFor(tags, ticker, next));
  return (
    <td className="left tags-cell">
      {list.map(t => (
        <span key={t} className="tag-chip">
          <span className="tag-text" contentEditable suppressContentEditableWarning spellCheck={false}
            onKeyDown={e => {
              if (e.key === "Escape") { e.currentTarget.textContent = t; e.currentTarget.blur(); }
              else if (e.key === "Enter") { e.preventDefault(); e.currentTarget.blur(); }
            }}
            onBlur={e => {
              const nt = e.currentTarget.textContent.trim();
              if (nt !== t) commit(list.map(x => (x === t ? nt : x)));
            }}>{t}</span>
          <button className="tag-del" title="Delete tag" onClick={() => commit(list.filter(x => x !== t))}>×</button>
        </span>
      ))}
      <input className="tag-add" placeholder="+ tag" onKeyDown={e => {
        if (e.key !== "Enter") return;
        e.preventDefault();
        const val = e.currentTarget.value.trim();
        if (!val) return;
        e.currentTarget.value = "";
        commit([...list, ...val.split(",")]);
      }} />
    </td>
  );
}

function HoldingsTable({ holdings, tags, onTagsChange, active }) {
  const [order, setOrderState] = useState(() => loadColOrder("holdingsColOrder", DEFAULT_COL_ORDER));
  const setOrder = o => { setOrderState(o); savePref("holdingsColOrder", o); };
  const { thProps, over, isDragging } = useColumnDrag(order, setOrder);
  const [sort, setSort] = useState({ k: null, dir: 1 });

  const rows = useMemo(() => {
    if (!sort.k) return holdings;
    const f = sort.k === "tags" ? (p => (tags[p.ticker] || "").toLowerCase()) : HOLDING_COLS[sort.k].sort;
    return sortRows(holdings, f, sort.dir);
  }, [holdings, sort, tags]);

  const ref = useRef(null);
  const sig = rows.map(r => r.ticker).join(",");
  useAnime(ref, () => {
    animate("tbody tr", { opacity: { from: 0, to: 1 }, x: { from: -10, to: 0 }, duration: 420, ease: "outQuart", delay: stagger(35) });
  }, [sig], active);

  const clickHeader = k => {
    if (isDragging()) return;
    setSort(s => (s.k === k ? { k, dir: -s.dir } : { k, dir: 1 }));
  };

  return (
    <table id="holdingsTable" ref={ref}>
      <thead>
        <tr>
          {order.map(k => (
            <th key={k} {...thProps(k)} onClick={() => clickHeader(k)}
              className={(HOLDING_COLS[k].left ? "left" : "") + (over === k ? " drag-over" : "")}
              title="Click to sort · drag to reorder">
              {HOLDING_COLS[k].label}{sort.k === k && (sort.dir === 1 ? <Icon.sortUp /> : <Icon.sortDown />)}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.length ? rows.map(p => (
          <tr key={p.ticker}>
            {order.map(k => <HoldingCell key={k} k={k} p={p} tags={tags} onTagsChange={onTagsChange} />)}
          </tr>
        )) : <tr><td colSpan={order.length} className="empty">No open positions</td></tr>}
      </tbody>
    </table>
  );
}

// ---------- Cash (USD + THB) ----------
function CashPanel({ cash, setCash, usdthb }) {
  const usd = +cash.USD || 0, thb = +cash.THB || 0;
  const thbInUsd = usdthb ? thb / usdthb : null;
  let text = `Total cash ≈ $${fmtUSD(usd + (thbInUsd || 0))}`;
  if (usdthb) text += ` · ฿${fmtUSD(thb)} ≈ $${fmtUSD(thbInUsd)} at 1 USD = ${usdthb.toFixed(2)} THB`;
  else if (thb) text += " · THB not converted (exchange rate unavailable)";
  return (
    <div className="panel">
      <div className="cash-grid">
        <label>USD <input type="number" step="0.01" min="0" value={cash.USD} onChange={e => setCash(c => ({ ...c, USD: e.target.value }))} /></label>
        <label>THB <input type="number" step="0.01" min="0" value={cash.THB} onChange={e => setCash(c => ({ ...c, THB: e.target.value }))} /></label>
        <SaveButton id="cashSave" label="Save" onSave={() => api.saveCash({ USD: usd, THB: thb })} />
      </div>
      <Hint style={{ marginTop: 10 }}>{text}</Hint>
    </div>
  );
}

// ---------- Allocation by ticker (invested vs current) ----------
function TickerPies({ holdings, cashUSD, active }) {
  const [unchecked, toggle] = useUncheckedSet("pieUnchecked");
  // Cash joins the pies as a pseudo-holding (same value on both charts)
  const items = cashUSD > 0.005
    ? [...holdings, { ticker: "CASH", cost: cashUSD, curValue: cashUSD, hasCur: true }]
    : holdings;
  // Stable color per ticker (full-list order), so filtering doesn't recolor slices
  const colorOf = t => t === "CASH" ? CASH_COLOR
    : COLORS[Math.max(0, items.findIndex(p => p.ticker === t)) % COLORS.length];
  const shown = items.filter(p => !unchecked.has(p.ticker));
  return (
    <>
      <PieFilter items={items.map(p => p.ticker)} colorOf={colorOf} unchecked={unchecked} onToggle={toggle} />
      <div className="grid-2">
        <div className="panel">
          <h2>Allocation by invested</h2>
          <Donut id="donutCost" active={active} colorOf={colorOf}
            items={shown.map(p => ({ name: p.ticker, value: p.cost }))} />
        </div>
        <div className="panel">
          <h2>Allocation by current price</h2>
          <Donut id="donutCur" active={active} colorOf={colorOf}
            items={shown.map(p => ({ name: p.ticker, value: holdingValue(p) }))} />
        </div>
      </div>
    </>
  );
}

// ---------- Allocation by tag ----------
function TagPie({ holdings, tags, cashUSD, active }) {
  const [unchecked, toggle] = useUncheckedSet("tagUnchecked");
  const known = allTags(tags);
  const list = cashUSD > 0.005 ? [...known, "Cash"] : known; // cash joins as its own tag/slice
  const colorOf = tag => tag === "Untagged" ? UNTAGGED_COLOR
    : tag === "Cash" ? CASH_COLOR
    : COLORS[Math.max(0, known.indexOf(tag)) % COLORS.length];

  if (!list.length)
    return <Donut id="donutTag" items={[]} colorOf={colorOf} active={active}
      emptyText="Add tags in the Holdings table's Tags column, then they appear here" />;

  // Selected tags only, normalized among themselves. A stock splits its value equally across
  // the selected tags it carries; stocks with no selected tag are excluded.
  const selected = new Set(list.filter(t => !unchecked.has(t)));
  const tagVal = {};
  for (const p of holdings) {
    const v = holdingValue(p);
    const mine = parseTags(tags[p.ticker]).filter(t => selected.has(t));
    if (mine.length) { const share = v / mine.length; mine.forEach(t => (tagVal[t] = (tagVal[t] || 0) + share)); }
  }
  if (cashUSD > 0.005 && selected.has("Cash")) tagVal.Cash = (tagVal.Cash || 0) + cashUSD;
  return (
    <>
      <PieFilter items={list} colorOf={colorOf} unchecked={unchecked} onToggle={toggle} />
      <Donut id="donutTag" active={active} colorOf={colorOf}
        items={Object.entries(tagVal).map(([name, value]) => ({ name, value }))} />
    </>
  );
}

// ---------- Notes per ticker ----------
function NotesPanel({ holdings, notes, setNotes }) {
  const [draft, setDraft] = useState(notes);
  useEffect(() => setDraft(notes), [notes]);
  const save = async () => {
    const clean = {};
    for (const p of holdings) if ((draft[p.ticker] || "").trim()) clean[p.ticker] = draft[p.ticker];
    setNotes(clean);
    await api.saveNotes(clean);
  };
  return (
    <div className="panel">
      {holdings.length ? holdings.map(p => (
        <div className="note-row" key={p.ticker}>
          <span className="ticker">{p.ticker}</span>
          <input type="text" className="note-input" placeholder="Add a note…" value={draft[p.ticker] || ""}
            onChange={e => setDraft(d => ({ ...d, [p.ticker]: e.target.value }))} />
        </div>
      )) : <div className="empty">No holdings</div>}
      <SaveButton id="notesSave" label="Save notes" onSave={save} className="" />
    </div>
  );
}
