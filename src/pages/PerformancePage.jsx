import { useMemo, useRef, useState } from "react";
import { animate, stagger, svg } from "animejs";
import { fmtPct, plClass, fmtSigned, fmtMoney, CHART_COLORS as C, loadPref, savePref } from "../lib/portfolio.js";
import { ccySym } from "../lib/assets.js";
import { BENCHMARKS, filterChart } from "../lib/performance.js";
import { useAnime } from "../hooks/anime.js";
import { Card, Hint, showTip, hideTip } from "../components/common.jsx";

const pctFmt = v => fmtPct(v);

export default function PerformancePage({ active, perf }) {
  if (perf?.status === "empty")
    return <div className="empty">No transactions in this portfolio yet — add some on the Activity page.</div>;
  if (!perf || perf.status === "loading")
    return <div className="empty"><span className="spinner" /> Loading historical prices… (first run fetches a few years of data)</div>;
  if (perf.status === "error")
    return <div className="empty">Could not compute performance: {perf.error}.<br />
      The server must be running (npm run dev) with internet access to Yahoo Finance / Finnomena.
      Check that every ticker is valid (crypto: BTC, ETH… · Thai funds: the fund code, e.g. K-USA-A(A) · Thai stocks: PTT.BK).</div>;
  return <PerformanceContent P={perf.data} active={active} />;
}

function PctCell({ v }) {
  return v == null ? <td>–</td> : <td className={plClass(v)}>{fmtPct(v * 100)}</td>;
}

function PerformanceContent({ P, active }) {
  const money = v => fmtMoney(v, P.base);
  const years = Object.keys(P.yearTWR).sort();
  const divYears = Object.keys(P.divByYear).sort().reverse();

  // Sections cascade in once when fresh data arrives. Later visits are animated by the
  // page-switch transition in App — animating the same sections twice made them stick at opacity 0.
  const ref = useRef(null);
  useAnime(ref, () => {
    animate("section", { opacity: { from: 0, to: 1 }, y: { from: 16, to: 0 }, duration: 520, ease: "outQuart", delay: stagger(80) });
  }, [P]);

  return (
    <div ref={ref}>
      <section>
        <h2>Portfolio value over time</h2>
        <div className="panel"><ValueChart chart={P.chart} active={active} base={P.base} /></div>
        {P.base === "THB" && <Hint>มูลค่าทั้งหมดแสดงเป็นบาท: สินทรัพย์ที่ซื้อขายเป็น USD (รวมถึง QQQ / VOO) แปลงเป็นบาทด้วยอัตราแลกเปลี่ยนของแต่ละวัน ผลตอบแทนจึงรวมผลของค่าเงินด้วย</Hint>}
      </section>

      <section>
        <h2>Overall returns (since {P.since})</h2>
        <div className="cards">
          <Card label="MWR · money-weighted, annualized" cls={plClass(P.mine.mwr)}
            value={P.mine.mwr == null ? null : P.mine.mwr * 100} format={pctFmt} />
          <Card label="TWR · time-weighted, cumulative" cls={plClass(P.twr - 1)}
            value={(P.twr - 1) * 100} format={pctFmt} />
          <Card label="TWR · annualized" cls={plClass(P.twrAnnual)}
            value={P.twrAnnual == null ? null : P.twrAnnual * 100} format={pctFmt} />
        </div>
        <div className="panel explain" style={{ marginTop: 14 }}>
          <h2>คำอธิบาย</h2>
          <p><b>MWR · Money-weighted, annualized</b> — ผลตอบแทนต่อปีแบบ "ถ่วงน้ำหนักด้วยเงินลงทุน" (คำนวณแบบ XIRR)
            เป็นผลตอบแทนส่วนตัวของคุณจริง ๆ เพราะคิดรวมจังหวะเวลาและจำนวนเงินที่ใส่เข้าไปในแต่ละครั้ง
            เช่น ถ้าใส่เงินก้อนใหญ่ช่วงตลาดกำลังขึ้น ค่านี้จะสูงขึ้นตาม ตอบคำถามว่า
            "เงินของฉันโตเฉลี่ยปีละกี่เปอร์เซ็นต์"</p>
          <p><b>TWR · Time-weighted, cumulative</b> — ผลตอบแทนสะสมแบบ "ถ่วงน้ำหนักด้วยเวลา"
            ตั้งแต่ซื้อครั้งแรกจนถึงวันนี้ โดยตัดผลของการฝากเงินเข้า-ออกทิ้งไป
            วัดฝีมือการเลือกหุ้น/กลยุทธ์ล้วน ๆ ไม่เกี่ยวกับจังหวะใส่เงิน ตอบคำถามว่า
            "ถ้าลงเงิน 100 บาทตั้งแต่วันแรกแล้วถือมาตลอด ตอนนี้จะกลายเป็นเท่าไร"</p>
          <p><b>TWR · Annualized</b> — ค่า TWR สะสมข้างบน แปลงเป็นอัตราเฉลี่ยต่อปี
            เพื่อให้เอาไปเทียบกับกองทุนหรือดัชนี (เช่น QQQ, VOO) ที่รายงานผลตอบแทนเป็นรายปีได้ทันที</p>
          <p style={{ marginBottom: 0 }}><b>ดูยังไง?</b> — ถ้า MWR สูงกว่า TWR แปลว่าคุณจับจังหวะใส่เงินได้ดี (ใส่เงินก่อนตลาดขึ้น)
            ถ้าต่ำกว่า แปลว่าจังหวะใส่เงินยังไม่ค่อยดี ส่วน TWR ใช้เทียบกับ benchmark ในตารางด้านล่างได้เลย</p>
        </div>
      </section>

      <section>
        <h2>Risk</h2>
        <div className="cards">
          <Card label="Max drawdown" cls={plClass(P.maxDD)} value={P.maxDD * 100} format={pctFmt} />
          <Card label="Volatility · annualized" value={P.vol == null ? null : P.vol * 100} format={v => v.toFixed(2) + "%"} />
          <Card label="Best day" cls="pos" value={P.best ? P.best.r * 100 : null} format={pctFmt} delta={P.best?.d || ""} />
          <Card label="Worst day" cls="neg" value={P.worst ? P.worst.r * 100 : null} format={pctFmt} delta={P.worst?.d || ""} />
        </div>
        <Hint style={{ marginTop: 0 }}>Max drawdown = worst peak-to-bottom drop of the strategy (deposit-neutral TWR index).</Hint>
        <Hint style={{ marginTop: 0 }}>Volatility = standard deviation of daily returns x √252.</Hint>
      </section>

      <section>
        <h2>Performance by year (TWR)</h2>
        <div className="panel table-wrap">
          <table>
            <thead><tr><th className="left">Year</th><th>My portfolio</th>{BENCHMARKS.map(b => <th key={b}>{b}</th>)}</tr></thead>
            <tbody>
              {years.map(y => (
                <tr key={y}>
                  <td className="left"><b>{y + (y === P.currentYear ? " (YTD)" : "")}</b></td>
                  <PctCell v={P.yearTWR[y] - 1} />
                  {BENCHMARKS.map(b => <PctCell key={b} v={P.etfYearTWR[b][y] != null ? P.etfYearTWR[b][y] - 1 : null} />)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section>
        <h2>What if: same money into QQQ / VOO?</h2>
        <div className="panel table-wrap">
          <table>
            <thead><tr><th className="left">Portfolio</th><th>Net invested</th><th>Value today</th><th>Profit</th><th>Return</th><th>MWR</th></tr></thead>
            <tbody>
              {[P.mine, ...P.bench].map(r => {
                const profit = r.value - P.netInvested;
                return (
                  <tr key={r.name}>
                    <td className="left"><b className="ticker">{r.name}</b></td>
                    <td>{money(P.netInvested)}</td>
                    <td>{money(r.value)}</td>
                    <td className={plClass(profit)}>{fmtSigned(profit, P.base)}</td>
                    <td className={plClass(profit)}>{fmtPct(P.netInvested ? profit / P.netInvested * 100 : null)}</td>
                    <td className={plClass(r.mwr)}>{r.mwr == null ? "–" : fmtPct(r.mwr * 100) + "/yr"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      <section>
        <h2>Dividends received (estimated)</h2>
        <div className="panel table-wrap">
          {divYears.length ? <>
            {divYears.map((y, i) => {
              const entries = Object.entries(P.divByYear[y]).filter(([, v]) => v > 0.005).sort((a, b) => b[1] - a[1]);
              if (!entries.length) return null;
              const yTotal = entries.reduce((s, [, v]) => s + v, 0);
              return (
                <details className="div-year" key={y} open={i === 0}>
                  <summary>{y}{y === P.currentYear ? " (YTD)" : ""} · {money(yTotal)}</summary>
                  <table>
                    <thead><tr><th className="left">Ticker</th><th>Dividends</th></tr></thead>
                    <tbody>{entries.map(([sym, v]) => <tr key={sym}><td className="ticker left">{sym}</td><td>{money(v)}</td></tr>)}</tbody>
                  </table>
                </details>
              );
            })}
            <div className="div-total">Total received: <b>{money(P.divTotal)}</b></div>
          </> : <div className="empty">No dividends detected for your holding periods</div>}
        </div>
      </section>
    </div>
  );
}

// ---------- Value chart: portfolio vs net invested vs mirrored QQQ/VOO ----------
const W = 860, H = 300, padL = 64, padR = 14, padT = 14, padB = 28;
const SERIES = [
  { key: "inv", color: C.inv, w: 2, dash: "4 3", label: "Net invested" },
  { key: "qqq", color: C.qqq, w: 1.5, label: "QQQ (same flows)" },
  { key: "voo", color: C.voo, w: 1.5, label: "VOO (same flows)" },
  { key: "v", color: C.v, w: 2.5, label: "My portfolio" },
];
const LEGEND_ORDER = ["v", "inv", "qqq", "voo"];

function ValueChart({ chart: full, active, base }) {
  const money = v => fmtMoney(v, base);
  const [range, setRangeState] = useState(() => loadPref("chartRange", "all"));
  const setRange = r => { setRangeState(r); savePref("chartRange", r); };
  const chart = useMemo(() => filterChart(full, String(range)), [full, range]);
  const [hover, setHover] = useState(null);

  const geo = useMemo(() => {
    const n = chart.length;
    if (n < 2) return null;
    const maxV = Math.max(...chart.map(p => Math.max(p.v, p.inv, p.qqq, p.voo))) * 1.05;
    const X = i => padL + (W - padL - padR) * i / (n - 1);
    const Y = v => padT + (H - padT - padB) * (1 - v / maxV);
    const points = key => chart.map((p, i) => X(i).toFixed(1) + "," + Y(p[key]).toFixed(1)).join(" ");
    const grid = [0, 1, 2, 3, 4].map(g => ({ v: maxV * g / 4, y: Y(maxV * g / 4) }));
    const fmtTick = d => { const [y, m, dd] = d.split("-"); return `${+dd}/${+m}/${y}`; };
    const tickCount = Math.min(6, n);
    const ticks = Array.from({ length: tickCount }, (_, t) => {
      const i = Math.round(t * (n - 1) / (tickCount - 1));
      return { x: X(i), label: fmtTick(chart[i].d), anchor: t === 0 ? "start" : t === tickCount - 1 ? "end" : "middle" };
    });
    const lines = Object.fromEntries(SERIES.map(s => [s.key, points(s.key)]));
    // Soft gradient area under "My portfolio"
    const area = `${X(0).toFixed(1)},${Y(0).toFixed(1)} ${lines.v} ${X(n - 1).toFixed(1)},${Y(0).toFixed(1)}`;
    return { X, Y, grid, ticks, lines, area };
  }, [chart]);

  // Lines draw left → right (anime.js createDrawable), the area fades in under them
  const ref = useRef(null);
  useAnime(ref, () => {
    const drawables = svg.createDrawable(".chart-line");
    animate(drawables, { draw: ["0 0", "0 1"], duration: 1400, ease: "inOutQuart", delay: stagger(120) });
    animate(".chart-dashed", { opacity: { from: 0, to: 1 }, duration: 900, ease: "outQuad" });
    animate(".chart-area", { opacity: { from: 0, to: 1 }, duration: 900, delay: 700, ease: "outQuad" });
    animate(".chart-grid-label", { opacity: { from: 0, to: 1 }, duration: 500, delay: stagger(40) });
  }, [chart], active && !!geo);

  const yFirst = +full[0].d.slice(0, 4), yLast = +full[full.length - 1].d.slice(0, 4);
  const yearOpts = [];
  for (let y = yLast; y >= yFirst; y--) yearOpts.push(y);

  const onMove = e => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = (e.clientX - rect.left) / rect.width * W;
    let i = Math.round((x - padL) / (W - padL - padR) * (chart.length - 1));
    i = Math.max(0, Math.min(chart.length - 1, i));
    setHover(i);
    const p = chart[i];
    showTip(e, `<b>${p.d}</b><br>My portfolio: ${money(p.v)}<br>Net invested: ${money(p.inv)}<br>QQQ: ${money(p.qqq)} · VOO: ${money(p.voo)}`);
  };

  const rangeBtns = [["all", "All"], ["ytd", "YTD"], ["6m", "6M"], ["3m", "3M"]];
  const font = "-apple-system, BlinkMacSystemFont, Inter, sans-serif";
  return (
    <>
      <div className="chart-range">
        {rangeBtns.map(([k, l]) => (
          <button key={k} className={"cr-btn" + (range === k ? " active" : "")} onClick={() => setRange(k)}>{l}</button>
        ))}
        <select value={String(range).startsWith("y:") ? String(range).slice(2) : ""}
          onChange={e => e.target.value && setRange("y:" + e.target.value)}>
          <option value="">Year…</option>
          {yearOpts.map(y => <option key={y} value={y}>{y}</option>)}
        </select>
      </div>
      <div id="chartBox" ref={ref}>
        {geo && (
          <svg id="valueChart" viewBox={`0 0 ${W} ${H}`} style={{ width: "100%", height: "auto", display: "block" }}
            onMouseMove={onMove} onMouseLeave={() => { setHover(null); hideTip(); }}>
            <defs>
              <linearGradient id="areaGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={C.v} stopOpacity=".28" />
                <stop offset="100%" stopColor={C.v} stopOpacity="0" />
              </linearGradient>
            </defs>
            {geo.grid.map((g, i) => (
              <g key={i}>
                <line x1={padL} y1={g.y} x2={W - padR} y2={g.y} stroke={C.grid} />
                <text className="chart-grid-label" x={padL - 8} y={g.y + 4} textAnchor="end" fontSize="12" fill={C.axis} fontFamily={font}>
                  {ccySym(base)}{Math.round(g.v).toLocaleString()}
                </text>
              </g>
            ))}
            {geo.ticks.map((t, i) => (
              <g key={i}>
                <line x1={t.x} y1={H - padB} x2={t.x} y2={H - padB + 4} stroke={C.grid} />
                <text x={t.x} y={H - 8} textAnchor={t.anchor} fontSize="12" fill={C.axis} fontFamily={font}>{t.label}</text>
              </g>
            ))}
            <polygon className="chart-area" points={geo.area} fill="url(#areaGrad)" />
            {SERIES.map(s => (
              <polyline key={s.key} className={s.dash ? "chart-dashed" : "chart-line"} fill="none" stroke={s.color}
                strokeWidth={s.w} strokeDasharray={s.dash} strokeLinejoin="round" strokeLinecap="round" points={geo.lines[s.key]} />
            ))}
            {hover != null && (
              <g>
                <line x1={geo.X(hover)} x2={geo.X(hover)} y1={padT} y2={H - padB} stroke={C.cursor} strokeWidth="1" />
                {SERIES.map(s => (
                  <circle key={s.key} cx={geo.X(hover)} cy={geo.Y(chart[hover][s.key])} r="4" fill={s.color}
                    stroke={C.dotStroke} strokeWidth="2" />
                ))}
              </g>
            )}
          </svg>
        )}
      </div>
      <div className="chart-legend">
        {LEGEND_ORDER.map(k => {
          const s = SERIES.find(x => x.key === k);
          return <span key={k}><i style={{ background: s.color }} />{s.label}</span>;
        })}
      </div>
    </>
  );
}
