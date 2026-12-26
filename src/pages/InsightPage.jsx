import { useEffect, useMemo, useRef, useState } from "react";
import { animate, stagger } from "animejs";
import * as api from "../lib/api.js";
import { fmtPct, plClass, CHART_COLORS as C, loadPref, savePref } from "../lib/portfolio.js";
import { fmtBig, fmtPrice, fmtRatioX, fmtShare, growthOf, highlights, majorCcy, axisSteps, fcfYield, marginRows, peStats, viewOf, INSIGHT_VIEWS } from "../lib/insight.js";
import { useChartStyle } from "../lib/chartStyle.js";
import { useAnime, fadeUp } from "../hooks/anime.js";
import { Icon, SectionHead, showTip, hideTip } from "../components/common.jsx";
import { BarShape } from "../components/SeriesShape.jsx";
import Compare from "../components/Compare.jsx";
import LineChart from "../components/LineChart.jsx";
import Valuation from "../components/Valuation.jsx";
import StockChart from "../components/StockChart.jsx";
import TickerSearch from "../components/TickerSearch.jsx";
import { AssetBadge } from "./ActivityPage.jsx";

const YEARS = 5;
const RANGES = [["1d", "1D"], ["5d", "5D"], ["1m", "1M"], ["3m", "3M"], ["6m", "6M"], ["ytd", "YTD"], ["1y", "1Y"], ["all", YEARS + "Y"]];
const EXAMPLES = ["AAPL", "NVDA", "PTT.BK", "VOO"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const monthYear = d => `${MONTHS[+d.slice(5, 7) - 1]} ${d.slice(0, 4)}`;
const fullDate = d => (d ? `${+d.slice(8, 10)} ${monthYear(d)}` : "–");
const num = (v, digits = 2) => (v == null ? "–" : v.toFixed(digits));

/**
 * Insight mode: what Yahoo has on one stock or ETF, from any market it covers, spread over the pages of INSIGHT_VIEWS; the
 * last one works out what a company is worth. Money is in the stock's own currency, and nothing here comes from the portfolios.
 */
export default function InsightPage({ view: chosen, symbol, onSymbol, onLoaded, holdings, refreshKey }) {
  const [query, setQuery] = useState("");
  const [retry, setRetry] = useState(0);
  const [info, setInfo] = useState({ status: "loading" });
  const [quote, setQuote] = useState(null);
  const [hist, setHist] = useState({ status: "loading" });

  useEffect(() => {
    if (!symbol) return;
    const ctrl = new AbortController();
    setInfo({ status: "loading" });
    api.fetchInsight(symbol, { signal: ctrl.signal })
      .then(data => { if (!ctrl.signal.aborted) { setInfo({ status: "ok", data }); onLoaded(symbol, !!data.fund); } })
      .catch(e => { if (!ctrl.signal.aborted) setInfo({ status: "error", error: e.message }); });
    return () => ctrl.abort();
  }, [symbol, retry]);

  useEffect(() => {
    if (!symbol) return;
    let cancelled = false;
    setHist({ status: "loading" });
    const d = new Date();
    d.setUTCFullYear(d.getUTCFullYear() - YEARS);
    const from = d.toISOString().slice(0, 10);
    // `raw`: the prices actually traded at, so the chart agrees with the 52-week figures
    api.fetchHistory(symbol, from)
      .then(h => { if (!cancelled) setHist({ status: "ok", series: h.series.filter(p => p.date >= from).map(p => ({ date: p.date, close: p.raw ?? p.close })) }); })
      .catch(() => { if (!cancelled) setHist({ status: "error" }); });
    return () => { cancelled = true; };
  }, [symbol, retry]);

  // Ask Yahoo again instead of using the saved answers; what is on screen stays until the new figures arrive
  const [updating, setUpdating] = useState(false);
  const update = async () => {
    setUpdating(true);
    try {
      const data = await api.fetchInsight(symbol, { fresh: true });
      setInfo(cur => (cur.data?.symbol === data.symbol ? { status: "ok", data } : cur));
    } catch { /* keep the figures on screen, with their time */ }
    setUpdating(false);
  };

  useEffect(() => { setQuote(null); }, [symbol]);
  useEffect(() => {
    if (!symbol) return;
    let cancelled = false;
    api.fetchQuotes([symbol]).then(({ quotes }) => { if (!cancelled && quotes[symbol]) setQuote(quotes[symbol]); });
    return () => { cancelled = true; };
  }, [symbol, retry, refreshKey]);

  const open = s => { const t = s.trim().toUpperCase(); if (t) { onSymbol(t); setQuery(""); } };
  const d = info.data, view = d ? viewOf(chosen, !!d.fund) : chosen;

  return (
    <>
      <header className="page-head">
        <div>
          <div className="page-kicker">Stocks & ETFs · data from Yahoo Finance</div>
          <h1>{INSIGHT_VIEWS.find(([id]) => id === view)[1]}</h1>
        </div>
        <form className="watch-add in-search" onSubmit={e => { e.preventDefault(); open(query); }}>
          <TickerSearch value={query} type="listed" onChange={setQuery} onPick={open} placeholder="Search a stock or ETF" />
          <button type="submit" className="btn-primary" disabled={!query.trim()}>Open</button>
        </form>
      </header>

      {!symbol && (
        <div className="panel goal-empty in-first">
          <div className="goal-empty-title">Pick a stock to look into</div>
          <p>ค้นหาหุ้นหรือ ETF ด้านบน หรือเลือกจากรายการด้านซ้าย หุ้นไทยใส่ .BK ต่อท้าย เช่น PTT.BK</p>
          <div className="in-examples">{EXAMPLES.map(s => <button key={s} type="button" className="btn-secondary" onClick={() => open(s)}>{s}</button>)}</div>
        </div>
      )}
      {symbol && info.status === "loading" && <div className="empty"><span className="spinner" /> Loading {symbol}…</div>}
      {symbol && info.status === "error" && (
        <div className="panel goal-empty in-first" role="alert">
          <div className="goal-empty-title">Couldn't load {symbol}</div>
          <p>{info.error}</p>
          <button type="button" className="btn-primary" onClick={() => setRetry(n => n + 1)}>Try again</button>
        </div>
      )}
      {symbol && d && d.symbol === symbol && view === "valuation" && <Valuation key={symbol} d={d} quote={quote} />}
      {symbol && d && d.symbol === symbol && view === "compare" && <Compare key={symbol} d={d} quote={quote} holdings={holdings} refreshKey={refreshKey} onOpen={s => onSymbol(s, "insight")} />}
      {symbol && d && d.symbol === symbol && PAGES[view] && (
        <Page key={symbol + view} view={view} d={d} quote={quote} hist={hist} onSymbol={open}
          refreshKey={refreshKey} onUpdate={update} updating={updating} />
      )}
    </>
  );
}

/** One page: the name and price, then what belongs to `view`. */
function Page({ view, d, onUpdate, updating, ...props }) {
  const ref = useRef(null);
  useAnime(ref, () => { animate(":scope > section, :scope > .grid-2 > section", fadeUp({ delay: stagger(60) })); }, []);
  const ccy = d.currency || props.quote?.currency || "USD", price = props.quote?.price ?? null, Body = PAGES[view];
  const { profile, fund } = d;
  return (
    <div ref={ref}>
      <section className={"panel hero-panel" + (view === "insight" ? "" : " in-slim")}>
        <div className="in-top">
          <div className="in-name">
            <h2>{d.name}</h2>
            <div className="in-meta">
              <b>{d.symbol}</b><AssetBadge type={fund ? "etf" : "stock"} />
              <span>{[d.exchange, profile.sector, profile.industry, fund?.category].filter(Boolean).join(" · ")}</span>
            </div>
          </div>
          <div className="in-price">
            <b>{fmtPrice(price, ccy)}</b>
            <span className={plClass(props.quote?.changePercent)}>{fmtPct(props.quote?.changePercent ?? null)} today</span>
          </div>
        </div>
        {view === "insight" && <PriceChart d={d} ccy={ccy} onUpdate={onUpdate} updating={updating} {...props} />}
        {d.etfReceipt && <div className="in-partial">นี่คือ DR ที่อ้างอิง ETF ข้อมูลงบที่ Yahoo มีเป็นของบริษัทผู้ออก DR ไม่ใช่ของ ETF จึงแสดงเฉพาะข้อมูลราคา</div>}
        {d.partial && (
          <div className="in-partial">Yahoo didn't answer every request, so some figures are missing. <button type="button" className="link-btn" onClick={onUpdate} disabled={updating}>Try again</button></div>
        )}
      </section>
      <Body d={d} ccy={ccy} price={price} onSymbol={props.onSymbol} />
    </div>
  );
}

function PriceChart({ d, ccy, hist, refreshKey, onUpdate, updating }) {
  const [range, setRangeState] = useState(() => { const r = loadPref("insightRange", "1y"); return RANGES.some(([k]) => k === r) ? r : "1y"; });
  const setRange = r => { setRangeState(r); savePref("insightRange", r); };
  return <>
    <StockChart symbol={d.symbol} range={range} hist={hist} refreshKey={refreshKey} money={x => fmtPrice(x, ccy)} />
    <div className="in-under"><div className="chart-range seg-sm" role="group" aria-label="Chart range">
      {RANGES.map(([k, l]) => (
        <button key={k} type="button" aria-pressed={range === k} className={"cr-btn" + (range === k ? " active" : "")} onClick={() => setRange(k)}>{l}</button>
      ))}
    </div>
      <div className="fx-rate">
        <span className="fx-at">Company data from {new Date(d.fetchedAt).toLocaleString([], { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</span>
        <button type="button" className={"fx-refresh" + (updating ? " spinning" : "")} onClick={onUpdate} disabled={updating}
          aria-label="Fetch the latest company data" title="Fetch the latest company data"><Icon.refresh /></button>
      </div>
    </div>
  </>;
}

const Nothing = ({ children }) => <section className="panel ir-muted">{children}</section>;

function Overview({ d, price }) {
  const lines = useMemo(() => highlights(d, price), [d, price]), { profile } = d;
  return <>
    {lines.length > 0 && (
      <section>
        <SectionHead title="At a glance" infoTitle="At a glance · สรุปสั้น ๆ" info={<>
          <p>สรุปจากตัวเลขของ Yahoo โดยอัตโนมัติ <b>ไม่ใช่คำแนะนำให้ซื้อหรือขาย</b></p>
          <p>▲ ▼ ใช้กับ<b>ผลประกอบการ</b>ของบริษัทเท่านั้น เรื่องราคาและ P/E ใช้ • เพราะสูงหรือต่ำไม่ได้แปลว่าดีหรือแย่ในตัวเอง</p>
        </>} />
        <ul className="panel in-lines">
          {lines.map(l => <li key={l.id}><i className={l.tone === "good" ? "pos" : l.tone === "bad" ? "neg" : "muted"} aria-hidden="true">{l.tone === "good" ? "▲" : l.tone === "bad" ? "▼" : "•"}</i>{l.text}</li>)}
        </ul>
      </section>
    )}
    {(profile.summary || profile.website) && <About profile={profile} />}
  </>;
}

function KeyFigures({ d, ccy }) {
  const { valuation: v, margins: m, growth: g, health: h, dividend: div, trading: t, fund } = d;
  const big = majorCcy(ccy), fin = d.financialCurrency || big;
  return <>
    <section>
      <SectionHead title="Ratios and price" infoTitle="Key figures · ตัวเลขสำคัญ" info={<>
        <p><b>P/E</b> ราคาเป็นกี่เท่าของกำไรต่อหุ้น 12 เดือนล่าสุด · <b>Forward P/E</b> ใช้กำไรที่นักวิเคราะห์คาด · <b>PEG</b> P/E เทียบกับอัตราโตของกำไร</p>
        <p><b>P/B</b> ราคาเทียบมูลค่าทางบัญชี · <b>P/S</b> เทียบยอดขาย · <b>EV/EBITDA</b> มูลค่ากิจการรวมหนี้ เทียบกำไรก่อนดอกเบี้ย ภาษี และค่าเสื่อม</p>
          <p><b>FCF yield</b> กระแสเงินสดอิสระปีบัญชีล่าสุด ÷ market cap เช่น 3% คือบริษัทเหลือเงินสดปีละ 3 จากราคา 100 เทียบกับดอกเบี้ยพันธบัตรได้ แต่ปีที่ลงทุนหนักจะต่ำกว่าปกติ และใช้กับธนาคารไม่ได้</p>
        <p><b>ROE</b> กำไรต่อเงินของผู้ถือหุ้น · <b>Debt / equity</b> หนี้เทียบส่วนของผู้ถือหุ้น · <b>Current ratio</b> สินทรัพย์หมุนเวียนเทียบหนี้ระยะสั้น · <b>Beta</b> แกว่งมากกว่าตลาด (เกิน 1) หรือน้อยกว่า</p>
        <p><b>Revenue / EPS growth</b> ไตรมาสล่าสุดเทียบไตรมาสเดียวกันของปีก่อน · <b>Debt</b> อาจรวมหนี้สัญญาเช่า จึงสูงกว่าในหน้า Financials ได้</p>
        <p>“–” คือ Yahoo ไม่มีข้อมูล หรืองบอยู่คนละสกุลเงินกับราคาจนอัตราส่วนเทียบกันไม่ได้</p>
      </>} />
      <div className="in-figs">
        {fund ? (
          <Figures title="Fund" rows={[["Net assets", fmtBig(fund.assets, big)], ["Expense ratio", fmtShare(fund.expenseRatio)], ["Family", fund.family || "–"],
            ["Return / year, 3Y", fmtShare(fund.return3y)], ["Return / year, 5Y", fmtShare(fund.return5y)], ["P/E of holdings", num(v.pe)]]} />
        ) : !d.etfReceipt && <>
          <Figures title="Valuation" rows={[["Market cap", fmtBig(v.marketCap, big)], ["P/E", num(v.pe)], ["Forward P/E", num(v.forwardPe)], ["PEG", num(v.peg)],
            ["P/B", num(v.pb)], ["P/S", num(v.ps)], ["EV/EBITDA", num(v.evEbitda)], ["FCF yield", fmtShare(fcfYield(d))]]} />
          <Figures title="Profitability" rows={[["Gross margin", fmtShare(m.gross)], ["Operating margin", fmtShare(m.operating)], ["Net margin", fmtShare(m.net)],
            ["ROE", fmtShare(m.roe)], ["ROA", fmtShare(m.roa)], ["Revenue growth", signedShare(g.revenue)], ["EPS growth", signedShare(g.eps)]]} />
          <Figures title="Financial health" rows={[["Cash", fmtBig(h.cash, fin)], ["Debt", fmtBig(h.debt, fin)], ["Debt / equity", fmtRatioX(h.debtToEquity)],
            ["Current ratio", fmtRatioX(h.currentRatio)], ["Free cash flow, last FY", fmtBig(h.freeCashflow, fin)]]} />
        </>}
        <Figures title="Price & dividend" rows={[["52-week low", fmtPrice(t.low52, ccy)], ["52-week high", fmtPrice(t.high52, ccy)], ["200-day average", fmtPrice(t.ma200, ccy)],
          ["Beta", num(t.beta)], ["Dividend yield", fmtShare(div.yield)], ...(fund ? [] : [["Payout ratio", fmtShare(div.payout)]]), ["Ex-dividend date", fullDate(div.exDate)]]} />
      </div>
    </section>
    {!fund && peStats(d.peHistory) && <PastPe history={d.peHistory} now={v.pe} />}
  </>;
}

const PE_SERIES = [{ id: "pe", name: "P/E", color: C.v }];
/** P/E at the end of past years and quarters, and now, against their middle value. */
function PastPe({ history, now }) {
  const s = peStats(history), pos = now > 0 ? (now / s.median - 1) * 100 : null;
  const points = useMemo(() => {
    const out = history.map(p => ({ label: monthYear(p.date), x: Date.parse(p.date), values: { pe: p.pe } }));
    return now > 0 ? [...out, { label: "Now", x: Date.now(), values: { pe: now } }] : out;
  }, [history, now]);
  return (
    <section>
      <SectionHead title="P/E over time" sub={`since ${s.since}`} infoTitle="P/E over time · P/E ย้อนหลัง" info={<>
        <p>P/E ณ สิ้นปีบัญชีและสิ้นไตรมาสล่าสุดเท่าที่ Yahoo มี (ราว 3–4 ปี) เส้นประคือค่ากลาง (median) ของจุดในอดีต ไม่รวมตอนนี้</p>
        <p>จุดในช่วงปีล่าสุดมีถี่กว่า ค่ากลางจึงเอนไปทางช่วงหลัง และช่วงที่ขาดทุนไม่มี P/E</p>
        <p>P/E สูงกว่าอดีตอาจแปลว่าหุ้นแพงขึ้น หรือตลาดคาดว่ากำไรจะโตเร็วกว่าเดิม ถ้ากำไรลดลงชั่วคราว P/E ก็สูงขึ้นได้เช่นกัน</p>
      </>} />
      <div className="panel">
        <dl className="pe-stats">
          {[["Now", now > 0 ? now : null], ["Median", s.median], ["Lowest", s.low], ["Highest", s.high]].map(([l, x]) => <div key={l}><dt>{l}</dt><dd>{x == null ? "–" : x.toFixed(1)}</dd></div>)}
        </dl>
        <LineChart points={points} series={PE_SERIES} mark={s.median} fmt={x => +x.toFixed(1) + ""} label={`P/E since ${s.since}: median ${s.median.toFixed(1)}, lowest ${s.low.toFixed(1)}, highest ${s.high.toFixed(1)}`} />
        <div className="sc-key"><i />Median {s.median.toFixed(1)}</div>
        {pos != null && <p className="val-note">{Math.abs(pos) < 5 ? "P/E ตอนนี้ใกล้เคียงกับค่ากลางในอดีต" : `P/E ตอนนี้${pos > 0 ? "สูง" : "ต่ำ"}กว่าค่ากลางในอดีต ${Math.abs(pos).toFixed(0)}%`}</p>}
      </div>
    </section>
  );
}

const Statements = ({ d, ccy }) => (d.annual.length || d.quarterly.length
  ? <Financials annual={d.annual} quarterly={d.quarterly} ccy={d.financialCurrency || majorCcy(ccy)} />
  : <Nothing>Yahoo has no financial statements for {d.symbol}.</Nothing>);

function AnalystsAndEarnings({ d, ccy, price }) {
  const reported = d.earnings.history.length > 0 || d.earnings.nextDate;
  if (!d.analysts && !reported) return <Nothing>Yahoo has no analyst targets or earnings dates for {d.symbol}.</Nothing>;
  return (
    <div className="grid-2">
      {d.analysts && <Analysts a={d.analysts} price={price} ccy={ccy} />}
      {reported && <Earnings e={d.earnings} />}
    </div>
  );
}

function FundHoldings({ d: { fund, symbol }, onSymbol }) {
  if (!fund.holdings.length && !fund.sectors.length) return <Nothing>Yahoo has no holdings for {symbol}.</Nothing>;
  return (
    <div className="grid-2">
      {fund.holdings.length > 0 && <Weights title="Top holdings" rows={fund.holdings} onSymbol={onSymbol} />}
      {fund.sectors.length > 0 && <Weights title="Sectors" rows={fund.sectors} />}
    </div>
  );
}

const News = ({ d }) => (
  <section>
    <div className="panel">
      {d.news.length ? (
        <ul className="in-news">
          {d.news.map(n => (
            <li key={n.link}>
              <a href={n.link} target="_blank" rel="noopener noreferrer">{n.title}</a>
              <span>{[n.publisher, n.at && new Date(n.at).toLocaleString([], { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })].filter(Boolean).join(" · ")}</span>
            </li>
          ))}
        </ul>
      ) : <div className="ir-muted">Yahoo has no recent news for {d.symbol}{d.symbol.endsWith(".BK") ? " (it rarely covers Thai stocks)" : ""}.</div>}
    </div>
  </section>
);

const PAGES = { insight: Overview, figures: KeyFigures, financials: Statements, analysts: AnalystsAndEarnings, holdings: FundHoldings, news: News };

const signedShare = n => (n == null ? "–" : <span className={plClass(n)}>{fmtPct(n * 100)}</span>);

const Figures = ({ title, rows }) => (
  <div className="card sim-card">
    <h3>{title}</h3>
    <dl>{rows.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
  </div>
);

// ---------- Financial statements ----------
const BARS = [["revenue", "Revenue", C.v], ["netIncome", "Net income", C.qqq], ["freeCashFlow", "Free cash flow", C.voo]];
const LINES = [["revenue", "Revenue"], ["grossProfit", "Gross profit"], ["operatingIncome", "Operating income"], ["netIncome", "Net income"],
  ["freeCashFlow", "Free cash flow"], ["debt", "Total debt"], ["equity", "Shareholders' equity"]];

function Financials({ annual, quarterly, ccy }) {
  const [want, setWant] = useState("annual");
  const view = want === "annual" ? (annual.length ? "annual" : "quarterly") : quarterly.length ? "quarterly" : "annual";
  const rows = view === "annual" ? annual : quarterly;
  const label = r => (view === "annual" ? "FY " + r.date.slice(0, 4) : monthYear(r.date));
  return <>
    <section>
      <SectionHead title="Statements" sub={"in " + ccy} infoTitle="Financials · งบการเงิน" info={<>
        <p><b>Revenue</b> รายได้ · <b>Net income</b> กำไรสุทธิ · <b>Free cash flow</b> เงินสดที่เหลือหลังลงทุนในกิจการ</p>
        <p>รายปีเป็นปีบัญชีของบริษัท ซึ่งอาจไม่จบเดือนธันวาคม ตัวเลข % ในตารางรายปีเทียบกับปีก่อนหน้า</p>
      </>}>
        <div className="chart-range seg-sm" role="group" aria-label="Period">
          {[["annual", "Annual", annual], ["quarterly", "Quarterly", quarterly]].map(([k, l, list]) => (
            <button key={k} type="button" disabled={!list.length} aria-pressed={view === k} className={"cr-btn" + (view === k ? " active" : "")} onClick={() => setWant(k)}>{l}</button>
          ))}
        </div>
      </SectionHead>
      <div className="panel">
        <StatementChart rows={rows} label={label} ccy={ccy} />
        <div className="table-wrap">
          <table className="year-table in-fin">
            <thead><tr><th className="left">{view === "annual" ? "Fiscal year" : "Quarter ending"}</th>{rows.map(r => <th key={r.date} title={fullDate(r.date)}>{label(r)}</th>)}</tr></thead>
            <tbody>
              {LINES.filter(([k]) => rows.some(r => r[k] != null)).map(([k, l]) => (
                <tr key={k}>
                  <td className="left">{l}</td>
                  {rows.map((r, i) => {
                    const ch = view === "annual" && i > 0 && k !== "debt" && k !== "equity" ? growthOf(r[k], rows[i - 1][k]) : null;
                    return <td key={r.date}>{fmtBig(r[k], "")}{ch != null && <small className={plClass(ch)}>{fmtPct(ch)}</small>}</td>;
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </section>
    <Margins rows={rows} label={label} annual={view === "annual"} />
  </>;
}

const MARGINS = [["gross", "Gross margin", C.v], ["operating", "Operating margin", C.voo], ["net", "Net margin", C.qqq], ["fcf", "Free cash flow margin", null]];

/** What is left of every 100 of revenue at each step, period by period. */
function Margins({ rows, label, annual }) {
  const list = useMemo(() => marginRows(rows), [rows]);
  const known = MARGINS.filter(([k]) => list.filter(r => r[k] != null).length > 1);
  const series = useMemo(() => MARGINS.filter(([k, , color]) => color && list.filter(r => r[k] != null).length > 1).map(([id, name, color]) => ({ id, name, color })), [list]);
  const points = useMemo(() => list.map(r => ({ label: label(r), values: r })), [list]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!series.length) return null;
  const nets = list.filter(r => r.net != null), change = nets.length > 1 ? (nets.at(-1).net - nets[0].net) * 100 : null;
  return (
    <section>
      <SectionHead title="Margins" sub={annual ? "by fiscal year" : "by quarter"} infoTitle="Margins · อัตรากำไร" info={<>
        <p>ขายได้ 100 เหลือเท่าไรในแต่ละขั้น <b>Gross</b> หลังหักต้นทุนสินค้า · <b>Operating</b> หลังหักค่าใช้จ่ายดำเนินงาน · <b>Net</b> หลังหักดอกเบี้ยและภาษี · <b>Free cash flow</b> เงินสดที่เหลือหลังลงทุน</p>
        <p>เส้นที่สูงขึ้นคือบริษัททำกำไรจากยอดขายได้ดีขึ้น รายไตรมาสอาจขึ้นลงตามฤดูกาล ควรเทียบกับไตรมาสเดียวกันของปีก่อน</p>
        <p>ตัวเลขเล็กในตารางคือการเปลี่ยนแปลงจากช่วงก่อนหน้า หน่วยเป็นจุด (pp) เช่น จาก 20% เป็น 22% คือ +2.0 pp</p>
      </>} />
      <div className="panel">
        <LineChart points={points} series={series} fmt={v => +(v * 100).toFixed(1) + "%"} label={`${series.map(s => s.name).join(", ")} per period; the same figures are in the table below`} />
        <div className="chart-legend in-legend">{series.map(s => <span key={s.id}><i style={{ background: s.color }} />{s.name}</span>)}</div>
        <div className="table-wrap">
          <table className="year-table in-fin">
            <thead><tr><th className="left">{annual ? "Fiscal year" : "Quarter ending"}</th>{list.map((r, i) => <th key={r.date}>{label(rows[i])}</th>)}</tr></thead>
            <tbody>{known.map(([k, l]) => (
              <tr key={k}><td className="left">{l}</td>{list.map((r, i) => {
                const ch = i && r[k] != null && list[i - 1][k] != null ? (r[k] - list[i - 1][k]) * 100 : null;
                return <td key={r.date}>{r[k] == null ? "–" : (r[k] * 100).toFixed(1) + "%"}{ch != null && <small className={plClass(ch)}>{ch >= 0 ? "+" : "−"}{Math.abs(ch).toFixed(1)} pp</small>}</td>;
              })}</tr>
            ))}</tbody>
          </table>
        </div>
        {change != null && <p className="val-note">Net margin {Math.abs(change) < 0.5 ? "แทบไม่เปลี่ยน" : `${change > 0 ? "เพิ่มขึ้น" : "ลดลง"} ${Math.abs(change).toFixed(1)} จุด`} จาก {label(nets[0])} ถึง {label(nets.at(-1))}</p>}
      </div>
    </section>
  );
}

const CW = 760, CH = 240, CP = { l: 62, r: 8, t: 10, b: 26 };

function StatementChart({ rows, label, ccy }) {
  const styleId = useChartStyle();
  const all = rows.flatMap(r => BARS.map(([k]) => r[k])).filter(v => v != null);
  const ticks = axisSteps(Math.min(0, ...all), Math.max(0, ...all));
  const lo = ticks[0], hi = ticks[ticks.length - 1];
  const Y = v => CP.t + (CH - CP.t - CP.b) * (1 - (v - lo) / (hi - lo));
  const slot = (CW - CP.l - CP.r) / rows.length, bar = Math.min(30, slot / 4.2);
  const room = styleId === "bold" ? Math.min(bar * 1.5, slot * 0.31) : bar + 3; // from one bar to the next in a group
  const bars = BARS.filter(([k]) => rows.some(r => r[k] != null));
  const tip = (e, r) => showTip(e, `<b>${label(r)}</b><br>` + bars.map(([k, l, c]) => `<span style="color:${c}">●</span> ${l}: <b>${fmtBig(r[k], ccy)}</b>`).join("<br>"));
  return (
    <>
      <svg viewBox={`0 0 ${CW} ${CH}`} className="chart-svg" role="img" aria-label={`${bars.map(b => b[1]).join(", ")} per period; the same figures are in the table below`}>
        {ticks.map(v => (
          <g key={v}>
            <line x1={CP.l} x2={CW - CP.r} y1={Y(v)} y2={Y(v)} stroke={v === 0 ? C.axis : C.grid} />
            <text x={CP.l - 8} y={Y(v) + 4} textAnchor="end" className="axis-text">{v === 0 ? "0" : fmtBig(v, "").replace(/\.00(?=\D|$)/, "")}</text>
          </g>
        ))}
        {rows.map((r, i) => {
          const cx = CP.l + slot * (i + 0.5);
          return (
            <g key={r.date} onMouseMove={e => tip(e, r)} onMouseLeave={hideTip}>
              <rect x={cx - slot / 2} y={CP.t} width={slot} height={CH - CP.t - CP.b} fill="transparent" />
              {bars.map(([k, , color], j) => {
                const v = r[k];
                if (v == null || v === 0) return null;
                const height = Math.abs(Y(v) - Y(0));
                return <BarShape key={k} styleId={styleId} cx={cx + (j - (bars.length - 1) / 2) * room} y0={v > 0 ? Y(0) : Y(0) + height} h={height} w={bar} slot={room} color={color} />;
              })}
              <text x={cx} y={CH - 7} textAnchor="middle" className="axis-text">{label(r)}</text>
            </g>
          );
        })}
      </svg>
      <div className="chart-legend in-legend">{bars.map(([k, l, c]) => <span key={k}><i style={{ background: c }} />{l}</span>)}</div>
    </>
  );
}

// ---------- Analysts and earnings ----------
const VOTES = [["strongBuy", "Strong buy"], ["buy", "Buy"], ["hold", "Hold"], ["sell", "Sell"], ["strongSell", "Strong sell"]];

function Analysts({ a, price, ccy }) {
  const total = VOTES.reduce((s, [k]) => s + (a.votes[k] || 0), 0);
  const ranged = a.low != null && a.high != null && a.mean != null;
  const pts = [a.low, a.high, a.mean, price].filter(v => v != null), lo = Math.min(...pts), span = Math.max(...pts) - lo || 1;
  const at = v => ((v - lo) / span) * 100 + "%";
  return (
    <section>
      <SectionHead title="Analysts" sub={a.count ? `${a.count} price targets` : null} infoTitle="Analysts · นักวิเคราะห์"
        info={<p>เป้าราคาใน 12 เดือนข้างหน้าและคำแนะนำของนักวิเคราะห์ที่ Yahoo รวบรวมไว้ เป็น<b>ความเห็น</b> และมักปรับตามราคาหลังจากราคาเปลี่ยนไปแล้ว</p>} />
      <div className="panel">
        {ranged && <>
          <div className="in-target" aria-hidden="true">
            <i className="in-span" style={{ left: at(a.low), right: `calc(100% - ${at(a.high)})` }} />
            <i className="in-mean" style={{ left: at(a.mean) }} />
            {price != null && <i className="in-now" style={{ left: at(price) }} />}
          </div>
          <dl className="in-target-key">
            <div><dt>Low</dt><dd>{fmtPrice(a.low, ccy)}</dd></div>
            <div><dt><i className="in-key-now" />Price now</dt><dd>{fmtPrice(price, ccy)}</dd></div>
            <div><dt><i className="in-key-mean" />Average</dt><dd>{fmtPrice(a.mean, ccy)}{price > 0 && <small>{fmtPct((a.mean / price - 1) * 100)}</small>}</dd></div>
            <div><dt>High</dt><dd>{fmtPrice(a.high, ccy)}</dd></div>
          </dl>
        </>}
        {total > 0 && <Bars rows={VOTES.map(([k, l]) => ({ name: l, weight: (a.votes[k] || 0) / total, text: String(a.votes[k] || 0) }))} />}
      </div>
    </section>
  );
}

function Earnings({ e }) {
  return (
    <section>
      <SectionHead title="Earnings per share" infoTitle="Earnings per share · กำไรต่อหุ้น"
        info={<p>กำไรต่อหุ้นที่ประกาศจริงเทียบกับที่นักวิเคราะห์คาดไว้ <b>Surprise</b> เป็นบวกคือดีกว่าคาด</p>} />
      <div className="panel">
        {e.nextDate && <p className="in-next">Next report: <b>{fullDate(e.nextDate)}</b>{e.estimated && " (estimated)"}{e.epsEstimate != null && <> · expected EPS <b>{num(e.epsEstimate)}</b></>}</p>}
        {e.history.length > 0 && (
          <table className="year-table">
            <thead><tr><th className="left">Quarter</th><th>Expected</th><th>Actual</th><th>Surprise</th></tr></thead>
            <tbody>
              {e.history.slice().reverse().map(q => (
                <tr key={q.quarter}>
                  <td className="left">{q.quarter ? monthYear(q.quarter) : "–"}</td><td className="muted">{num(q.estimate)}</td><td>{num(q.actual)}</td>
                  <td className={plClass(q.surprise)}>{q.surprise == null ? "–" : fmtPct(q.surprise * 100)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </section>
  );
}

// ---------- ETF contents ----------
const Weights = ({ title, rows, onSymbol }) => (
  <section>
    <SectionHead title={title} />
    <div className="panel"><Bars rows={rows} onSymbol={onSymbol} /></div>
  </section>
);

/** Labelled bars, sized against the largest one: [{ name, symbol?, weight, text? }] */
function Bars({ rows, onSymbol }) {
  const max = Math.max(...rows.map(r => r.weight)) || 1;
  return (
    <div className="in-bars">
      {rows.map(r => (
        <div key={r.symbol || r.name}>
          {onSymbol && r.symbol
            ? <button type="button" className="ticker-link" title={`Open ${r.symbol} in Insight`} onClick={() => onSymbol(r.symbol)}>{r.name}</button>
            : <span>{r.name}</span>}
          <span className="share-bar"><i style={{ width: (r.weight / max) * 100 + "%" }} /></span>
          <b>{r.text ?? fmtShare(r.weight)}</b>
        </div>
      ))}
    </div>
  );
}

function About({ profile: p }) {
  const [all, setAll] = useState(false);
  const long = (p.summary || "").length > 420;
  return (
    <section>
      <SectionHead title="About" sub={[p.country, p.employees && p.employees.toLocaleString("en-US") + " employees"].filter(Boolean).join(" · ") || null} />
      <div className="panel in-about">
        {p.summary && <p>{long && !all ? p.summary.slice(0, 400).replace(/\s+\S*$/, "") + "…" : p.summary}</p>}
        <div>
          {long && <button type="button" className="link-btn" onClick={() => setAll(a => !a)}>{all ? "Show less" : "Show more"}</button>}
          {p.website && <a href={p.website} target="_blank" rel="noopener noreferrer">{p.website.replace(/^https?:\/\/(www\.)?|\/$/g, "")}</a>}
        </div>
      </div>
    </section>
  );
}
