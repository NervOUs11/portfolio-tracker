import { useEffect, useMemo, useRef, useState } from "react";
import { animate, stagger } from "animejs";
import { fmtMoney, fmtPct, plClass } from "../lib/portfolio.js";
import { ASSET_TYPES, quoteSymbol } from "../lib/assets.js";
import * as api from "../lib/api.js";
import { targetStatus, setPriceTarget } from "../lib/priceTargets.js";
import { useAnime } from "../hooks/anime.js";
import { Icon, Hint, SectionHead } from "../components/common.jsx";
import Select from "../components/Select.jsx";
import TickerSearch from "../components/TickerSearch.jsx";
import { AssetBadge } from "./ActivityPage.jsx";

const ccyOf = q => (q?.currency === "THB" ? "THB" : "USD");

/**
 * Watchlist: every ticker held in this portfolio plus tickers you watch without owning, each with
 * its live price, today's move and a note. The watch list and the notes are shared by all portfolios.
 */
export default function WatchlistPage({ active, holdings, notes, setNotes, refreshKey, onOpenTicker }) {
  const [watch, setWatch] = useState([]);
  useEffect(() => { api.loadWatchlist().then(l => setWatch(Array.isArray(l) ? l : [])); }, []);
  const saveWatch = async next => {
    setWatch(next);
    try { setWatch(await api.saveWatchlist(next)); } catch { /* server not running — keep it in memory */ }
  };

  // Rows: held first (portfolio order), then watched-only tickers in the order they were added
  const rows = useMemo(() => {
    const out = holdings.map(p => ({
      ticker: p.ticker, type: p.assetType || "stock", symbol: p.symbol, held: true,
      watched: watch.some(w => w.ticker === p.ticker),
    }));
    const heldSyms = new Set(out.map(r => r.symbol));
    for (const w of watch) {
      const symbol = quoteSymbol(w.ticker, w.type);
      if (!heldSyms.has(symbol)) out.push({ ticker: w.ticker, type: w.type, symbol, held: false, watched: true });
    }
    return out;
  }, [holdings, watch]);

  // Quotes for every row (held tickers included, so all rows use the same fresh source)
  const [quotes, setQuotes] = useState({});
  const symKey = rows.map(r => r.symbol).join(",");
  useEffect(() => {
    if (!active || !symKey) return;
    let cancelled = false;
    api.fetchQuotes(symKey.split(",")).then(({ quotes }) => { if (!cancelled) setQuotes(q => ({ ...q, ...quotes })); });
    return () => { cancelled = true; };
  }, [active, symKey, refreshKey]);

  // Add form
  const [type, setType] = useState("stock");
  const [ticker, setTicker] = useState("");
  const [err, setErr] = useState("");
  const add = e => {
    e.preventDefault();
    const t = ticker.trim().toUpperCase();
    if (!t) { setErr("Enter a ticker first"); return; }
    const symbol = quoteSymbol(t, type);
    if (rows.some(r => r.symbol === symbol)) { setErr(`${t} is already on the list`); return; }
    saveWatch([...watch, { ticker: t, type }]);
    setTicker(""); setErr("");
  };
  const remove = r => saveWatch(watch.filter(w => w.ticker !== r.ticker));

  // Buy / sell prices, keyed by quote symbol. The ref holds the latest map, so quick edits don't undo each other.
  const [prices, setPrices] = useState({});
  const pricesRef = useRef(prices);
  const putPrices = p => { pricesRef.current = p; setPrices(p); };
  useEffect(() => { api.loadPriceTargets().then(p => putPrices(p || {})); }, []);
  const savePrice = async (symbol, side, value) => {
    const next = setPriceTarget(pricesRef.current, symbol, side, value);
    putPrices(next);
    await api.savePriceTargets(next);
  };
  const statusOf = r => ["buy", "sell"].map(s => targetStatus(s, prices[r.symbol]?.[s], quotes[r.symbol]?.price));
  const reached = rows.filter(r => statusOf(r).some(s => s?.hit)).length;

  // Notes save per row when the field loses focus
  const saveNote = async (t, text) => {
    const next = { ...notes };
    if (text.trim()) next[t] = text; else delete next[t];
    setNotes(next);
    await api.saveNotes(next);
  };

  const tableRef = useRef(null);
  useAnime(tableRef, () => {
    animate("tbody tr", { opacity: { from: 0, to: 1 }, x: { from: -10, to: 0 }, duration: 420, ease: "outQuart", delay: stagger(30) });
  }, [rows.length], active);

  return (
    <section>
      <SectionHead title="Watchlist" sub={`${rows.filter(r => r.held).length} held · ${rows.filter(r => !r.held).length} watching${reached ? ` · ${reached} at your price` : ""}`}
        infoTitle="Watchlist" info={<>
          <p>Every ticker you hold in this portfolio, plus tickers you add to keep an eye on without owning them.</p>
          <p><b>Buy at / Sell at</b> — prices you are waiting for, in the asset's own currency. Below each is how far the price still has to move; the row lights up once it is at or below your buy price, or at or above your sell price. The app only checks while it is open.</p>
          <p>Notes are saved when you leave the field. The watch list, prices and notes are shared by all portfolios.</p>
        </>} />
      <div className="panel">
        <form className="watch-add" onSubmit={add}>
          <Select value={type} onChange={v => { setType(v); setErr(""); }} ariaLabel="Asset type"
            options={ASSET_TYPES.map(a => ({ value: a.id, label: a.label }))} />
          <TickerSearch value={ticker} type={type} onChange={v => { setTicker(v); setErr(""); }}
            placeholder={"Search " + (ASSET_TYPES.find(a => a.id === type)?.placeholder || "")} />
          <button type="submit" className="btn-primary"><Icon.plus /> Watch</button>
          {err && <span className="watch-err" role="alert">{err}</span>}
        </form>
        <div className="table-wrap">
          <table className="watch-table" ref={tableRef}>
            <thead>
              <tr>
                <th className="left">Ticker</th><th className="left">Type</th><th>Price</th><th>Today</th><th>Buy at</th><th>Sell at</th>
                <th className="left watch-note-col">Note</th><th />
              </tr>
            </thead>
            <tbody>
              {rows.length ? rows.map(r => {
                const q = quotes[r.symbol], [buy, sell] = statusOf(r);
                return (
                  <tr key={r.symbol} className={buy?.hit || sell?.hit ? "pt-hit" : ""}>
                    <td className="ticker left"><button type="button" className="ticker-link" onClick={() => onOpenTicker?.(r.ticker, r.type)}>{r.ticker}</button>
                      {r.held ? <span className="watch-tag held">Held</span> : <span className="watch-tag">Watching</span>}</td>
                    <td className="left"><AssetBadge type={r.type} /></td>
                    <td>{q?.price != null ? fmtMoney(q.price, ccyOf(q)) : "–"}</td>
                    <td className={plClass(q?.changePercent)}>{fmtPct(q?.changePercent ?? null)}</td>
                    {[["buy", buy], ["sell", sell]].map(([side, st]) => (
                      <td key={side}><PriceField side={side} ticker={r.ticker} value={prices[r.symbol]?.[side]} status={st} onSave={v => savePrice(r.symbol, side, v)} /></td>
                    ))}
                    <td className="left"><NoteField ticker={r.ticker} value={notes[r.ticker] || ""} onSave={saveNote} /></td>
                    <td className="watch-actions">
                      {r.watched && !r.held &&
                        <button type="button" className="icon-btn" title={`Stop watching ${r.ticker}`} onClick={() => remove(r)}><Icon.del /></button>}
                    </td>
                  </tr>
                );
              }) : <tr><td colSpan={8} className="empty">Add a ticker above to start watching it</td></tr>}
            </tbody>
          </table>
        </div>
        <Hint style={{ fontSize: "calc(12px * var(--fs))", marginTop: 10 }}>
          Prices are in each asset's own currency. Live prices: Yahoo Finance (stocks, ETFs, crypto) and Finnomena (Thai fund NAV).
        </Hint>
      </div>
    </section>
  );
}

/** One waiting price: saved on blur or Enter, empty clears it. */
function PriceField({ side, ticker, value, status, onSave }) {
  const shown = value ? String(value) : "";
  const [draft, setDraft] = useState(shown);
  const [failed, setFailed] = useState(false);
  useEffect(() => setDraft(shown), [shown]);
  const commit = async e => {
    const v = e.target.value;
    if (v === shown) return;
    if (v !== "" && !(+v > 0)) { setDraft(shown); return; }
    try { await onSave(v); setFailed(false); } catch { setFailed(true); }
  };
  const label = failed ? "not saved" : !status ? "" : status.hit ? (side === "buy" ? "at buy price" : "at sell price") : `${fmtPct(status.pct)} to go`;
  return (
    <span className={`pt-cell ${side}` + (status?.hit ? " hit" : "")}>
      <input type="number" min="0" step="any" inputMode="decimal" placeholder="–" aria-label={`${side === "buy" ? "Buy" : "Sell"} price for ${ticker}`}
        value={draft} onChange={e => setDraft(e.target.value)} onBlur={commit}
        onKeyDown={e => { if (e.key === "Enter") e.currentTarget.blur(); else if (e.key === "Escape") setDraft(shown); }} />
      {label && <span>{label}</span>}
    </span>
  );
}

function NoteField({ ticker, value, onSave }) {
  const [draft, setDraft] = useState(value);
  const [status, setStatus] = useState(null);
  useEffect(() => setDraft(value), [value]);
  const commit = async () => {
    if (draft === value) return;
    try { await onSave(ticker, draft); setStatus("Saved"); }
    catch { setStatus("Not saved"); }
    setTimeout(() => setStatus(null), 1400);
  };
  return (
    <div className="watch-note">
      <input type="text" className="note-input" placeholder="Add a note…" value={draft}
        onChange={e => setDraft(e.target.value)} onBlur={commit}
        onKeyDown={e => {
          if (e.key === "Enter") e.currentTarget.blur();
          else if (e.key === "Escape") { setDraft(value); setTimeout(() => e.target.blur()); }
        }} />
      {status && <span className={"watch-saved" + (status === "Saved" ? "" : " neg")}>{status}</span>}
    </div>
  );
}
