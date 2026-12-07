import { useEffect, useMemo, useState } from "react";
import { fmtMoney, fmtSigned, fmtPct, fmtSh, plClass, totalPaid, parseTags } from "../lib/portfolio.js";
import { quoteSymbol, txSymbol, txCcy, assetLabel } from "../lib/assets.js";
import { isRatioSplit, fmtRatio } from "../lib/splits.js";
import * as api from "../lib/api.js";
import { Drawer, showTip, hideTip } from "./common.jsx";
import { AssetBadge } from "../pages/ActivityPage.jsx";

const W = 520, H = 220, PAD = { l: 8, r: 8, t: 12, b: 22 };
const DAY = 86400000;
const iso = d => d.toISOString().slice(0, 10);
const MARK = { Buy: "#30D158", Sell: "#FF453A", Split: "#BF5AF2" };

/**
 * Slide-over with everything about one ticker: live price, position, realized P/L, a price chart
 * with every buy / sell / split marked on it, the trades, and its note and tags.
 * Works for a ticker that isn't held (watchlist): position figures are then hidden.
 */
export default function TickerDrawer({ ticker, type, onClose, txs, holdings, realized, notes, tags, base }) {
  const symbol = quoteSymbol(ticker, type);
  const money = v => fmtMoney(v, base);
  const mine = useMemo(() => txs.filter(t => txSymbol(t) === symbol), [txs, symbol]);
  const pos = holdings.find(p => p.symbol === symbol);
  const real = realized.bySymbol[symbol];

  const [quote, setQuote] = useState(null);
  const [hist, setHist] = useState({ status: "loading" });
  useEffect(() => {
    let cancelled = false;
    api.fetchQuotes([symbol]).then(({ quotes }) => { if (!cancelled) setQuote(quotes[symbol] || null); });
    // History from a little before the first trade, and at least the last year
    const first = mine.length ? mine[0].date.getTime() - 21 * DAY : Infinity;
    const from = iso(new Date(Math.min(first, Date.now() - 366 * DAY)));
    api.fetchHistory(symbol, from)
      .then(h => { if (!cancelled) setHist({ status: "ok", series: h.series || [], currency: h.currency }); })
      .catch(() => { if (!cancelled) setHist({ status: "error" }); });
    return () => { cancelled = true; };
  }, [symbol]); // eslint-disable-line react-hooks/exhaustive-deps

  const qCcy = (quote?.currency || hist.currency) === "THB" ? "THB" : "USD";
  const qMoney = v => fmtMoney(v, qCcy);
  const [range, setRange] = useState("all");
  const unreal = pos?.hasCur ? pos.curValue - pos.cost : null;
  const tagList = parseTags(tags[ticker]);

  return (
    <Drawer title={ticker} onClose={onClose} className="drawer-wide">
      <div className="td-top">
        <AssetBadge type={type} />
        {pos ? <span className="watch-tag held">Held</span> : <span className="watch-tag">Not held</span>}
        <span className="td-price">{quote?.price != null ? qMoney(quote.price) : "–"}</span>
        <span className={"td-chg " + plClass(quote?.changePercent)}>{fmtPct(quote?.changePercent ?? null)} today</span>
      </div>

      <PriceChart hist={hist} trades={mine} range={range} qMoney={qMoney} />
      <div className="chart-range seg-sm td-range" role="tablist" aria-label="Chart range">
        {[["3m", "3M"], ["1y", "1Y"], ["all", mine.length ? "Since first trade" : "All"]].map(([k, l]) => (
          <button key={k} type="button" role="tab" aria-selected={range === k}
            className={"cr-btn" + (range === k ? " active" : "")} onClick={() => setRange(k)}>{l}</button>
        ))}
      </div>

      {(pos || real) && (
        <div className="td-stats">
          {pos && <>
            <Stat label="Units" value={fmtSh(pos.shares)} />
            <Stat label="Avg cost / unit" value={money(pos.shares ? pos.cost / pos.shares : null)} />
            <Stat label="Invested" value={money(pos.cost)} />
            <Stat label="Current value" value={pos.hasCur ? money(pos.curValue) : "–"} />
            <Stat label="Unrealized P/L" value={unreal == null ? "–" : fmtSigned(unreal, base)} cls={plClass(unreal)}
              sub={unreal != null && pos.cost ? fmtPct(unreal / pos.cost * 100) : null} />
          </>}
          {real != null && Math.abs(real) > 0.005 &&
            <Stat label="Realized P/L" value={fmtSigned(real, base)} cls={plClass(real)} />}
        </div>
      )}

      {(notes[ticker] || tagList.length > 0) && (
        <div className="td-block">
          <h4>Note & tags</h4>
          {notes[ticker] && <p className="td-note">{notes[ticker]}</p>}
          {tagList.length > 0 && <div className="td-tags">{tagList.map(t => <span key={t} className="tag-chip"><span className="tag-text">{t}</span></span>)}</div>}
        </div>
      )}

      <div className="td-block">
        <h4>Trades <span className="muted">· {mine.length}</span></h4>
        {mine.length ? (
          <table className="td-trades">
            <tbody>
              {mine.slice().reverse().map(t => (
                <tr key={t.id}>
                  <td className="left"><span className="td-dot" style={{ background: MARK[t.action] || MARK.Buy }} />{iso(t.date)}</td>
                  <td className="left">{t.action}</td>
                  {isRatioSplit(t)
                    ? <td colSpan={3} className="muted">{fmtRatio(t)} split</td>
                    : <>
                      <td>{fmtSh(t.shares)}</td>
                      <td className="muted">@ {t.price != null ? fmtMoney(t.price, txCcy(t)) : "–"}</td>
                      <td>{fmtMoney(totalPaid(t), txCcy(t))}</td>
                    </>}
                </tr>
              ))}
            </tbody>
          </table>
        ) : <div className="ir-muted">No trades for this {assetLabel(type).toLowerCase()} in this portfolio.</div>}
      </div>
    </Drawer>
  );
}

const Stat = ({ label, value, cls = "", sub }) => (
  <div className="td-stat"><span>{label}</span><b className={cls}>{value}</b>{sub && <em className={cls}>{sub}</em>}</div>
);

function PriceChart({ hist, trades, range, qMoney }) {
  const geo = useMemo(() => {
    if (hist.status !== "ok" || hist.series.length < 2) return null;
    let pts = hist.series;
    if (range !== "all") {
      const from = iso(new Date(Date.now() - (range === "3m" ? 92 : 366) * DAY));
      pts = pts.filter(p => p.date >= from);
    } else if (trades.length) {
      const from = iso(new Date(trades[0].date.getTime() - 21 * DAY));
      pts = pts.filter(p => p.date >= from);
    }
    if (pts.length < 2) return null;
    const closes = pts.map(p => p.close);
    let lo = Math.min(...closes), hi = Math.max(...closes);
    const pad = (hi - lo) * 0.08 || hi * 0.05 || 1;
    lo -= pad; hi += pad;
    const X = i => PAD.l + (W - PAD.l - PAD.r) * i / (pts.length - 1);
    const Y = v => PAD.t + (H - PAD.t - PAD.b) * (1 - (v - lo) / (hi - lo));
    const line = pts.map((p, i) => X(i).toFixed(1) + "," + Y(p.close).toFixed(1)).join(" ");
    const area = `${X(0)},${H - PAD.b} ${line} ${X(pts.length - 1)},${H - PAD.b}`;
    // Markers sit on the (split-adjusted) price line at the first session on/after the trade date
    const idxOf = d => { const k = iso(d); const i = pts.findIndex(p => p.date >= k); return i; };
    const marks = trades.map(t => ({ t, i: idxOf(t.date) })).filter(m => m.i >= 0 && pts[m.i].date <= iso(new Date(m.t.date.getTime() + 7 * DAY)))
      .map(m => ({ ...m, x: X(m.i), y: Y(pts[m.i].close) }));
    const up = closes[closes.length - 1] >= closes[0];
    const labels = [0, Math.floor((pts.length - 1) / 2), pts.length - 1].map(i => ({ x: X(i), d: pts[i].date, i }));
    return { pts, line, area, marks, up, labels, X, Y, chg: closes[closes.length - 1] / closes[0] - 1 };
  }, [hist, trades, range]);
  const [hover, setHover] = useState(null);

  if (hist.status === "loading") return <div className="td-chart td-empty"><span className="spinner" /></div>;
  if (!geo) return <div className="td-chart td-empty">No price history available</div>;
  const color = geo.up ? "#30D158" : "#FF453A";
  const onMove = e => {
    const r = e.currentTarget.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width * W;
    const i = Math.max(0, Math.min(geo.pts.length - 1, Math.round((x - PAD.l) / (W - PAD.l - PAD.r) * (geo.pts.length - 1))));
    setHover(i);
    const p = geo.pts[i];
    const here = geo.marks.filter(m => m.i === i).map(m => m.t.action === "Split"
      ? `<span style="color:${MARK.Split}">●</span> Split ${fmtRatio(m.t)}`
      : `<span style="color:${MARK[m.t.action]}">●</span> ${m.t.action} ${fmtSh(m.t.shares)} @ ${m.t.price != null ? fmtMoney(m.t.price, txCcy(m.t)) : "–"}`);
    showTip(e, `<b>${p.date}</b><br>Close: <b>${qMoney(p.close)}</b>${here.length ? "<br>" + here.join("<br>") : ""}`);
  };
  return (
    <div className="td-chart">
      <div className="td-chart-chg">
        <span className={geo.up ? "pos" : "neg"}>{fmtPct(geo.chg * 100)}</span>
        <span className="muted"> over this range · prices split-adjusted</span>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} className="chart-svg" onMouseMove={onMove} onMouseLeave={() => { setHover(null); hideTip(); }}>
        <defs>
          <linearGradient id="tdGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={color} stopOpacity=".25" />
            <stop offset="100%" stopColor={color} stopOpacity="0" />
          </linearGradient>
        </defs>
        <polygon points={geo.area} fill="url(#tdGrad)" />
        <polyline points={geo.line} fill="none" stroke={color} strokeWidth="1.8" strokeLinejoin="round" />
        {geo.labels.map((l, k) => (
          <text key={k} x={l.x} y={H - 6} className="axis-text" textAnchor={k === 0 ? "start" : k === 2 ? "end" : "middle"}>{l.d}</text>
        ))}
        {hover != null && <line x1={geo.X(hover)} x2={geo.X(hover)} y1={PAD.t} y2={H - PAD.b} stroke="rgba(235,235,245,.3)" />}
        {geo.marks.map((m, k) => (
          <circle key={k} cx={m.x} cy={m.y} r={m.t.action === "Split" ? 3.5 : 4.5} fill={MARK[m.t.action] || MARK.Buy}
            stroke="#1C1C1E" strokeWidth="1.8" />
        ))}
      </svg>
      <div className="td-legend">
        <span><i style={{ background: MARK.Buy }} />Buy</span>
        <span><i style={{ background: MARK.Sell }} />Sell</span>
        <span><i style={{ background: MARK.Split }} />Split</span>
      </div>
    </div>
  );
}
