import { useEffect, useMemo, useRef, useState } from "react";
import { animate, stagger } from "animejs";
import {
  fmtUSD, fmtSh, fmtPct, fmtMoney, fmtSigned, plClass, holdingValue, COLORS, CASH_COLOR, UNTAGGED_COLOR,
  parseTags, allTags, setTagsFor, loadPref, savePref, loadColOrder,
} from "../lib/portfolio.js";
import * as api from "../lib/api.js";
import { useAnime } from "../hooks/anime.js";
import { Icon, Hint, SaveButton, useColumnDrag, sortRows } from "../components/common.jsx";
import Donut, { PieFilter } from "../components/Donut.jsx";
import { AssetBadge } from "./ActivityPage.jsx";
import { ASSET_TYPES, assetLabel, assetColor } from "../lib/assets.js";
import { fmtCash, oneValue } from "../lib/wallet.js";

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

export default function HoldingsPage({ active, holdings, cashBalances, cashShare, rates, onOpenCash, cv, cashBase, notes, setNotes, tags, onTagsChange }) {
  const money = v => fmtMoney(v, cv.base);
  return (
    <>
      <section>
        <h2>Holdings</h2>
        <div className="panel table-wrap">
          <HoldingsTable holdings={holdings} tags={tags} onTagsChange={onTagsChange} active={active} base={cv.base} />
          <Hint style={{ fontSize: 12, marginTop: 10 }}>
            * Price is in the asset's own currency; every other amount is in {cv.base} — past trades converted at
            their trade-date rate, current value at today's rate (1 USD = {cv.live.toFixed(2)} THB).
            Live prices: Yahoo Finance (stocks, ETFs), Binance / Bitkub (crypto) and Finnomena (Thai fund NAV).
            Drag column headers to reorder — your layout is remembered.
          </Hint>
        </div>
      </section>

      <section>
        <h2>Cash</h2>
        <CashPanel balances={cashBalances} share={cashShare} rates={rates} cv={cv} cashBase={cashBase} onOpenCash={onOpenCash} />
      </section>

      <section>
        <TickerPies holdings={holdings} cashBase={cashBase} active={active} money={money} />
      </section>

      <section>
        <h2>Allocation by asset type</h2>
        <div className="panel">
          <TypePie holdings={holdings} cashBase={cashBase} active={active} money={money} />
        </div>
      </section>

      <section>
        <h2>Allocation by tag</h2>
        <div className="panel">
          <TagPie holdings={holdings} tags={tags} cashBase={cashBase} active={active} money={money} />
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
  type:     { label: "Type", left: true, sort: p => assetLabel(p.assetType) },
  price:    { label: "Price", sort: p => p.livePrice ?? null },
  shares:   { label: "Units", sort: p => p.shares },
  curValue: { label: "Current value*", sort: p => p.hasCur ? p.curValue : null },
  avgCost:  { label: "Avg invested/unit", sort: p => p.shares ? p.cost / p.shares : null },
  cost:     { label: "Invested", sort: p => p.cost },
  pl:       { label: "Unrealized P/L", sort: p => p.hasCur ? p.curValue - p.cost : null },
  plPct:    { label: "P/L %", sort: p => (p.hasCur && p.cost) ? (p.curValue - p.cost) / p.cost * 100 : null },
  tags:     { label: "Tags", left: true },
};
const DEFAULT_COL_ORDER = ["ticker", "type", "price", "shares", "curValue", "avgCost", "cost", "pl", "plPct", "tags"];

function HoldingCell({ k, p, tags, onTagsChange, base }) {
  const pl = p.hasCur ? p.curValue - p.cost : null;
  switch (k) {
    case "ticker": return <td className="ticker left">{p.ticker}</td>;
    case "type": return <td className="left"><AssetBadge type={p.assetType} /></td>;
    case "price": return <td>{p.live
      ? <>{fmtMoney(p.livePrice, p.quoteCcy)} <span className={plClass(p.liveChangePct)} style={{ fontSize: 11 }}>{fmtPct(p.liveChangePct)}</span></>
      : "–"}</td>;
    case "shares": return <td>{fmtSh(p.shares, p.assetType)}</td>;
    case "curValue": return <td>{p.hasCur ? fmtMoney(p.curValue, base) : "–"}</td>;
    case "avgCost": return <td>{fmtMoney(p.shares ? p.cost / p.shares : null, base)}</td>;
    case "cost": return <td>{fmtMoney(p.cost, base)}</td>;
    case "pl": return <td className={plClass(pl)}>{pl == null ? "–" : fmtSigned(pl, base)}</td>;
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

function HoldingsTable({ holdings, tags, onTagsChange, active, base }) {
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
  const sig = rows.map(r => r.symbol).join(",");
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
          <tr key={p.symbol}>
            {order.map(k => <HoldingCell key={k} k={k} p={p} tags={tags} onTagsChange={onTagsChange} base={base} />)}
          </tr>
        )) : <tr><td colSpan={order.length} className="empty">No open positions</td></tr>}
      </tbody>
    </table>
  );
}

// ---------- Cash: this portfolio's share of the cash wallet (Main: the whole wallet) ----------
function CashPanel({ balances, share, rates, cv, cashBase, onOpenCash }) {
  const rows = Object.entries(balances || {}).filter(([, v]) => Math.abs(v) > 0.005);
  return (
    <div className="panel">
      {rows.length ? (
        <div className="cash-chips">
          {rows.map(([c, v]) => (
            <div key={c} className="cash-chip">
              <div className="cash-chip-ccy">{c}</div>
              <div className="cash-chip-amt">{fmtCash(v, c)}</div>
              {c !== cv.base && rates[c] != null && <div className="cash-chip-val">≈ {fmtMoney(oneValue(c, v, rates, cv), cv.base)}</div>}
            </div>
          ))}
          <div className="cash-chip cash-chip-total">
            <div className="cash-chip-ccy">Total</div>
            <div className="cash-chip-amt">{fmtMoney(cashBase, cv.base)}</div>
          </div>
        </div>
      ) : <div className="ir-muted">No cash {share === null ? "in the wallet" : "given to this portfolio"}.</div>}
      <Hint style={{ marginTop: 10 }}>
        {share === null
          ? <>The whole cash wallet, unallocated cash included. </>
          : <>This portfolio gets <b>{(+share || 0).toFixed(2)}%</b> of the cash wallet — that share of every currency. </>}
        <button type="button" className="cash-link" onClick={onOpenCash}>Edit balances and shares in Cash →</button>
      </Hint>
    </div>
  );
}

// ---------- Allocation by ticker (invested vs current) ----------
function TickerPies({ holdings, cashBase, active, money }) {
  const [unchecked, toggle] = useUncheckedSet("pieUnchecked");
  // Cash joins the pies as a pseudo-holding (same value on both charts)
  const items = cashBase > 0.005
    ? [...holdings, { ticker: "CASH", cost: cashBase, curValue: cashBase, hasCur: true }]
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
          <Donut id="donutCost" active={active} colorOf={colorOf} format={money}
            items={shown.map(p => ({ name: p.ticker, value: p.cost }))} />
        </div>
        <div className="panel">
          <h2>Allocation by current price</h2>
          <Donut id="donutCur" active={active} colorOf={colorOf} format={money}
            items={shown.map(p => ({ name: p.ticker, value: holdingValue(p) }))} />
        </div>
      </div>
    </>
  );
}

// ---------- Allocation by tag ----------
function TagPie({ holdings, tags, cashBase, active, money }) {
  const [unchecked, toggle] = useUncheckedSet("tagUnchecked");
  const known = allTags(tags);
  const list = cashBase > 0.005 ? [...known, "Cash"] : known; // cash joins as its own tag/slice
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
  if (cashBase > 0.005 && selected.has("Cash")) tagVal.Cash = (tagVal.Cash || 0) + cashBase;
  return (
    <>
      <PieFilter items={list} colorOf={colorOf} unchecked={unchecked} onToggle={toggle} />
      <Donut id="donutTag" active={active} colorOf={colorOf} format={money}
        items={Object.entries(tagVal).map(([name, value]) => ({ name, value }))} />
    </>
  );
}

// ---------- Allocation by asset type (stock / ETF / Thai fund / crypto + cash) ----------
function TypePie({ holdings, cashBase, active, money }) {
  const val = {};
  for (const p of holdings) {
    const name = assetLabel(p.assetType);
    val[name] = (val[name] || 0) + holdingValue(p);
  }
  if (cashBase > 0.005) val.Cash = cashBase;
  const colorOf = name => name === "Cash" ? CASH_COLOR
    : assetColor(ASSET_TYPES.find(a => a.label === name)?.id);
  return <Donut id="donutType" active={active} colorOf={colorOf} format={money}
    items={Object.entries(val).map(([name, value]) => ({ name, value }))} />;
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
