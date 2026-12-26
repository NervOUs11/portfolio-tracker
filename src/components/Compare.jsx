import { useEffect, useMemo, useState } from "react";
import * as api from "../lib/api.js";
import { fmtPct, loadPref, plClass, savePref } from "../lib/portfolio.js";
import { fcfYield, fmtBig, fmtPrice, fmtRatioX, fmtShare, majorCcy, peStats } from "../lib/insight.js";
import { yearly } from "../lib/dcf.js";
import { fairValues } from "../lib/valuationInputs.js";
import { watchRows } from "../lib/assets.js";
import { Icon, SectionHead } from "./common.jsx";
import TickerSearch from "./TickerSearch.jsx";

const MAX = 4;
const x1 = v => (v == null ? "–" : v.toFixed(1));
const signed = v => (v == null ? "–" : <span className={plClass(v)}>{fmtPct(v * 100)}</span>);

// [group, [[label, column → number, column → text (default: the number as a share), which end is better for the company]]]
const GROUPS = [
  ["Valuation", [
    ["Market cap", c => c.d.valuation.marketCap, (v, c) => fmtBig(v, majorCcy(c.ccy))],
    ["P/E", c => c.d.valuation.pe, x1],
    ["Forward P/E", c => c.d.valuation.forwardPe, x1],
    ["Median P/E, past years", c => peStats(c.d.peHistory)?.median, x1],
    ["EV/EBITDA", c => c.d.valuation.evEbitda, x1],
    ["FCF yield", c => fcfYield(c.d), fmtShare],
    ["Dividend yield", c => c.d.dividend.yield, fmtShare],
  ]],
  ["Fair value", [
    ["EPS and P/E", c => c.fair?.eps, (v, c) => <Fair v={v} c={c} />],
    ["Free cash flow and WACC", c => c.fair?.fcf, (v, c) => <Fair v={v} c={c} />],
  ]],
  ["Profitability", [
    ["Gross margin", c => c.d.margins.gross, fmtShare, "high"],
    ["Operating margin", c => c.d.margins.operating, fmtShare, "high"],
    ["Net margin", c => c.d.margins.net, fmtShare, "high"],
    ["ROE", c => c.d.margins.roe, fmtShare, "high"],
  ]],
  ["Growth", [
    ["Revenue, latest quarter", c => c.d.growth.revenue, signed, "high"],
    ["EPS, latest quarter", c => c.d.growth.eps, signed, "high"],
    ["Revenue a year, last years", c => yearly(c.d.annual, "revenue")?.rate, signed, "high"],
    ["Net income a year, last years", c => yearly(c.d.annual, "netIncome")?.rate, signed, "high"],
  ]],
  ["Financial health", [
    ["Debt / equity", c => c.d.health.debtToEquity, fmtRatioX, "low"],
    ["Current ratio", c => c.d.health.currentRatio, fmtRatioX],
  ]],
  ["Fund", [
    ["Expense ratio", c => c.d.fund?.expenseRatio, fmtShare, "low"],
    ["Return a year, 3 years", c => c.d.fund?.return3y, fmtShare],
    ["Return a year, 5 years", c => c.d.fund?.return5y, fmtShare],
  ]],
];

/** A fair value, and how far it is from the price now. */
const Fair = ({ v, c }) => <>{fmtPrice(v, c.ccy)}{c.price > 0 && <small className="muted">{fmtPct((v / c.price - 1) * 100)} vs. price</small>}</>;

/** The open stock (`d`, first column) beside up to three others, which are remembered. */
export default function Compare({ d, quote, holdings, refreshKey, onOpen }) {
  const [saved, setSaved] = useState(() => { const l = loadPref("compareWith", []); return Array.isArray(l) ? l.filter(s => typeof s === "string") : []; });
  const others = useMemo(() => saved.filter(s => s !== d.symbol).slice(0, MAX - 1), [saved, d.symbol]);
  const save = list => { savePref("compareWith", list); setSaved(list); };
  const [query, setQuery] = useState("");
  const [loaded, setLoaded] = useState({}); // symbol → { data } or { error }
  const [quotes, setQuotes] = useState({});
  const [watch, setWatch] = useState([]);
  useEffect(() => { api.loadWatchlist().then(l => setWatch(Array.isArray(l) ? l : [])); }, []);

  const key = others.join(" ");
  useEffect(() => {
    const ctrl = new AbortController();
    others.filter(s => !loaded[s]?.data).forEach(s => {
      setLoaded(l => ({ ...l, [s]: undefined }));
      api.fetchInsight(s, { signal: ctrl.signal }).then(data => ({ data }), e => ({ error: e.message }))
        .then(result => { if (!ctrl.signal.aborted) setLoaded(l => ({ ...l, [s]: result })); });
    });
    return () => ctrl.abort();
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    let cancelled = false;
    api.fetchQuotes(others).then(({ quotes: q }) => { if (!cancelled) setQuotes(q); });
    return () => { cancelled = true; };
  }, [key, refreshKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const add = s => {
    const t = s.trim().toUpperCase();
    setQuery("");
    if (t && t !== d.symbol && !others.includes(t) && others.length < MAX - 1) save([...others, t]);
  };
  const cols = useMemo(() => [d.symbol, ...others].map((symbol, i) => {
    const data = i ? loaded[symbol]?.data : d, q = i ? quotes[symbol] : quote;
    return { symbol, d: data, error: loaded[symbol]?.error, quote: q, price: q?.price ?? null, ccy: data?.currency || q?.currency, fair: data && fairValues(data) };
  }), [d, quote, others, loaded, quotes]);
  const ready = cols.filter(c => c.d);
  const suggestions = watchRows(holdings, watch).filter(r => (r.type === "stock" || r.type === "etf") && !cols.some(c => c.symbol === r.symbol)).map(r => r.symbol);

  /** The best value of a row; null when it says nothing (one figure, or all the same). */
  const best = (get, end) => {
    const values = ready.map(get).filter(v => v != null);
    if (!end || values.length < 2 || new Set(values).size < 2) return null;
    return end === "high" ? Math.max(...values) : Math.min(...values);
  };
  const groups = GROUPS.map(([name, rows]) => [name, rows.filter(([, get]) => ready.some(c => get(c) != null))]).filter(([, rows]) => rows.length);

  return (
    <section>
      <SectionHead title="Side by side" sub={`up to ${MAX}`} infoTitle="Side by side · เทียบหุ้น" info={<>
        <p>คอลัมน์แรกคือหุ้นที่เลือกใน sidebar ตัวอื่นที่เพิ่มไว้จะอยู่ต่อเมื่อเปลี่ยนหุ้น</p>
        <p>ช่องที่มีพื้นสีคือค่าที่ดีที่สุดในแถว ใช้เฉพาะผลประกอบการและหนี้ ส่วน P/E และ yield ไม่ได้ชี้ เพราะสูงหรือต่ำไม่ได้แปลว่าดีหรือแย่ในตัวเอง</p>
        <p><b>FCF yield</b> กระแสเงินสดอิสระปีบัญชีล่าสุด ÷ market cap · <b>Fair value</b> มาจากหน้า Valuation ก่อนหัก Margin of safety และใช้ค่าที่คุณกรอกไว้ของแต่ละหุ้น</p>
        <p>ควรเทียบหุ้นในธุรกิจใกล้เคียงกัน margin และหนี้ของคนละอุตสาหกรรมต่างกันตามธรรมชาติ</p>
      </>} />
      <div className="panel">
        {others.length < MAX - 1 && <div className="cmp-add">
          <form className="watch-add" onSubmit={e => { e.preventDefault(); add(query); }}>
            <TickerSearch value={query} type="listed" onChange={setQuery} onPick={add} placeholder="Add a stock or ETF" />
            <button type="submit" className="btn-primary" disabled={!query.trim()}>Add</button>
          </form>
          {suggestions.length > 0 && <div className="cmp-picks">{suggestions.slice(0, 8).map(s => <button key={s} type="button" className="btn-secondary" aria-label={`Add ${s}`} onClick={() => add(s)}>+ {s}</button>)}</div>}
        </div>}
        <div className="table-wrap">
          <table className="year-table in-fin cmp" style={{ "--cols": cols.length }}>
            <thead><tr><th className="left" aria-label="Figure" />{cols.map((c, i) => (
              <th key={c.symbol} scope="col">
                <div className="cmp-head">
                  <button type="button" className="ticker-link" title={`Open ${c.symbol}`} onClick={() => onOpen(c.symbol)}>{c.symbol}</button>
                  {i > 0 && <button type="button" className="cmp-x" aria-label={`Remove ${c.symbol}`} title="Remove" onClick={() => save(others.filter(s => s !== c.symbol))}><Icon.close /></button>}
                </div>
                <span className="cmp-name">{c.d ? c.d.name : c.error ? "Couldn't load" : "Loading…"}</span>
                <b>{fmtPrice(c.price, c.ccy)}</b>
                <small className={plClass(c.quote?.changePercent)}>{fmtPct(c.quote?.changePercent ?? null)} today</small>
              </th>
            ))}</tr></thead>
            {groups.map(([name, rows]) => (
              <tbody key={name}>
                <tr className="cmp-group"><th scope="rowgroup" className="left" colSpan={cols.length + 1}><span>{name}</span></th></tr>
                {rows.map(([label, get, text, end]) => {
                  const top = best(get, end);
                  return (
                    <tr key={label}>
                      <th scope="row" className="left">{label}</th>
                      {cols.map(c => { const v = c.d ? get(c) : null; return <td key={c.symbol}>{v == null ? "–" : <span className={top != null && v === top ? "cmp-best" : undefined}>{text(v, c)}</span>}</td>; })}
                    </tr>
                  );
                })}
              </tbody>
            ))}
          </table>
        </div>
        {!others.length && <p className="val-note">เพิ่มหุ้นอย่างน้อย 1 ตัวเพื่อเริ่มเทียบ</p>}
      </div>
    </section>
  );
}
