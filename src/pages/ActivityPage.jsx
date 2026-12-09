import { useMemo, useRef, useState } from "react";
import { animate, stagger } from "animejs";
import { fmtSh, unitDecimals, fmtDate, fmtMoney, totalPaid, investedOf, netProceeds, loadPref, savePref, loadColOrder } from "../lib/portfolio.js";
import { ASSET_TYPES, CURRENCIES, assetLabel, assetColor, txCcy, txSymbol, ccySym, normCryptoTx } from "../lib/assets.js";
import { parseDate, nextTxId } from "../lib/parse.js";
import { useAnime } from "../hooks/anime.js";
import { Icon, showTip, hideTip, useColumnDrag, sortRows, ConfirmDialog, Modal } from "../components/common.jsx";
import TickerSearch from "../components/TickerSearch.jsx";
import { isRatioSplit, splitFactor, fmtRatio } from "../lib/splits.js";
import Select from "../components/Select.jsx";

// portfolios: set on Main (every portfolio combined) — rows carry their portfolio as pid
export default function ActivityPage({ active, txs, onChange, cv, holdings, portfolios = null }) {
  // Asset type per symbol for older transactions saved without one (inferred from the live quote)
  const inferred = useMemo(() => Object.fromEntries(holdings.map(p => [p.symbol, p.assetType])), [holdings]);
  return (
    <>
      <section>
        <div className="panel">
          <h2>Investment activity ({cv.base})</h2>
          <Heatmap txs={txs} active={active} cv={cv} />
        </div>
      </section>
      <section>
        <h2>Transactions</h2>
        <Transactions txs={txs} onChange={onChange} active={active} cv={cv} inferred={inferred} portfolios={portfolios} />
      </section>
    </>
  );
}

// ---------- GitHub contributions-style heatmap ----------
// A cell per day. Buys green, sells red; a day with both is a bar split by each side's share of the
// money moved. Intensity = money moved that day (buys + sells). A split adds a purple corner dot.
// One year at a time.
const MONTHS = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];

const HM_ALPHA = [0, .25, .45, .7, 1];
const HM_BUY = "48,209,88", HM_SELL = "255,69,58";
// Cell fill: one colour for a one-sided day, a green|red bar split by share of money for a mixed day
function cellBg(v, lvl) {
  const a = HM_ALPHA[lvl];
  if (!a) return undefined; // split-only day: plain cell + dot
  const g = `rgba(${HM_BUY},${a})`, r = `rgba(${HM_SELL},${a})`;
  if (v.buy > 0 && v.sell > 0) {
    // Two colours in a 12px cell need some strength to read, so a mixed day is never fainter than .55
    const m = Math.max(a, .55), g2 = `rgba(${HM_BUY},${m})`, r2 = `rgba(${HM_SELL},${m})`;
    const p = Math.round(v.buy / (v.buy + v.sell) * 100);
    return `linear-gradient(90deg, ${g2} ${p}%, ${r2} ${p}%)`;
  }
  return v.buy > 0 ? g : r;
}
function dayTip(v, money) {
  if (!v) return "No activity";
  const parts = [];
  if (v.buy) parts.push("Bought " + money(v.buy));
  if (v.sell) parts.push("Sold " + money(v.sell));
  if (v.splits.length) parts.push("Split " + v.splits.join(", "));
  return parts.join(" · ");
}

function Heatmap({ txs, active, cv }) {
  const money = v => fmtMoney(v, cv.base);
  const [year, setYearState] = useState(() => +loadPref("heatmapYear", 0));
  const setYear = y => { setYearState(y); savePref("heatmapYear", String(y)); };

  const { byDay, keys, max } = useMemo(() => {
    const byDay = {};
    const day = k => (byDay[k] ||= { buy: 0, sell: 0, splits: [] });
    for (const t of txs) {
      const d = day(t.date.toISOString().slice(0, 10));
      if (t.action === "Buy") d.buy += cv.tx(t, investedOf(t));
      // Sell: net proceeds, as on the Net invested card
      else if (t.action === "Sell") d.sell += cv.tx(t, netProceeds(t));
      else if (t.action === "Split") d.splits.push(t.ticker + (isRatioSplit(t) ? " " + fmtRatio(t) : ""));
    }
    const keys = Object.keys(byDay).sort();
    const max = Math.max(0, ...Object.values(byDay).map(d => d.buy + d.sell));
    return { byDay, keys, max };
  }, [txs, cv]);

  const years = [];
  if (keys.length) for (let y = +keys[0].slice(0, 4); y <= +keys[keys.length - 1].slice(0, 4); y++) years.push(y);
  const y = years.includes(year) ? year : years[years.length - 1]; // default: most recent year

  const grid = useMemo(() => {
    if (!y) return null;
    const level = v => v <= 0 ? 0 : v <= max * 0.25 ? 1 : v <= max * 0.5 ? 2 : v <= max * 0.75 ? 3 : 4;
    const startDow = new Date(Date.UTC(y, 0, 1)).getUTCDay(); // 0 = Sunday
    const daysInYear = (Date.UTC(y + 1, 0, 1) - Date.UTC(y, 0, 1)) / 86400000;
    const cells = [];
    for (let i = 0; i < startDow; i++) cells.push({ blank: true, key: "b" + i });
    const total = { buy: 0, sell: 0, splits: 0 };
    const monthStartWeek = {};
    for (let d = 0; d < daysInYear; d++) {
      const dt = new Date(Date.UTC(y, 0, 1 + d));
      const key = dt.toISOString().slice(0, 10);
      const v = byDay[key];
      if (v) { total.buy += v.buy; total.sell += v.sell; total.splits += v.splits.length; }
      const m = dt.getUTCMonth();
      if (monthStartWeek[m] === undefined) monthStartWeek[m] = Math.floor((d + startDow) / 7);
      cells.push({ key, v, lvl: v ? level(v.buy + v.sell) : 0 });
    }
    return { cells, total, monthStartWeek, weeks: Math.ceil((startDow + daysInYear) / 7) };
  }, [y, byDay, max]);

  // Cells ripple in diagonally from the top-left (anime.js grid stagger)
  const ref = useRef(null);
  useAnime(ref, () => {
    animate(".hm-grid .hm-cell", {
      scale: { from: 0, to: 1 }, opacity: { from: 0, to: 1 }, duration: 380, ease: "outBack(2)",
      delay: stagger(9, { grid: [7, grid.weeks], from: "first" }),
    });
  }, [y, txs], active && !!grid);

  if (!grid) return <div className="empty">No data</div>;
  return (
    <div id="heatmap" ref={ref}>
      <div className="hm-years">
        {years.map(yr => (
          <button key={yr} className={"hm-year-btn" + (yr === y ? " active" : "")} onClick={() => setYear(yr)}>{yr}</button>
        ))}
      </div>
      <div className="heatmap-year">
        <div className="hm-head"><b>{y}</b><span>
          {money(grid.total.buy)} bought · {money(grid.total.sell)} sold
          {grid.total.splits > 0 && <> · {grid.total.splits} split{grid.total.splits > 1 ? "s" : ""}</>}
        </span></div>
        <div className="hm-months" style={{ gridTemplateColumns: `repeat(${grid.weeks},15px)` }}>
          {MONTHS.map((m, i) => <span key={m} style={{ gridColumnStart: grid.monthStartWeek[i] + 1 }}>{m}</span>)}
        </div>
        <div className="hm-wrap">
          <div className="hm-days"><span /><span>Mon</span><span /><span>Wed</span><span /><span>Fri</span><span /></div>
          <div className="hm-grid" onMouseLeave={hideTip}>
            {grid.cells.map(c => c.blank
              ? <span key={c.key} className="hm-cell hm-blank" />
              : <span key={c.key} className={"hm-cell" + (c.v?.splits.length ? " hm-split" : "")}
                  style={c.v ? { background: cellBg(c.v, c.lvl) } : undefined}
                  onMouseMove={e => showTip(e, dayTip(c.v, money) + " · " + c.key)} />)}
          </div>
        </div>
      </div>
      <div className="hm-legend">
        <span className="hm-key"><span className="hm-cell" style={{ background: cellBg({ buy: 1, sell: 0 }, 3) }} />Buy</span>
        <span className="hm-key"><span className="hm-cell" style={{ background: cellBg({ buy: 0, sell: 1 }, 3) }} />Sell</span>
        <span className="hm-key"><span className="hm-cell" style={{ background: cellBg({ buy: 2, sell: 1 }, 3) }} />Both, by share</span>
        <span className="hm-key"><span className="hm-cell hm-split" />Split</span>
        <span className="hm-key hm-scale">Less
          {[1, 2, 3, 4].map(l => <span key={l} className="hm-cell" style={{ background: cellBg({ buy: 1, sell: 0 }, l) }} />)}
          More · brightest = {money(max)} in one day</span>
      </div>
    </div>
  );
}

// ---------- Transactions table: filter, sort, reorder columns, add / edit / delete ----------
// Money cells are in the transaction's own currency (what was actually paid)
const m = (t, v) => fmtMoney(v, txCcy(t));
const TX_COLS = {
  date:   { label: "Date", left: true, cell: t => <td>{fmtDate(t.date)}</td> },
  ticker: { label: "Ticker", left: true, cell: (t, x) => <td className="ticker left">{t.ticker}
    {x.pfName && <span className="pf-tag" title="Portfolio">{x.pfName(t)}</span>}</td> },
  type:   { label: "Type", left: true, sortVal: (t, x) => x.typeOf(t), cell: (t, x) => <td className="left"><AssetBadge type={x.typeOf(t)} /></td> },
  action: { label: "Action", left: true, cell: t => <td className="left"><span className={"tag " + t.action}>{t.action}</span></td> },
  price:  { label: "Price", cell: t => <td>{isRatioSplit(t) ? "–" : m(t, t.price)}</td> },
  shares: { label: "Units", sortVal: t => (isRatioSplit(t) ? null : t.shares),
    cell: (t, x) => <td>{isRatioSplit(t) ? <span className="split-ratio">{fmtRatio(t)} split</span> : fmtSh(t.shares, x.typeOf(t))}</td> },
  amount: { label: { Buy: "Total paid", Sell: "Total received", mixed: "Paid / received" }, sortVal: t => (isRatioSplit(t) ? null : t.action === "Sell" ? t.amount : totalPaid(t)),
    cell: t => isRatioSplit(t) ? <td>–</td>
      : <td>{m(t, t.action === "Sell" ? t.amount : totalPaid(t))}<span className="ccy-badge">{txCcy(t)}</span></td> },
  fee:    { label: "Fee", cell: t => <td>{m(t, t.fee)}</td> },
  cost:   { label: { Buy: "Invested", Sell: "Net proceeds", mixed: "Invested / proceeds" }, sortVal: t => (isRatioSplit(t) ? null : t.action === "Sell" ? t.cost : investedOf(t)),
    cell: t => <td>{isRatioSplit(t) ? "–" : m(t, t.action === "Sell" ? t.cost : investedOf(t))}</td> },
  note:   { label: "Note", left: true, cell: t => <td className="note left">{t.note || ""}</td> },
};
const TX_DEFAULT_ORDER = ["date", "ticker", "type", "action", "price", "shares", "amount", "fee", "cost", "note"];
const EMPTY_FORM = { pid: "", date: "", ticker: "", assetType: "stock", currency: "USD", fx: "", action: "Buy", price: "", shares: "", amount: "", fee: "0", splitTo: "", splitFrom: "1", note: "" };

const PRICE_SOURCE = {
  stock: "as a stock on Yahoo Finance",
  etf: "as an ETF on Yahoo Finance",
  fund: "as a Thai fund (daily NAV from Finnomena)",
  crypto: "as a coin on Binance (USDT pair), or on Bitkub in THB if Binance doesn't list it",
};

export function AssetBadge({ type }) {
  const c = assetColor(type);
  return <span className="asset-badge" style={{ color: c, background: c + "29" }}>{assetLabel(type)}</span>;
}

function Transactions({ txs, onChange, active, cv, inferred, portfolios }) {
  const typeOf = t => t.assetType || inferred[txSymbol(t)] || "stock";
  const pfNames = useMemo(() => Object.fromEntries((portfolios || []).map(p => [p.id, p.name])), [portfolios]);
  const pfName = portfolios ? t => pfNames[t.pid] || "?" : null;
  const [filter, setFilter] = useState({ ticker: "", action: "", type: "", text: "", pid: "" });
  const [sort, setSort] = useState({ k: "date", dir: -1 });
  const [order, setOrderState] = useState(() => loadColOrder("txColOrder", TX_DEFAULT_ORDER));
  const setOrder = o => { setOrderState(o); savePref("txColOrder", o); };
  const { thProps, over, isDragging } = useColumnDrag(order, setOrder);

  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const [editingId, setEditingId] = useState(null);
  const [formError, setFormError] = useState("");
  const [pendingDel, setPendingDel] = useState(null); // transaction awaiting delete confirmation

  const tickers = useMemo(() => [...new Set(txs.map(t => t.ticker))].sort(), [txs]);
  const actions = useMemo(() => [...new Set(txs.map(t => t.action))].sort(), [txs]);

  const rows = useMemo(() => {
    const fx = filter.text.toLowerCase();
    const r = txs.filter(t =>
      (!filter.ticker || t.ticker === filter.ticker) && (!filter.action || t.action === filter.action) &&
      (!filter.type || typeOf(t) === filter.type) && (!filter.pid || t.pid === filter.pid) &&
      (!fx || t.ticker.toLowerCase().includes(fx) || (t.note || "").toLowerCase().includes(fx)));
    const col = TX_COLS[sort.k];
    return sortRows(r, t => (col?.sortVal ? col.sortVal(t, { typeOf }) : t[sort.k]), sort.dir);
  }, [txs, filter, sort, inferred]);

  // Rows cascade in whenever the visible set changes (first 40 only — the rest are below the fold)
  const tableRef = useRef(null);
  useAnime(tableRef, () => {
    const trs = [...tableRef.current.querySelectorAll("tbody tr")].slice(0, 40);
    animate(trs, { opacity: { from: 0, to: 1 }, x: { from: -10, to: 0 }, duration: 420, ease: "outQuart", delay: stagger(22) });
  }, [rows], active);

  // Form helpers. Invested is derived: total paid − fee (fee defaults to 0)
  const set = k => e => setForm(f => ({ ...f, [k]: e.target.value }));

  // Units of the form's ticker held on its trade date (today if no date), not counting the row being
  // edited: buys and split re-adds add, sells subtract. Drives "Sell all" and the holding hint.
  const formTicker = form.ticker.trim().toUpperCase();
  const held = useMemo(() => {
    if (!formTicker) return null;
    const until = parseDate(form.date) || new Date();
    let units = 0, any = false;
    for (const t of txs) {
      if (t.id === editingId || t.ticker !== formTicker || t.date > until) continue;
      if (portfolios && t.pid !== form.pid) continue; // Main: units held in the chosen portfolio
      any = true;
      if (isRatioSplit(t)) units *= splitFactor(t);
      else units += (t.action === "Sell" ? -1 : 1) * (t.shares || 0);
    }
    return any ? Math.max(0, +units.toFixed(8)) : null; // 8 dp: drops float residue, keeps fund units exact
  }, [txs, formTicker, form.date, editingId, form.pid, portfolios]);
  const sellAll = () => setForm(f => ({ ...f, shares: String(held) }));
  const oversell = form.action === "Sell" && held != null && +form.shares > held + 1e-9;
  // Thai fund: total paid is NAV × units (the front-end fee is already inside the NAV)
  const isFund = form.assetType === "fund";
  const isSplit = form.action === "Split";
  const isSell = form.action === "Sell";
  const fundTotal = form.price.trim() !== "" && form.shares.trim() !== ""
    ? (parseFloat(form.price) * parseFloat(form.shares)).toFixed(2) : "";
  const amountVal = isFund ? fundTotal : form.amount;
  const costVal = amountVal.trim() === "" ? "" : (parseFloat(amountVal) - (parseFloat(form.fee) || 0)).toFixed(2);
  const resetForm = () => {
    setEditingId(null);
    setFormError("");
    setForm(f => ({ ...EMPTY_FORM, currency: cv.base, pid: portfolios ? (f.pid || portfolios[0]?.id || "") : "" }));
  };
  // A Thai fund is bought in baht — switch the currency along with the type
  const setType = e => {
    const assetType = e.target.value;
    setForm(f => ({ ...f, assetType, currency: assetType === "fund" ? "THB" : f.currency }));
  };
  // Tickers already in this portfolio with the chosen asset type — offered first in the search dropdown
  const knownTickers = useMemo(() => {
    const seen = new Map();
    for (const t of txs) if (typeOf(t) === form.assetType && !seen.has(t.ticker)) seen.set(t.ticker, { ticker: t.ticker });
    return [...seen.values()];
  }, [txs, form.assetType, inferred]);
  const autoFx = cv.rateOn(form.date || new Date().toISOString().slice(0, 10));
  const sym = ccySym(form.currency);

  const openForm = () => { resetForm(); setShowForm(true); };
  const closeForm = () => { resetForm(); setShowForm(false); };

  const submit = e => {
    e.preventDefault();
    const num = v => (String(v).trim() === "" ? null : Number(v));
    // A pair ticker (THB_BTC) is saved as the coin (BTC), crypto, paid in the pair's currency (THB)
    const { ccyDefaulted, ...v } = normCryptoTx({
      date: parseDate(form.date), ticker: form.ticker.trim().toUpperCase(), action: form.action,
      assetType: form.assetType, currency: form.currency, fx: num(form.fx),
      price: num(form.price), shares: num(form.shares), amount: num(amountVal),
      fee: num(form.fee), cost: num(costVal), note: form.note.trim(), splitTo: null, splitFrom: null,
    });
    if (!v.date || !v.ticker || !v.action) { setFormError("Date, ticker, and action are required."); return; }
    if (portfolios) {
      if (!form.pid) { setFormError("Choose the portfolio this transaction belongs to."); return; }
      v.pid = form.pid; // Main: the row is saved in (or moved to) that portfolio
    }
    if (isSplit) {
      // A split only carries its ratio: units × splitTo/splitFrom, no money, cost basis unchanged
      const to = num(form.splitTo), from = num(form.splitFrom);
      if (!(to > 0) || !(from > 0)) { setFormError("Enter the split ratio, e.g. 4 : 1."); return; }
      Object.assign(v, { splitTo: to, splitFrom: from, price: null, shares: null, amount: null, fee: null, cost: null, fx: null });
    }
    if (editingId) {
      // A ticker has one asset type: changing it on one row changes every row of that ticker
      // (otherwise the rows would split into two holdings priced from different sources) — ask first.
      const orig = txs.find(t => t.id === editingId);
      const oldType = orig && typeOf(orig);
      if (orig && v.assetType !== oldType) {
        const others = txs.filter(t => t.id !== orig.id && t.ticker === orig.ticker && typeOf(t) === oldType);
        if (others.length) { setTypeChange({ v, orig, oldType, count: others.length + 1 }); return; }
      }
    }
    save(v);
  };

  // Write the form values; with typeChange, also give the other rows of the ticker the new type
  const save = (v, typeChange = null) => {
    const next = editingId
      ? txs.map(t => {
          if (t.id === editingId) return { ...t, ...v, curValue: null, pl: null };
          if (typeChange && t.ticker === typeChange.orig.ticker && typeOf(t) === typeChange.oldType)
            return { ...t, assetType: v.assetType };
          return t;
        })
      : [...txs, (() => {
          const id = nextTxId();
          return portfolios ? { id: v.pid + "/" + id, srcId: id, ...v } : { id, ...v };
        })()];
    closeForm();
    onChange(next);
  };
  const [typeChange, setTypeChange] = useState(null); // { v, orig, oldType, count } awaiting confirmation

  const edit = t => {
    setEditingId(t.id);
    setFormError("");
    const str = v => (v == null ? "" : String(v)); // form fields are always strings
    setForm({
      pid: t.pid || "", date: t.date ? fmtDate(t.date) : "", ticker: t.ticker || "", action: t.action || "Buy",
      assetType: typeOf(t), currency: txCcy(t), fx: str(t.fx),
      price: str(t.price), shares: str(t.shares), amount: str(t.amount), fee: str(t.fee ?? 0), note: t.note || "",
      splitTo: str(t.splitTo), splitFrom: str(t.splitFrom ?? 1),
    });
    setShowForm(true);
  };

  const del = t => setPendingDel(t);
  const confirmDel = () => {
    const t = pendingDel;
    setPendingDel(null);
    if (editingId === t.id) closeForm();
    onChange(txs.filter(x => x.id !== t.id));
  };

  const clickHeader = k => {
    if (isDragging()) return; // ignore the click that can follow a drag
    setSort(s => (s.k === k ? { k, dir: -s.dir } : { k, dir: 1 }));
  };

  return (
    <div className="panel">
      {typeChange && (
        <ConfirmDialog title={`Change ${typeChange.orig.ticker} to ${assetLabel(typeChange.v.assetType)}?`}
          confirmLabel={`Change all ${typeChange.count}`}
          onCancel={() => setTypeChange(null)}
          onConfirm={() => { const tc = typeChange; setTypeChange(null); save(tc.v, tc); }}>
          <p>A ticker has one asset type. Changing <b>{typeChange.orig.ticker}</b> from <b>{assetLabel(typeChange.oldType)}</b> to{" "}
            <b>{assetLabel(typeChange.v.assetType)}</b> changes it on <b>all {typeChange.count} transactions</b> of {typeChange.orig.ticker},
            not just this one.</p>
          <p>Its price will then be looked up {PRICE_SOURCE[typeChange.v.assetType]}.
            Your other edits apply to this transaction only.</p>
        </ConfirmDialog>
      )}
      {pendingDel && (
        <ConfirmDialog title="Delete this transaction?" confirmLabel="Delete" danger
          onCancel={() => setPendingDel(null)} onConfirm={confirmDel}>
          <p><b>{pendingDel.action} {pendingDel.ticker}</b> on <b>{fmtDate(pendingDel.date)}</b>
            {pendingDel.shares != null && <> · {fmtSh(pendingDel.shares, typeOf(pendingDel))} {pendingDel.shares === 1 ? "unit" : "units"}</>}
            {portfolios && pfName && <> · {pfName(pendingDel)}</>}</p>
          <p>This can't be undone.</p>
        </ConfirmDialog>
      )}
      <button id="txAddToggle" style={{ marginBottom: 12 }} onClick={openForm}>＋ Add transaction</button>
      {showForm && (
        <Modal onClose={closeForm} className="modal-wide" labelledBy="txFormTitle">
        <form className="tx-form" onSubmit={submit}>
          <h3 id="txFormTitle" className="tx-form-title">
            {editingId ? `Edit ${form.ticker} · ${form.date}` : "New transaction"}
          </h3>
          <div className="tx-form-fields">
            {portfolios && (
              <label>Portfolio<Select value={form.pid} onChange={v => setForm(f => ({ ...f, pid: v }))}
                options={portfolios.map(p => ({ value: p.id, label: p.name }))} /></label>
            )}
            <label>Date<input type="date" value={form.date} onChange={set("date")} autoFocus={!editingId} /></label>
            <label>Asset type<Select value={form.assetType} onChange={v => setType({ target: { value: v } })}
              options={ASSET_TYPES.map(a => ({ value: a.id, label: a.label }))} /></label>
            <label>{form.assetType === "fund" ? "Fund code" : "Ticker"}
              <TickerSearch value={form.ticker} type={form.assetType} known={knownTickers}
                placeholder={"Search " + (ASSET_TYPES.find(a => a.id === form.assetType)?.placeholder || "")}
                onChange={v => setForm(f => ({ ...f, ticker: v }))} /></label>
            <label>Action<Select value={form.action} onChange={v => set("action")({ target: { value: v } })} options={["Buy", "Sell", "Split"]} /></label>
            {isSplit ? (
              <div className="units-field">
                <label>Split ratio (new : old)
                  <span className="ratio-inputs">
                    <input type="number" step="any" min="0" placeholder="4" value={form.splitTo} onChange={set("splitTo")} />
                    <b>:</b>
                    <input type="number" step="any" min="0" placeholder="1" value={form.splitFrom} onChange={set("splitFrom")} />
                  </span></label>
                {held != null && +form.splitTo > 0 && +form.splitFrom > 0 && (
                  <div className="units-hint">You hold {fmtSh(held, form.assetType)} → {fmtSh(held * form.splitTo / form.splitFrom, form.assetType)} after the split · cost basis unchanged</div>
                )}
              </div>
            ) : <>
            <label>Paid in<Select value={form.currency} onChange={v => set("currency")({ target: { value: v } })}
              options={CURRENCIES.map(c => ({ value: c, label: `${ccySym(c)} ${c}` }))} /></label>
            <label>Price ({sym}){form.assetType === "fund" ? " / NAV" : ""}<input type="number" step="any" min="0" placeholder="0.00" value={form.price} onChange={set("price")} /></label>
            <div className="units-field">
              <label>{form.assetType === "stock" || form.assetType === "etf" ? "Shares" : "Units"}
                <input type="number" step="any" min="0" placeholder={(0).toFixed(unitDecimals(form.assetType))} value={form.shares} onChange={set("shares")}
                  className={oversell ? "input-warn" : ""} /></label>
              {form.action === "Sell" && held != null && (
                <div className="units-hint">
                  <span className={oversell ? "ir-warn" : ""}>{oversell ? "More than you hold: " : "You hold "}{fmtSh(held, form.assetType)}</span>
                  {held > 0 && +form.shares !== held &&
                    <button type="button" className="sell-all" onClick={sellAll} title={`Fill in all ${held} units`}>Sell all</button>}
                </div>
              )}
            </div>
            {isFund
              ? <label>{isSell ? "Total received" : "Total paid"} ({sym}) = NAV × units<input type="number" placeholder="auto" readOnly value={fundTotal} /></label>
              : <label>{isSell ? "Total received" : "Total paid"} ({sym})<input type="number" step="any" min="0" placeholder="0.00" value={form.amount} onChange={set("amount")} /></label>}
            <label>Fee ({sym})<input type="number" step="any" min="0" value={form.fee} onChange={set("fee")} /></label>
            <label title={isSell ? "Net proceeds = total received − fee" : undefined}>{isSell ? "Net proceeds (− fee)" : "Invested (= total paid − fee)"}<input type="number" placeholder="auto" readOnly value={costVal} /></label>
            <label title="Exchange rate used to convert this trade into the other currency. Leave empty to use that day's market rate.">
              FX rate (THB per USD)<input type="number" step="any" min="0" placeholder={"auto " + autoFx.toFixed(2)} value={form.fx} onChange={set("fx")} /></label>
            </>}
            <label>Note<input type="text" placeholder="optional" value={form.note} onChange={set("note")} /></label>
          </div>
          {formError && <div className="tx-form-error" role="alert">{formError}</div>}
          <div className="tx-form-actions">
            <button type="button" id="txfCancel" onClick={closeForm}>Cancel</button>
            <button type="submit" id="txfSubmit">{editingId ? "Update transaction" : "Add transaction"}</button>
          </div>
        </form>
        </Modal>
      )}
      <div className="filters">
        {portfolios && (
          <Select value={filter.pid} onChange={v => setFilter(f => ({ ...f, pid: v }))} ariaLabel="Portfolio"
            options={[{ value: "", label: "All portfolios" }, ...portfolios.map(p => ({ value: p.id, label: p.name }))]} />
        )}
        <Select value={filter.ticker} onChange={v => setFilter(f => ({ ...f, ticker: v }))} ariaLabel="Ticker"
          options={[{ value: "", label: "All tickers" }, ...tickers]} />
        <Select value={filter.type} onChange={v => setFilter(f => ({ ...f, type: v }))} ariaLabel="Asset type"
          options={[{ value: "", label: "All asset types" }, ...ASSET_TYPES.map(a => ({ value: a.id, label: a.label }))]} />
        <Select value={filter.action} onChange={v => setFilter(f => ({ ...f, action: v }))} ariaLabel="Action"
          options={[{ value: "", label: "All actions" }, ...actions]} />
        <input type="text" placeholder="Search notes, tickers…" value={filter.text}
          onChange={e => setFilter(f => ({ ...f, text: e.target.value }))} />
      </div>
      <div className="table-wrap" style={{ maxHeight: 480, overflowY: "auto" }} ref={tableRef}>
        <table id="txTable">
          <thead>
            <tr>
              {order.map(k => (
                <th key={k} {...thProps(k)} onClick={() => clickHeader(k)}
                  className={(TX_COLS[k].left ? "left" : "") + (over === k ? " drag-over" : "")}
                  title="Click to sort · drag to reorder">
                  {colLabel(k, filter.action)}{sort.k === k && (sort.dir === 1 ? <Icon.sortUp /> : <Icon.sortDown />)}
                </th>
              ))}
              <th className="tx-actions-h left">Actions</th>
            </tr>
          </thead>
          <tbody>
            {rows.length ? rows.map(t => (
              <tr key={t.id}>
                {order.map(k => <TxCell key={k} col={k} t={t} x={{ typeOf, pfName }} />)}
                <td className="tx-actions">
                  <button className="tx-edit" title="Edit" onClick={() => edit(t)}><Icon.edit /></button>
                  <button className="tx-del" title="Delete" onClick={() => del(t)}><Icon.del /></button>
                </td>
              </tr>
            )) : <tr><td colSpan={order.length + 1} className="empty">No matching transactions</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}

const TxCell = ({ col, t, x }) => TX_COLS[col].cell(t, x);

// Money columns mean different things on a buy (paid / invested) and a sell (received / net proceeds):
// the header follows the action filter, and says both when buys and sells are mixed
function colLabel(k, action) {
  const l = TX_COLS[k].label;
  return typeof l === "string" ? l : l[action === "Buy" || action === "Sell" ? action : "mixed"];
}
