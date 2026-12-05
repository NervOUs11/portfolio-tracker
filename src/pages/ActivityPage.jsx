import { useMemo, useRef, useState } from "react";
import { animate, stagger } from "animejs";
import { fmtUSD, fmtSh, fmtDate, loadPref, savePref, loadColOrder } from "../lib/portfolio.js";
import { parseDate, nextTxId } from "../lib/parse.js";
import { useAnime } from "../hooks/anime.js";
import { Icon, showTip, hideTip, useColumnDrag, sortRows } from "../components/common.jsx";

export default function ActivityPage({ active, txs, onChange }) {
  return (
    <>
      <section>
        <div className="panel">
          <h2>Investment activity (buys, USD)</h2>
          <Heatmap txs={txs} active={active} />
        </div>
      </section>
      <section>
        <h2>Transactions</h2>
        <Transactions txs={txs} onChange={onChange} active={active} />
      </section>
    </>
  );
}

// ---------- GitHub contributions-style heatmap ----------
// A cell per day, color intensity = USD bought that day (sells excluded). One year at a time.
const MONTHS = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];

function Heatmap({ txs, active }) {
  const [year, setYearState] = useState(() => +loadPref("heatmapYear", 0));
  const setYear = y => { setYearState(y); savePref("heatmapYear", String(y)); };

  const { byDay, keys, max } = useMemo(() => {
    const byDay = {};
    for (const t of txs) {
      if (t.action !== "Buy") continue; // only real purchases — no sells, no split re-adds
      const k = t.date.toISOString().slice(0, 10);
      byDay[k] = (byDay[k] || 0) + (t.cost ?? t.amount ?? 0);
    }
    const keys = Object.keys(byDay).sort();
    return { byDay, keys, max: keys.length ? Math.max(...Object.values(byDay)) : 0 };
  }, [txs]);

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
    let total = 0;
    const monthStartWeek = {};
    for (let d = 0; d < daysInYear; d++) {
      const dt = new Date(Date.UTC(y, 0, 1 + d));
      const key = dt.toISOString().slice(0, 10);
      const v = byDay[key] || 0;
      total += v;
      const m = dt.getUTCMonth();
      if (monthStartWeek[m] === undefined) monthStartWeek[m] = Math.floor((d + startDow) / 7);
      cells.push({ key, v, lvl: v ? level(v) : 0 });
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
        <div className="hm-head"><b>{y}</b><span>${fmtUSD(grid.total)} invested</span></div>
        <div className="hm-months" style={{ gridTemplateColumns: `repeat(${grid.weeks},15px)` }}>
          {MONTHS.map((m, i) => <span key={m} style={{ gridColumnStart: grid.monthStartWeek[i] + 1 }}>{m}</span>)}
        </div>
        <div className="hm-wrap">
          <div className="hm-days"><span /><span>Mon</span><span /><span>Wed</span><span /><span>Fri</span><span /></div>
          <div className="hm-grid" onMouseLeave={hideTip}>
            {grid.cells.map(c => c.blank
              ? <span key={c.key} className="hm-cell hm-blank" />
              : <span key={c.key} className={"hm-cell" + (c.v ? " hm-l" + c.lvl : "")}
                  onMouseMove={e => showTip(e, (c.v ? "$" + fmtUSD(c.v) + " invested" : "No purchases") + " · " + c.key)} />)}
          </div>
        </div>
      </div>
      <div className="hm-legend">Less
        <span className="hm-cell" /><span className="hm-cell hm-l1" /><span className="hm-cell hm-l2" />
        <span className="hm-cell hm-l3" /><span className="hm-cell hm-l4" /> More
        · brightest = ${fmtUSD(max)} in one day</div>
    </div>
  );
}

// ---------- Transactions table: filter, sort, reorder columns, add / edit / delete ----------
const TX_COLS = {
  date:   { label: "Date", left: true, cell: t => <td>{fmtDate(t.date)}</td> },
  ticker: { label: "Ticker", left: true, cell: t => <td className="ticker left">{t.ticker}</td> },
  action: { label: "Action", left: true, cell: t => <td className="left"><span className={"tag " + t.action}>{t.action}</span></td> },
  price:  { label: "Price", cell: t => <td>{t.price != null ? "$" + fmtUSD(t.price) : "–"}</td> },
  shares: { label: "Shares", cell: t => <td>{fmtSh(t.shares)}</td> },
  amount: { label: "Total paid", cell: t => <td>{t.amount != null ? "$" + fmtUSD(t.amount) : "–"}</td> },
  fee:    { label: "Fee", cell: t => <td>{t.fee != null ? "$" + fmtUSD(t.fee) : "–"}</td> },
  cost:   { label: "Invested", cell: t => <td>{t.cost != null ? "$" + fmtUSD(t.cost) : "–"}</td> },
  note:   { label: "Note", left: true, cell: t => <td className="note left">{t.note || ""}</td> },
};
const TX_DEFAULT_ORDER = ["date", "ticker", "action", "price", "shares", "amount", "fee", "cost", "note"];
const EMPTY_FORM = { date: "", ticker: "", action: "Buy", price: "", shares: "", amount: "", fee: "0", note: "" };

function Transactions({ txs, onChange, active }) {
  const [filter, setFilter] = useState({ ticker: "", action: "", text: "" });
  const [sort, setSort] = useState({ k: "date", dir: -1 });
  const [order, setOrderState] = useState(() => loadColOrder("txColOrder", TX_DEFAULT_ORDER));
  const setOrder = o => { setOrderState(o); savePref("txColOrder", o); };
  const { thProps, over, isDragging } = useColumnDrag(order, setOrder);

  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const [editingId, setEditingId] = useState(null);
  const formRef = useRef(null);

  const tickers = useMemo(() => [...new Set(txs.map(t => t.ticker))].sort(), [txs]);
  const actions = useMemo(() => [...new Set(txs.map(t => t.action))].sort(), [txs]);

  const rows = useMemo(() => {
    const fx = filter.text.toLowerCase();
    const r = txs.filter(t =>
      (!filter.ticker || t.ticker === filter.ticker) && (!filter.action || t.action === filter.action) &&
      (!fx || t.ticker.toLowerCase().includes(fx) || (t.note || "").toLowerCase().includes(fx)));
    return sortRows(r, t => t[sort.k], sort.dir);
  }, [txs, filter, sort]);

  // Rows cascade in whenever the visible set changes (first 40 only — the rest are below the fold)
  const tableRef = useRef(null);
  useAnime(tableRef, () => {
    const trs = [...tableRef.current.querySelectorAll("tbody tr")].slice(0, 40);
    animate(trs, { opacity: { from: 0, to: 1 }, x: { from: -10, to: 0 }, duration: 420, ease: "outQuart", delay: stagger(22) });
  }, [rows], active);

  // Form helpers. Invested is derived: total paid − fee (fee defaults to 0)
  const set = k => e => setForm(f => ({ ...f, [k]: e.target.value }));
  const costVal = form.amount.trim() === "" ? "" : (parseFloat(form.amount) - (parseFloat(form.fee) || 0)).toFixed(2);
  const resetForm = () => { setEditingId(null); setForm(EMPTY_FORM); };

  const openForm = () => {
    resetForm();
    setShowForm(s => !s);
    // the form expands with an anime.js height tween (see effect below)
  };
  useAnime(formRef, root => {
    animate(root, { opacity: { from: 0, to: 1 }, y: { from: -8, to: 0 }, duration: 360, ease: "outQuart" });
  }, [showForm, editingId], showForm);

  const submit = e => {
    e.preventDefault();
    const num = v => (String(v).trim() === "" ? null : Number(v));
    const v = {
      date: parseDate(form.date), ticker: form.ticker.trim().toUpperCase(), action: form.action,
      price: num(form.price), shares: num(form.shares), amount: num(form.amount),
      fee: num(form.fee), cost: num(costVal), note: form.note.trim(),
    };
    if (!v.date || !v.ticker || !v.action) { alert("Date, ticker, and action are required."); return; }
    const next = editingId
      ? txs.map(t => (t.id === editingId ? { ...t, ...v, curValue: null, pl: null } : t))
      : [...txs, { id: nextTxId(), ...v }];
    resetForm();
    onChange(next);
  };

  const edit = t => {
    setEditingId(t.id);
    const str = v => (v == null ? "" : String(v)); // form fields are always strings
    setForm({
      date: t.date ? fmtDate(t.date) : "", ticker: t.ticker || "", action: t.action || "Buy",
      price: str(t.price), shares: str(t.shares), amount: str(t.amount), fee: str(t.fee ?? 0), note: t.note || "",
    });
    setShowForm(true);
    setTimeout(() => formRef.current?.scrollIntoView({ block: "center", behavior: "smooth" }), 0);
  };

  const del = t => {
    if (!confirm(`Delete ${t.action} ${t.ticker} on ${fmtDate(t.date)}?`)) return;
    if (editingId === t.id) resetForm();
    onChange(txs.filter(x => x.id !== t.id));
  };

  const clickHeader = k => {
    if (isDragging()) return; // ignore the click that can follow a drag
    setSort(s => (s.k === k ? { k, dir: -s.dir } : { k, dir: 1 }));
  };

  return (
    <div className="panel">
      <button id="txAddToggle" style={{ marginBottom: 12 }} onClick={openForm}>＋ Add transaction</button>
      {showForm && (
        <form ref={formRef} className="tx-form" style={{ display: "flex" }} onSubmit={submit}>
          <div className="tx-form-title">
            {editingId ? `Editing ${form.ticker} · ${form.date}` : "New transaction"}
          </div>
          <div className="tx-form-fields">
            <label>Date<input type="date" value={form.date} onChange={set("date")} autoFocus /></label>
            <label>Ticker<input type="text" placeholder="VOO" value={form.ticker} onChange={set("ticker")} /></label>
            <label>Action<select value={form.action} onChange={set("action")}><option>Buy</option><option>Sell</option><option>Split</option></select></label>
            <label>Price<input type="number" step="any" min="0" placeholder="0.00" value={form.price} onChange={set("price")} /></label>
            <label>Shares<input type="number" step="any" min="0" placeholder="0.000" value={form.shares} onChange={set("shares")} /></label>
            <label>Total paid<input type="number" step="any" min="0" placeholder="0.00" value={form.amount} onChange={set("amount")} /></label>
            <label>Fee<input type="number" step="any" min="0" value={form.fee} onChange={set("fee")} /></label>
            <label>Invested (= total paid − fee)<input type="number" placeholder="auto" readOnly value={costVal} /></label>
            <label>Note<input type="text" placeholder="optional" value={form.note} onChange={set("note")} /></label>
          </div>
          <div className="tx-form-actions">
            <button type="submit" id="txfSubmit">{editingId ? "Update transaction" : "Add transaction"}</button>
            <button type="button" id="txfCancel" onClick={() => { resetForm(); setShowForm(false); }}>Cancel</button>
          </div>
        </form>
      )}
      <div className="filters">
        <select value={filter.ticker} onChange={e => setFilter(f => ({ ...f, ticker: e.target.value }))}>
          <option value="">All tickers</option>
          {tickers.map(t => <option key={t}>{t}</option>)}
        </select>
        <select value={filter.action} onChange={e => setFilter(f => ({ ...f, action: e.target.value }))}>
          <option value="">All actions</option>
          {actions.map(a => <option key={a}>{a}</option>)}
        </select>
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
                  {TX_COLS[k].label}{sort.k === k && (sort.dir === 1 ? <Icon.sortUp /> : <Icon.sortDown />)}
                </th>
              ))}
              <th className="tx-actions-h left">Actions</th>
            </tr>
          </thead>
          <tbody>
            {rows.length ? rows.map(t => (
              <tr key={t.id}>
                {order.map(k => <TxCell key={k} col={k} t={t} />)}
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

const TxCell = ({ col, t }) => TX_COLS[col].cell(t);
