import { useMemo, useRef, useState } from "react";
import { animate, stagger } from "animejs";
import { fmtPct, plClass, CHART_COLORS as C, loadPref, savePref } from "../lib/portfolio.js";
import { BENCHMARKS, filterChart, riskMetrics } from "../lib/performance.js";
import { useAnime } from "../hooks/anime.js";
import { Card, Icon, SectionHead, ViewTabs, Drawer, showTip, hideTip } from "../components/common.jsx";
import { PerfGate, fmtDate, pct } from "./PerformancePage.jsx";

const pctFmt = v => fmtPct(v);
const ratio = v => (v == null || !isFinite(v) ? "–" : v.toFixed(2));
const DEFAULT_RF = { USD: 4, THB: 2 };

const fmtDays = n => {
  if (n == null) return "–";
  if (n < 60) return `${n} days`;
  if (n < 730) return `${(n / 30.44).toFixed(1)} months`;
  return `${(n / 365.25).toFixed(1)} years`;
};

export default function RiskPage({ active, perf }) {
  return <PerfGate perf={perf}>{P => <RiskContent P={P} active={active} />}</PerfGate>;
}

// ---------- Explanations ----------
const TXT = {
  maxDD: <p>การร่วงหนักที่สุดจากจุดสูงสุดลงไปจุดต่ำสุด คิดจากดัชนี TWR (ไม่สนการเติม/ถอนเงิน) — บอกว่าเคยต้อง "ทนเห็นพอร์ตติดลบ" หนักสุดแค่ไหน</p>,
  curDD: <p>ตอนนี้อยู่ต่ำกว่าจุดสูงสุดเดิมกี่ % (0% = อยู่ที่ all-time high)</p>,
  longDD: <>
    <p>ช่วงเวลาที่<b>นานที่สุด</b>ที่พอร์ตอยู่ต่ำกว่าจุดสูงสุดเดิม นับจากวันที่ทำจุดสูงสุด จนถึงวันที่กลับขึ้นมาเท่าเดิมได้ (หรือถึงวันนี้ ถ้ายังไม่กลับ)</p>
    <p>บอกว่าต้อง<b>อดทนรอ</b>นานแค่ไหน — บางครั้งร่วงไม่ลึกแต่ใช้เวลานานกว่าจะฟื้น</p>
  </>,
  vol: <p>ความผันผวนต่อปี = ส่วนเบี่ยงเบนมาตรฐานของผลตอบแทนรายวัน × √252 · ยิ่งสูงยิ่งแกว่งแรง (ดัชนี S&P 500 ปกติอยู่ราว 15–20%)</p>,
  bestWorst: <p>วันที่พอร์ตขึ้น/ลงมากที่สุดในวันเดียว (ผลตอบแทนรายวันแบบ TWR)</p>,
  sharpe: <>
    <p><b>Sharpe ratio</b> = (ผลตอบแทนต่อปี − อัตราดอกเบี้ยไร้ความเสี่ยง) ÷ ความผันผวนต่อปี</p>
    <p>ได้ผลตอบแทนส่วนเกินเท่าไรต่อความเสี่ยง 1 หน่วย · ราว <b>&lt; 0.5</b> ต่ำ · <b>~1</b> ดี · <b>&gt; 1.5</b> ดีมาก</p>
  </>,
  sortino: <>
    <p><b>Sortino ratio</b> เหมือน Sharpe แต่คิดความเสี่ยงเฉพาะ<b>ขาลง</b> (downside deviation) — การขึ้นแรง ๆ ไม่ถูกนับเป็นความเสี่ยง</p>
    <p>ปกติจะสูงกว่า Sharpe · ถ้าห่างจาก Sharpe มาก แปลว่าความผันผวนส่วนใหญ่มาจากขาขึ้น</p>
  </>,
  calmar: <>
    <p><b>Calmar ratio</b> = ผลตอบแทนเฉลี่ยต่อปี (CAGR แบบ TWR) ÷ |Max drawdown| ของช่วงที่เลือก</p>
    <p>ได้ผลตอบแทนต่อปีกี่เท่าของการร่วงหนักสุด · <b>&gt; 1</b> ถือว่าดี · ช่วงสั้นกว่า 1 ปี CAGR จะเพี้ยนง่าย ควรดูประกอบ</p>
  </>,
  beta: <>
    <p><b>Beta</b> = พอร์ตขยับตามดัชนีอ้างอิงแรงแค่ไหน (จากผลตอบแทนรายวัน)</p>
    <p><b>1</b> = ขึ้นลงเท่าดัชนี · <b>1.3</b> = ดัชนีขึ้น 1% พอร์ตมักขึ้น ~1.3% · <b>&lt; 1</b> = นิ่งกว่าดัชนี</p>
  </>,
  alpha: <>
    <p><b>Alpha</b> (Jensen's alpha, ต่อปี) = ผลตอบแทนที่ทำได้<b>เกินกว่าที่ควรได้</b>จากระดับ Beta ที่รับไว้</p>
    <p><span className="pos">บวก</span> = ชนะดัชนีหลังปรับความเสี่ยงแล้ว · <span className="neg">ลบ</span> = รับความเสี่ยงแต่ได้ผลตอบแทนไม่คุ้ม</p>
  </>,
  rf: <p>อัตราผลตอบแทนที่ได้แน่ ๆ โดยไม่ต้องเสี่ยง (เช่น พันธบัตรรัฐบาลระยะสั้น) ใช้คำนวณ Sharpe, Sortino และ Alpha · ค่าเริ่มต้น 4% สำหรับ USD, 2% สำหรับ THB ปรับได้ตามต้องการ</p>,
  compare: <p>ตัวเลขชุดเดียวกันของการถือ QQQ / VOO ช่วงเวลาเดียวกัน (ในสกุลเงินของพอร์ต) ใช้ดูว่าพอร์ตเสี่ยงมากหรือน้อยกว่าดัชนี และคุ้มความเสี่ยงกว่าหรือไม่</p>,
};

function RiskContent({ P, active }) {
  const [guide, setGuide] = useState(false);
  const [view, setViewState] = useState(() => (loadPref("riskView", "mine") === "vs" ? "vs" : "mine"));
  const setView = v => { setViewState(v); savePref("riskView", v); };
  const [range, setRangeState] = useState(() => loadPref("riskRange", "all"));
  const setRange = r => { setRangeState(r); savePref("riskRange", r); };
  const [bench, setBenchState] = useState(() => (loadPref("riskBench", "VOO") === "QQQ" ? "QQQ" : "VOO"));
  const setBench = b => { setBenchState(b); savePref("riskBench", b); };
  const rfKey = "riskFree" + P.base;
  const [rfText, setRfText] = useState(() => String(loadPref(rfKey, DEFAULT_RF[P.base] ?? 0)));
  const rfNum = parseFloat(rfText);
  const rf = isFinite(rfNum) ? rfNum / 100 : 0;
  const onRf = v => { setRfText(v); const n = parseFloat(v); if (isFinite(n)) savePref(rfKey, n); };

  // Ranges that fit inside the history
  const histYrs = (new Date(P.chart[P.chart.length - 1].d) - new Date(P.chart[0].d)) / (365.25 * 86400000);
  const ranges = [["all", "All"], ["5y", "5Y", 5], ["3y", "3Y", 3], ["1y", "1Y", 1], ["ytd", "YTD"]]
    .filter(([, , y]) => !y || histYrs > y);
  const curRange = ranges.some(r => r[0] === range) ? range : "all";

  const chart = useMemo(() => filterChart(P.chart, curRange), [P.chart, curRange]);
  // Range start as the Performance page's CAGR table counts it: trailing N years back from the last close
  const from = useMemo(() => {
    const n = parseInt(curRange, 10);
    if (!n) return chart[0].d;
    const d = new Date(P.chart[P.chart.length - 1].d);
    d.setUTCFullYear(d.getUTCFullYear() - n);
    return d.toISOString().slice(0, 10);
  }, [P.chart, chart, curRange]);
  const all = useMemo(() => Object.fromEntries(["mine", ...BENCHMARKS].map(s =>
    [s, riskMetrics(chart, { subject: s, bench, rf, from })])), [chart, bench, rf, from]);
  const M = all.mine;

  const ref = useRef(null);
  useAnime(ref, () => {
    animate("section", { opacity: { from: 0, to: 1 }, y: { from: 16, to: 0 }, duration: 520, ease: "outQuart", delay: stagger(80) });
  }, [P, view]);

  const rangeLabel = `${fmtDate(chart[0].d)} – ${fmtDate(chart[chart.length - 1].d)}`;
  if (!M) return <div className="empty">Risk numbers need a few days of history.</div>;
  const ld = M.dd.longest, wd = M.dd.worst;
  // Shown on both views: Sharpe / Sortino use it on one, Alpha and the table on the other
  const rfControl = (
    <label className="risk-opt" title="Annual risk-free rate used by Sharpe, Sortino and Alpha">
      <span>Risk-free</span>
      <input type="number" step="0.25" min="0" max="20" value={rfText} onChange={e => onRf(e.target.value)} aria-label="Risk-free rate, % per year" />
      <span>% / yr</span>
    </label>
  );

  return (
    <div ref={ref}>
      <div className="perf-bar">
        <span>{rangeLabel} · {M.yrs.toFixed(1)} years · deposit-neutral (TWR) · values in {P.base}</span>
        <button type="button" className="guide-btn" onClick={() => setGuide(true)}><Icon.book /> อ่านค่ายังไง?</button>
      </div>

      <div className="page-tools">
        <ViewTabs value={view} onChange={setView} label="Risk view" />
        <div className="chart-range">
          {ranges.map(([k, l]) => (
            <button key={k} className={"cr-btn" + (curRange === k ? " active" : "")} onClick={() => setRange(k)}>{l}</button>
          ))}
        </div>
      </div>

      {view === "mine" ? <>
        <section>
          <SectionHead title="Drawdown" sub="falls from a previous high" info={<>{TXT.maxDD}{TXT.longDD}</>} infoTitle="Drawdown" />
          <div className="cards cards-3">
            <Card label="Max drawdown" info={TXT.maxDD} cls={plClass(wd.dd)} value={wd.dd * 100} format={pctFmt}
              delta={wd.peak ? `${fmtDate(wd.peak)} → ${fmtDate(wd.trough)}` : "no drawdown in this range"} />
            <Card label="Longest drawdown" info={TXT.longDD} text={ld ? fmtDays(ld.days) : "–"}
              value={ld ? ld.days : null} format={v => fmtDays(Math.round(v))}
              delta={ld ? `${fmtDate(ld.peak)} → ${ld.recovered ? fmtDate(ld.end) : "not recovered yet"}` : "no drawdown in this range"}
              deltaCls={ld && !ld.recovered ? "neg" : ""} />
            <Card label="Current drawdown" info={TXT.curDD} cls={M.dd.current < 0 ? "neg" : "pos"} value={M.dd.current * 100}
              format={pctFmt} delta={M.dd.current < -1e-9 ? "below the high" : "at the high"} />
          </div>
          <div className="panel">
            <div className="mini-head">
              <span>Drawdown from peak</span>
              {wd.peak && <span className="mini-note">
                worst {pct(wd.dd)} · {wd.recovered ? `recovered ${fmtDate(wd.recovered)}` : "not recovered yet"}
              </span>}
            </div>
            <Underwater series={M.dd.series} longest={ld} active={active} />
          </div>
        </section>

        <section>
          <SectionHead title="Risk-adjusted return" info={<>{TXT.sharpe}{TXT.sortino}{TXT.calmar}</>} infoTitle="Risk-adjusted return">
            {rfControl}
          </SectionHead>
          <div className="cards cards-3">
            <Card label="Sharpe ratio" info={TXT.sharpe} cls={plClass(M.sharpe)} value={M.sharpe} format={ratio}
              delta={grade(M.sharpe, [0.5, 1, 1.5])} />
            <Card label="Sortino ratio" info={TXT.sortino} cls={plClass(M.sortino)} value={M.sortino} format={ratio}
              delta={grade(M.sortino, [0.75, 1.5, 2])} />
            <Card label="Calmar ratio" info={TXT.calmar} cls={plClass(M.calmar)} value={M.calmar} format={ratio}
              delta={M.cagr == null ? "" : `${pct(M.cagr)} CAGR (TWR) ÷ ${pct(-wd.dd).replace("+", "")} max DD${M.yrs < 1 ? " · < 1 year" : ""}`} />
          </div>
        </section>

        <section>
          <SectionHead title="Volatility" info={<>{TXT.vol}{TXT.bestWorst}</>} infoTitle="Volatility" />
          <div className="cards cards-3">
            <Card label="Volatility · per year" info={TXT.vol} value={M.vol * 100} format={v => v.toFixed(2) + "%"} />
            <Card label="Best day" info={TXT.bestWorst} cls="pos" value={M.best ? M.best.r * 100 : null} format={pctFmt}
              delta={M.best ? fmtDate(M.best.d) : ""} />
            <Card label="Worst day" info={TXT.bestWorst} cls="neg" value={M.worst ? M.worst.r * 100 : null} format={pctFmt}
              delta={M.worst ? fmtDate(M.worst.d) : ""} />
          </div>
        </section>
      </> : <>
        <section>
          <SectionHead title={`Versus ${bench}`} sub="from daily returns"
            info={<>{TXT.beta}{TXT.alpha}</>} infoTitle="Beta & Alpha">
            {rfControl}
            <div className="risk-opt">
              <span>Benchmark</span>
              <div className="chart-range seg-sm">
                {BENCHMARKS.map(b => (
                  <button key={b} className={"cr-btn" + (bench === b ? " active" : "")} onClick={() => setBench(b)}>{b}</button>
                ))}
              </div>
            </div>
          </SectionHead>
          <div className="cards cards-3">
            <Card label="Beta" info={TXT.beta} value={M.beta} format={ratio}
              delta={M.beta == null ? "" : M.beta > 1.05 ? `moves more than ${bench}` : M.beta < 0.95 ? `steadier than ${bench}` : `moves about like ${bench}`} />
            <Card label="Alpha · per year" info={TXT.alpha} cls={plClass(M.alpha)} value={M.alpha == null ? null : M.alpha * 100}
              format={pctFmt} delta={M.alpha == null ? "" : M.alpha >= 0 ? "beat the risk-adjusted index" : "trailed the risk-adjusted index"}
              deltaCls={plClass(M.alpha)} />
            <Card label="Correlation" value={M.corr} format={ratio}
              delta={M.corr == null ? "" : `R² ${(M.corr ** 2 * 100).toFixed(0)}% explained by ${bench}`} />
          </div>
        </section>

        <section>
          <SectionHead title="Compared with QQQ / VOO" sub="same period, buy & hold" info={TXT.compare} infoTitle="Comparison" />
          <CompareTable all={all} bench={bench} />
        </section>
      </>}

      {guide && <Drawer title="อ่านหน้า Risk ยังไง" onClose={() => setGuide(false)}>
        <GuideSection title="Drawdown">{TXT.maxDD}{TXT.longDD}{TXT.curDD}</GuideSection>
        <GuideSection title="Sharpe ratio">{TXT.sharpe}</GuideSection>
        <GuideSection title="Sortino ratio">{TXT.sortino}</GuideSection>
        <GuideSection title="Calmar ratio">{TXT.calmar}</GuideSection>
        <GuideSection title="Beta">{TXT.beta}</GuideSection>
        <GuideSection title="Alpha">{TXT.alpha}</GuideSection>
        <GuideSection title="Volatility">{TXT.vol}{TXT.bestWorst}</GuideSection>
        <GuideSection title="Risk-free rate">{TXT.rf}</GuideSection>
        <GuideSection title="ทุกตัวเลขคิดยังไง?">
          <p>คิดจากผลตอบแทนรายวันแบบ TWR (ตัดผลของการเติม/ถอนเงิน) เฉพาะช่วงเวลาที่เลือก และแปลงเป็นต่อปีด้วย 252 วันทำการ
            {P.base === "THB" && " · สินทรัพย์ USD แปลงเป็นบาทรายวัน ความเสี่ยงจึงรวมผลของค่าเงินด้วย"}</p>
        </GuideSection>
      </Drawer>}
    </div>
  );
}

const grade = (v, [ok, good, great]) => v == null ? "" : v >= great ? "excellent" : v >= good ? "good" : v >= ok ? "fair" : "low";
const GuideSection = ({ title, children }) => <div className="guide-sec"><h4>{title}</h4>{children}</div>;

// ---------- Side-by-side table: my portfolio vs holding each benchmark ----------
function CompareTable({ all, bench }) {
  const cols = [["mine", "My portfolio", C.v], ["QQQ", "QQQ", C.qqq], ["VOO", "VOO", C.voo]];
  const rows = [
    ["CAGR (TWR)", m => pct(m.cagr), m => plClass(m.cagr)],
    ["Volatility / yr", m => (m.vol * 100).toFixed(2) + "%"],
    ["Max drawdown", m => pct(m.dd.worst.dd), m => plClass(m.dd.worst.dd)],
    ["Longest drawdown", m => (m.dd.longest ? fmtDays(m.dd.longest.days) : "–")],
    ["Sharpe ratio", m => ratio(m.sharpe), m => plClass(m.sharpe)],
    ["Sortino ratio", m => ratio(m.sortino), m => plClass(m.sortino)],
    ["Calmar ratio", m => ratio(m.calmar), m => plClass(m.calmar)],
    [`Beta vs ${bench}`, m => ratio(m.beta)],
    [`Alpha vs ${bench}`, m => (m.alpha == null ? "–" : pct(m.alpha)), m => plClass(m.alpha)],
  ];
  return (
    <div className="panel table-wrap">
      <table className="year-table">
        <thead><tr><th className="left">Metric</th>
          {cols.map(([k, l, c]) => <th key={k}><span className="dot" style={{ background: c }} />{l}</th>)}
        </tr></thead>
        <tbody>
          {rows.map(([label, f, cls]) => (
            <tr key={label}>
              <td className="left"><b>{label}</b></td>
              {cols.map(([k]) => {
                const m = all[k];
                return <td key={k} className={(k === "mine" ? "risk-mine " : "") + (m && cls ? cls(m) : "")}>{m ? f(m) : "–"}</td>;
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// ---------- Underwater (drawdown) chart, longest drawdown shaded ----------
function Underwater({ series, longest, active }) {
  const UW = 860, UH = 150, l = 48, r = 10, t = 8, b = 22;
  const geo = useMemo(() => {
    const n = series.length;
    if (n < 2) return null;
    const minDD = Math.min(-0.01, ...series.map(p => p.dd));
    const lo = Math.floor(minDD * 20) / 20; // nearest 5% below
    const X = i => l + (UW - l - r) * i / (n - 1);
    const Y = v => t + (UH - t - b) * (v / lo);
    const pts = series.map((p, i) => X(i).toFixed(1) + "," + Y(p.dd).toFixed(1)).join(" ");
    const area = `${X(0)},${Y(0)} ${pts} ${X(n - 1)},${Y(0)}`;
    const grid = [0, lo / 2, lo].map(v => ({ v, y: Y(v) }));
    const tickN = Math.min(5, n);
    const ticks = Array.from({ length: tickN }, (_, k) => {
      const i = Math.round(k * (n - 1) / (tickN - 1));
      return { x: X(i), label: series[i].d.slice(0, 7), anchor: k === 0 ? "start" : k === tickN - 1 ? "end" : "middle" };
    });
    let band = null;
    if (longest) {
      const i0 = series.findIndex(p => p.d >= longest.peak), i1 = series.findIndex(p => p.d >= longest.end);
      if (i0 >= 0) band = { x: X(i0), w: X(i1 < 0 ? n - 1 : i1) - X(i0) };
    }
    return { X, Y, pts, area, grid, ticks, band };
  }, [series, longest]);
  const ref = useRef(null);
  const [hover, setHover] = useState(null);
  useAnime(ref, () => {
    animate(".uw-area", { opacity: { from: 0, to: 1 }, duration: 900, ease: "outQuad" });
  }, [series], active && !!geo);
  if (!geo) return null;
  const onMove = e => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = (e.clientX - rect.left) / rect.width * UW;
    const i = Math.max(0, Math.min(series.length - 1, Math.round((x - l) / (UW - l - r) * (series.length - 1))));
    setHover(i);
    showTip(e, `<b>${fmtDate(series[i].d)}</b><br>Below peak: <b class="${series[i].dd < 0 ? "neg" : ""}">${pct(series[i].dd)}</b>`);
  };
  return (
    <div ref={ref}>
      <svg viewBox={`0 0 ${UW} ${UH}`} className="chart-svg" onMouseMove={onMove} onMouseLeave={() => { setHover(null); hideTip(); }}>
        <defs>
          <linearGradient id="uwGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#FF453A" stopOpacity=".15" />
            <stop offset="100%" stopColor="#FF453A" stopOpacity=".55" />
          </linearGradient>
        </defs>
        {geo.band && geo.band.w > 0 && <>
          <rect x={geo.band.x} y={t} width={geo.band.w} height={UH - t - b} fill="rgba(255,214,10,.08)" />
          <text x={geo.band.x + geo.band.w / 2} y={UH - b - 6} textAnchor="middle" className="axis-text">longest</text>
        </>}
        {geo.grid.map((g, i) => (
          <g key={i}>
            <line x1={l} x2={UW - r} y1={g.y} y2={g.y} stroke={C.grid} strokeDasharray={i ? "2 4" : undefined} />
            <text x={l - 8} y={g.y + 4} textAnchor="end" className="axis-text">{(g.v * 100).toFixed(0)}%</text>
          </g>
        ))}
        {geo.ticks.map((tk, i) => <text key={i} x={tk.x} y={UH - 5} textAnchor={tk.anchor} className="axis-text">{tk.label}</text>)}
        <polygon className="uw-area" points={geo.area} fill="url(#uwGrad)" />
        <polyline points={geo.pts} fill="none" stroke="#FF453A" strokeWidth="1.4" strokeLinejoin="round" />
        {hover != null && <>
          <line x1={geo.X(hover)} x2={geo.X(hover)} y1={t} y2={UH - b} stroke={C.cursor} />
          <circle cx={geo.X(hover)} cy={geo.Y(series[hover].dd)} r="3.5" fill="#FF453A" stroke={C.dotStroke} strokeWidth="2" />
        </>}
      </svg>
    </div>
  );
}
