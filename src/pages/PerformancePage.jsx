import { useMemo, useRef, useState } from "react";
import { animate, stagger, svg } from "animejs";
import { fmtPct, plClass, fmtSigned, fmtMoney, CHART_COLORS as C, loadPref, savePref } from "../lib/portfolio.js";
import { ccySym } from "../lib/assets.js";
import { BENCHMARKS, filterChart, rangeMWR, rangeTWR, monthlyReturns, drawdowns } from "../lib/performance.js";
import { useAnime } from "../hooks/anime.js";
import { Card, Icon, InfoTip, SectionHead, Drawer, showTip, hideTip } from "../components/common.jsx";
import Select from "../components/Select.jsx";
import { exportSvgPng, today } from "../lib/exportImage.js";

const pctFmt = v => fmtPct(v);
const pct = r => (r == null || !isFinite(r) ? "–" : fmtPct(r * 100));
const pp = r => (r == null || !isFinite(r) ? "–" : (r >= 0 ? "+" : "") + (r * 100).toFixed(2) + " pp");
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const fmtDate = d => { const [y, m, dd] = d.split("-"); return `${+dd} ${MONTHS[+m - 1]} ${y}`; };
const fmtCompact = (v, base) => {
  const a = Math.abs(v), s = (v < 0 ? "-" : "") + ccySym(base);
  if (a >= 1e6) return s + (a / 1e6).toFixed(a >= 1e7 ? 1 : 2).replace(/\.?0+$/, "") + "M";
  if (a >= 1e3) return s + (a / 1e3).toFixed(a >= 1e4 ? 0 : 1).replace(/\.0$/, "") + "k";
  return s + Math.round(a);
};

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

// ---------- Explanations (shown in (i) popovers and the guide drawer) ----------
const TXT = {
  mwr: <>
    <p>ผลตอบแทนต่อปีแบบ <b>ถ่วงน้ำหนักด้วยเงินลงทุน</b> (คำนวณแบบ XIRR) — ผลตอบแทนของ<b>เงินคุณจริง ๆ</b>
      เพราะนับทั้งจังหวะเวลาและจำนวนเงินที่ใส่เข้าไปแต่ละครั้ง</p>
    <p>ตอบคำถาม: <i>"เงินของฉันโตเฉลี่ยปีละกี่เปอร์เซ็นต์"</i></p>
  </>,
  twr: <>
    <p>ผลตอบแทนสะสมแบบ <b>ถ่วงน้ำหนักด้วยเวลา</b> ตั้งแต่ซื้อครั้งแรก โดยตัดผลของการเติมเงิน/ถอนเงินทิ้ง
      วัด<b>ฝีมือการเลือกสินทรัพย์ล้วน ๆ</b> ไม่เกี่ยวกับจังหวะใส่เงิน</p>
    <p>ตอบคำถาม: <i>"ถ้าลง 100 บาทตั้งแต่วันแรกแล้วถือตามพอร์ตมาตลอด ตอนนี้เป็นเท่าไร"</i></p>
  </>,
  twrAnn: <p>TWR สะสม แปลงเป็นอัตราเฉลี่ยต่อปี เพื่อเทียบกับกองทุนหรือดัชนี (เช่น QQQ, VOO) ที่รายงานผลตอบแทนเป็นรายปีได้ทันที</p>,
  timing: <>
    <p>MWR − TWR (ต่อปี) — บอกว่า<b>จังหวะการใส่เงิน</b>ช่วยหรือฉุดผลตอบแทน</p>
    <p><span className="pos">บวก</span> = ใส่เงินก่อนตลาดขึ้นได้ดี · <span className="neg">ลบ</span> = ใส่เงินก้อนใหญ่ช่วงก่อนตลาดลง</p>
  </>,
  chartModes: <>
    <p><b>MWR · Value</b> — มูลค่าพอร์ตเป็นเงิน เทียบเงินที่ใส่ไปสุทธิ และเทียบว่าถ้าเอา<b>เงินก้อนเดียวกัน วันเดียวกัน</b>
      ไปซื้อ QQQ / VOO แทน จะมีมูลค่าเท่าไร</p>
    <p><b>MWR · Profit</b> — <b>กำไรสะสม</b> = มูลค่าพอร์ต − เงินที่ใส่สุทธิ เส้นไม่กระโดดตามการเติมเงิน
      เห็นชัดว่ากำไรจริงเป็นเท่าไร เทียบกับกำไรถ้าใช้เงินเดียวกันซื้อ QQQ / VOO</p>
    <p><b>TWR · Equity curve</b> — เหมือน NAV ต่อหน่วยของกองทุน: เริ่มที่ <b>100</b> วันที่ซื้อครั้งแรก แล้วโตตามผลตอบแทน
      (ตัดผลของการเติม/ถอนเงิน) เปลี่ยน timeframe = ซูมดูเส้นเดิม ไม่เริ่มนับใหม่ · QQQ / VOO ก็เริ่มที่ 100 วันเดียวกัน</p>
    <p><b>TWR · Rebased</b> — ให้ทุกเส้นเริ่มที่ 0% ตอนต้นช่วงที่เลือก ใช้ดูด้วยตาว่าในช่วงนั้นใครชนะ</p>
    <p>ตัวเลขด้านบนกราฟคิดเฉพาะช่วงที่เลือกเสมอ · ช่วงที่ยาวไม่ถึง 1 ปีจะไม่แปลงเป็นต่อปี</p>
  </>,
  thb: <p>มูลค่าทั้งหมดแสดงเป็นบาท: สินทรัพย์ที่ซื้อขายเป็น USD (รวมถึง QQQ / VOO) แปลงเป็นบาทด้วยอัตราแลกเปลี่ยนของแต่ละวัน ผลตอบแทนจึงรวมผลของค่าเงินด้วย</p>,
  maxDD: <p>การร่วงหนักที่สุดจากจุดสูงสุดลงไปจุดต่ำสุด คิดจากดัชนี TWR (ไม่สนการเติม/ถอนเงิน) — บอกว่าเคยต้อง "ทนเห็นพอร์ตติดลบ" หนักสุดแค่ไหน</p>,
  curDD: <p>ตอนนี้อยู่ต่ำกว่าจุดสูงสุดเดิมกี่ % (0% = อยู่ที่ all-time high)</p>,
  vol: <p>ความผันผวนต่อปี = ส่วนเบี่ยงเบนมาตรฐานของผลตอบแทนรายวัน × √252 · ยิ่งสูงยิ่งแกว่งแรง (ดัชนี S&P 500 ปกติอยู่ราว 15–20%)</p>,
  bestWorst: <p>วันที่พอร์ตขึ้น/ลงมากที่สุดในวันเดียว (ผลตอบแทนรายวันแบบ TWR)</p>,
  monthly: <p>ผลตอบแทน TWR รายเดือน สีเขียวยิ่งเข้มยิ่งดี สีแดงยิ่งเข้มยิ่งแย่ · ชี้ที่ช่องเพื่อดูเทียบ QQQ / VOO เดือนเดียวกัน · คอลัมน์ Year คือผลตอบแทนทั้งปี</p>,
  cagr: <>
    <p><b>CAGR</b> = อัตราโตเฉลี่ยต่อปีแบบทบต้น คิดจาก TWR (ตัดผลของการเติม/ถอนเงิน) เทียบกับการถือ QQQ / VOO ช่วงเดียวกัน</p>
    <p>แต่ละแถววัดตั้งแต่จุดเริ่มถึงวันนี้: ตั้งแต่ซื้อครั้งแรก, ตั้งแต่ต้นปีต่าง ๆ และย้อนหลัง 1 / 3 / 5 ปี · แสดงเฉพาะช่วงที่ยาวอย่างน้อย 1 ปี</p>
    <p>คอลัมน์ "vs" คือส่วนต่างเป็น percentage point ต่อปี (บวก = ชนะดัชนี) · ผลตอบแทนรายปีปฏิทินดูได้ที่คอลัมน์ Year ของ Monthly returns</p>
  </>,
  whatIf: <p>สมมติว่าทุกครั้งที่คุณซื้อ/ขาย เอาเงินจำนวนเดียวกัน วันเดียวกัน ไปซื้อ/ขาย QQQ หรือ VOO แทน วันนี้จะมีเงินเท่าไร — เทียบแบบ MWR (รวมจังหวะเงิน)</p>,
};

function PerformanceContent({ P, active }) {
  const money = v => fmtMoney(v, P.base);
  const [guide, setGuide] = useState(false);
  const dd = useMemo(() => drawdowns(P.chart), [P.chart]);
  const timing = P.mine.mwr != null && P.twrAnnual != null ? P.mine.mwr - P.twrAnnual : null;

  const ref = useRef(null);
  useAnime(ref, () => {
    animate("section", { opacity: { from: 0, to: 1 }, y: { from: 16, to: 0 }, duration: 520, ease: "outQuart", delay: stagger(80) });
  }, [P]);

  return (
    <div ref={ref}>
      <div className="perf-bar">
        <span>Since <b>{fmtDate(P.since)}</b> · {P.yearsSpan.toFixed(1)} years · values in {P.base}</span>
        <button type="button" className="guide-btn" onClick={() => setGuide(true)}><Icon.book /> อ่านค่ายังไง?</button>
      </div>

      <section>
        <div className="panel hero-panel">
          <ValueChart chart={P.chart} active={active} base={P.base} />
        </div>
      </section>

      <section>
        <SectionHead title="Overall returns" sub={`since ${fmtDate(P.since)}`} />
        <div className="cards cards-4">
          <Card label="MWR · per year" info={TXT.mwr} infoTitle="MWR · Money-weighted" cls={plClass(P.mine.mwr)}
            value={P.mine.mwr == null ? null : P.mine.mwr * 100} format={pctFmt} delta="your money's growth" />
          <Card label="TWR · cumulative" info={TXT.twr} infoTitle="TWR · Time-weighted" cls={plClass(P.twr - 1)}
            value={(P.twr - 1) * 100} format={pctFmt} delta="strategy only, flows removed" />
          <Card label="TWR · per year" info={TXT.twrAnn} infoTitle="TWR · Annualized" cls={plClass(P.twrAnnual)}
            value={P.twrAnnual == null ? null : P.twrAnnual * 100} format={pctFmt} delta="compare with index returns" />
          <Card label="Timing effect" info={TXT.timing} infoTitle="Timing effect (MWR − TWR)" cls={plClass(timing)}
            value={timing == null ? null : timing * 100} format={v => (v >= 0 ? "+" : "") + v.toFixed(2) + " pp"}
            delta={timing == null ? "" : timing >= 0 ? "timing helped" : "timing hurt"} deltaCls={plClass(timing)} />
        </div>
      </section>

      <section>
        <SectionHead title="Risk" info={<>{TXT.maxDD}{TXT.vol}</>} infoTitle="Risk numbers"
          sub="deposit-neutral (TWR index)" />
        <div className="cards cards-5">
          <Card label="Max drawdown" info={TXT.maxDD} cls={plClass(P.maxDD)} value={P.maxDD * 100} format={pctFmt}
            delta={dd.worst.peak ? `${fmtDate(dd.worst.peak)} → ${fmtDate(dd.worst.trough)}` : ""} />
          <Card label="Current drawdown" info={TXT.curDD} cls={dd.current < 0 ? "neg" : "pos"} value={dd.current * 100}
            format={pctFmt} delta={dd.current < -1e-9 ? "below the all-time high" : "at the all-time high"} />
          <Card label="Volatility · per year" info={TXT.vol} value={P.vol == null ? null : P.vol * 100} format={v => v.toFixed(2) + "%"} />
          <Card label="Best day" info={TXT.bestWorst} cls="pos" value={P.best ? P.best.r * 100 : null} format={pctFmt}
            delta={P.best ? fmtDate(P.best.d) : ""} />
          <Card label="Worst day" info={TXT.bestWorst} cls="neg" value={P.worst ? P.worst.r * 100 : null} format={pctFmt}
            delta={P.worst ? fmtDate(P.worst.d) : ""} />
        </div>
        <div className="panel">
          <div className="mini-head">
            <span>Drawdown from peak</span>
            {dd.worst.peak && <span className="mini-note">
              worst {pct(dd.worst.dd)} · {dd.worst.recovered ? `recovered ${fmtDate(dd.worst.recovered)}` : "not recovered yet"}
            </span>}
          </div>
          <Underwater series={dd.series} active={active} />
        </div>
      </section>

      <section>
        <MonthlyHeatmap chart={P.chart} currentYear={P.currentYear} />
      </section>

      <section>
        <SectionHead title="CAGR vs benchmarks" sub="annualized, time-weighted" info={TXT.cagr} infoTitle="CAGR · Compound annual growth" />
        <CagrTable chart={P.chart} />
      </section>

      <section>
        <SectionHead title="What if: same money into QQQ / VOO?" info={TXT.whatIf} infoTitle="What if" />
        <div className="panel table-wrap">
          <table>
            <thead><tr><th className="left">Portfolio</th><th>Net invested</th><th>Value today</th><th>Profit</th><th>Return</th><th>MWR</th><th>Value vs mine</th></tr></thead>
            <tbody>
              {[P.mine, ...P.bench].map((r, i) => {
                const profit = r.value - P.netInvested;
                const diff = r.value - P.mine.value;
                return (
                  <tr key={r.name} className={i === 0 ? "row-mine" : ""}>
                    <td className="left"><span className="dot" style={{ background: [C.v, C.qqq, C.voo][i] }} /><b className="ticker">{r.name}</b></td>
                    <td>{money(P.netInvested)}</td>
                    <td>{money(r.value)}</td>
                    <td className={plClass(profit)}>{fmtSigned(profit, P.base)}</td>
                    <td className={plClass(profit)}>{fmtPct(P.netInvested ? profit / P.netInvested * 100 : null)}</td>
                    <td className={plClass(r.mwr)}>{r.mwr == null ? "–" : fmtPct(r.mwr * 100) + "/yr"}</td>
                    <td className={i === 0 ? "muted" : plClass(diff)}>{i === 0 ? "—" : fmtSigned(diff, P.base)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {guide && <Drawer title="อ่านหน้า Performance ยังไง" onClose={() => setGuide(false)}>
        <GuideSection title="กราฟ: MWR vs TWR">{TXT.chartModes}</GuideSection>
        <GuideSection title="MWR · Money-weighted">{TXT.mwr}</GuideSection>
        <GuideSection title="TWR · Time-weighted">{TXT.twr}{TXT.twrAnn}</GuideSection>
        <GuideSection title="ดูยังไง?">
          <p>ถ้า <b>MWR สูงกว่า TWR</b> แปลว่าคุณจับจังหวะใส่เงินได้ดี (ใส่เงินก่อนตลาดขึ้น) ถ้าต่ำกว่า แปลว่าจังหวะใส่เงินยังไม่ค่อยดี
            ส่วน TWR ใช้เทียบกับ benchmark ในตาราง "CAGR vs benchmarks" ได้เลย</p>
        </GuideSection>
        <GuideSection title="Risk">{TXT.maxDD}{TXT.curDD}{TXT.vol}{TXT.bestWorst}</GuideSection>
        <GuideSection title="CAGR vs benchmarks">{TXT.cagr}</GuideSection>
        <GuideSection title="Monthly returns">{TXT.monthly}</GuideSection>
        <GuideSection title="What if">{TXT.whatIf}</GuideSection>
        {P.base === "THB" && <GuideSection title="สกุลเงิน">{TXT.thb}</GuideSection>}
        <GuideSection title="เงินปันผล">
          <p>เงินปันผลย้ายไปอยู่หน้า <b>Dividends</b> ในหมวด Income ของ sidebar แล้ว</p>
        </GuideSection>
      </Drawer>}
    </div>
  );
}

const GuideSection = ({ title, children }) => (
  <div className="guide-sec"><h4>{title}</h4>{children}</div>
);

// ---------- CAGR table: annualized TWR over periods of 1 year or more ----------
function cagrPeriods(chart) {
  if (chart.length < 2) return [];
  const first = chart[0].d, last = chart[chart.length - 1].d;
  const yearsAgo = n => { const d = new Date(last); d.setUTCFullYear(d.getUTCFullYear() - n); return d.toISOString().slice(0, 10); };
  const out = [{ key: "all", label: "Since first trade", from: first, start: first }];
  // From 1 Jan of every later year that is at least a year back
  for (let y = +first.slice(0, 4) + 1; `${y}-01-01` <= yearsAgo(1); y++)
    out.push({ key: "y" + y, label: `Since 1 Jan ${y}`, from: `${y}-01-01` });
  // Trailing windows that fit inside the history
  for (const n of [5, 3, 1]) if (yearsAgo(n) >= first) out.push({ key: "t" + n, label: `Last ${n} year${n > 1 ? "s" : ""}`, from: yearsAgo(n) });
  // Years run from the period's start date to today (same as the "TWR · per year" card)
  const now = Date.now();
  const ann = (r, yrs) => (r == null ? null : Math.pow(1 + r, 1 / yrs) - 1);
  return out.map(p => {
    const pts = chart.filter(c => c.d >= p.from);
    const t = rangeTWR(pts);
    if (!t) return null;
    const yrs = (now - new Date(p.from)) / (365.25 * 86400000);
    return { ...p, start: pts[0].d, s: { ...t, yrs, mineAnn: ann(t.mine, yrs), qqqAnn: ann(t.qqq, yrs), vooAnn: ann(t.voo, yrs) } };
  }).filter(p => p && p.s.yrs >= 1).sort((a, b) => b.s.yrs - a.s.yrs);
}

function CagrTable({ chart }) {
  const rows = useMemo(() => cagrPeriods(chart), [chart]);
  if (!rows.length) return <div className="panel empty">CAGR needs at least one year of history.</div>;
  const val = (s, k) => s[k + "Ann"];
  const maxAbs = Math.max(0.0001, ...rows.flatMap(r => ["mine", "qqq", "voo"].map(k => Math.abs(val(r.s, k) ?? 0))));
  const Bar = ({ v }) => v == null ? null : (
    <span className="ybar"><i className={v >= 0 ? "up" : "down"} style={{ width: Math.min(100, Math.abs(v) / maxAbs * 100) + "%" }} /></span>
  );
  return (
    <div className="panel table-wrap">
      <table className="year-table">
        <thead><tr>
          <th className="left">Period</th><th>Years</th><th>My portfolio</th>
          {BENCHMARKS.map(b => <th key={b}>{b}</th>)}
          {BENCHMARKS.map(b => <th key={"d" + b}>vs {b}</th>)}
        </tr></thead>
        <tbody>
          {rows.map(r => {
            const mine = r.s.mineAnn;
            const bv = [r.s.qqqAnn, r.s.vooAnn];
            return (
              <tr key={r.key} className={r.key === "all" ? "row-mine" : ""}>
                <td className="left"><b>{r.label}</b><div className="cagr-from">{fmtDate(r.start)} → today · total {pct(r.s.mine)}</div></td>
                <td className="muted">{r.s.yrs.toFixed(1)}</td>
                <td className={plClass(mine)}><div className="ycell"><Bar v={mine} />{pct(mine)}</div></td>
                {bv.map((v, i) => <td key={i} className={plClass(v)}>{pct(v)}</td>)}
                {bv.map((v, i) => {
                  const d = v == null || mine == null ? null : mine - v;
                  return <td key={"d" + i}>{d == null ? "–" : <span className={"diff-pill " + plClass(d)}>{pp(d)}</span>}</td>;
                })}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

// ---------- Monthly returns heatmap ----------
function MonthlyHeatmap({ chart, currentYear }) {
  const M = useMemo(() => monthlyReturns(chart), [chart]);
  const [subject, setSubjectState] = useState(() => loadPref("perfHeatSubject", "mine"));
  const setSubject = s => { setSubjectState(s); savePref("perfHeatSubject", s); };
  const data = M[subject] || M.mine;
  const years = Object.keys(M.mine).sort().reverse();
  const yearRet = (k, y) => {
    const ms = M[k][y];
    if (!ms) return null;
    return Object.values(ms).reduce((p, r) => p * (1 + r), 1) - 1;
  };
  const cell = r => {
    if (r == null) return {};
    const a = Math.min(1, Math.abs(r) / 0.1) * 0.75 + 0.1;
    return { background: r >= 0 ? `rgba(48,209,88,${a})` : `rgba(255,69,58,${a})` };
  };
  const tip = (e, y, m) => {
    const line = (k, label) => {
      const r = m == null ? yearRet(k, y) : M[k][y]?.[m];
      return `${label}: <b class="${plClass(r)}">${pct(r)}</b>`;
    };
    showTip(e, `<b>${m == null ? y : MONTHS[m] + " " + y}</b><br>${line("mine", "My portfolio")}<br>${line("QQQ", "QQQ")} · ${line("VOO", "VOO")}`);
  };
  const subjects = [["mine", "My portfolio"], ["QQQ", "QQQ"], ["VOO", "VOO"]];
  return (
    <>
      <SectionHead title="Monthly returns" info={TXT.monthly} infoTitle="Monthly returns (TWR)">
        <div className="chart-range seg-sm">
          {subjects.map(([k, l]) => (
            <button key={k} className={"cr-btn" + (subject === k ? " active" : "")} onClick={() => setSubject(k)}>{l}</button>
          ))}
        </div>
      </SectionHead>
      <div className="panel table-wrap">
        <table className="heat-table" onMouseLeave={hideTip}>
          <thead><tr><th className="left">Year</th>{MONTHS.map(m => <th key={m}>{m}</th>)}<th>Year</th></tr></thead>
          <tbody>
            {years.map(y => {
              const yr = yearRet(subject, y);
              return (
                <tr key={y}>
                  <td className="left"><b>{y}</b>{y === currentYear && <span className="pf-tag">YTD</span>}</td>
                  {MONTHS.map((_, m) => {
                    const r = data[y]?.[m];
                    return (
                      <td key={m} className="heat-td">
                        {r == null ? <span className="heat-cell heat-empty" /> : (
                          <span className="heat-cell" style={cell(r)} onMouseMove={e => tip(e, y, m)}>{(r * 100).toFixed(1)}</span>
                        )}
                      </td>
                    );
                  })}
                  <td className={"heat-year " + plClass(yr)} onMouseMove={e => tip(e, y, null)}>{pct(yr)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </>
  );
}

// ---------- Underwater (drawdown) chart ----------
function Underwater({ series, active }) {
  const UW = 860, UH = 130, l = 48, r = 10, t = 8, b = 22;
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
    return { X, Y, pts, area, grid, ticks };
  }, [series]);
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

// ---------- Value chart: MWR (money) or TWR (% growth) ----------
const W = 860, H = 320, padL = 66, padR = 14, padT = 16, padB = 28;
const TWR_SERIES = [
  { key: "qqq", color: C.qqq, w: 1.5, label: "QQQ" },
  { key: "voo", color: C.voo, w: 1.5, label: "VOO" },
  { key: "v", color: C.v, w: 2.5, label: "My portfolio", main: true },
];
const VIEWS = {
  value: {
    series: [
      { key: "inv", color: C.inv, w: 2, dash: "4 3", label: "Net invested" },
      { key: "qqq", color: C.qqq, w: 1.5, label: "QQQ · same flows" },
      { key: "voo", color: C.voo, w: 1.5, label: "VOO · same flows" },
      { key: "v", color: C.v, w: 2.5, label: "My portfolio", main: true },
    ],
  },
  profit: {
    series: [
      { key: "qqq", color: C.qqq, w: 1.5, label: "QQQ profit · same flows" },
      { key: "voo", color: C.voo, w: 1.5, label: "VOO profit · same flows" },
      { key: "v", color: C.v, w: 2.5, label: "My profit", main: true },
    ],
  },
  equity: { series: TWR_SERIES },
  rebased: { series: TWR_SERIES },
};
const LEGEND_ORDER = ["v", "inv", "qqq", "voo"];

function niceScale(min, max, n = 4) {
  const span = max - min || Math.abs(max) || 1;
  const raw = span / n, mag = 10 ** Math.floor(Math.log10(raw)), e = raw / mag;
  const step = (e >= 7.5 ? 10 : e >= 3.5 ? 5 : e >= 1.5 ? 2 : 1) * mag;
  const lo = Math.floor(min / step) * step, hi = Math.ceil(max / step) * step;
  const ticks = [];
  for (let v = lo; v <= hi + step / 2; v += step) ticks.push(+v.toFixed(10));
  return { lo, hi, ticks };
}

function ValueChart({ chart: full, active, base }) {
  const money = v => fmtMoney(v, base);
  const [mode, setModeState] = useState(() => (loadPref("perfChartMode", "mwr") === "twr" ? "twr" : "mwr"));
  const setMode = m => { setModeState(m); savePref("perfChartMode", m); setHover(null); };
  const [range, setRangeState] = useState(() => loadPref("chartRange", "all"));
  const setRange = r => { setRangeState(r); savePref("chartRange", r); setHover(null); };
  const [hidden, setHidden] = useState(() => new Set(loadPref("perfHiddenSeries", [])));
  const toggle = k => setHidden(h => {
    const n = new Set(h);
    n.has(k) ? n.delete(k) : n.add(k);
    savePref("perfHiddenSeries", [...n]);
    return n;
  });
  const [hover, setHover] = useState(null);

  const chart = useMemo(() => filterChart(full, String(range)), [full, range]);
  const prev = useMemo(() => {
    const i = full.indexOf(chart[0]);
    return i > 0 ? full[i - 1] : null;
  }, [full, chart]);

  // Sub-view: MWR → value | profit, TWR → equity curve (100 at the first trade) | rebased (0% at range start)
  const [mwrView, setMwrViewState] = useState(() => (loadPref("perfMwrView", "value") === "profit" ? "profit" : "value"));
  const setMwrView = v => { setMwrViewState(v); savePref("perfMwrView", v); setHover(null); };
  const [twrView, setTwrViewState] = useState(() => (loadPref("perfTwrView", "equity") === "rebased" ? "rebased" : "equity"));
  const setTwrView = v => { setTwrViewState(v); savePref("perfTwrView", v); setHover(null); };
  const view = mode === "mwr" ? (mwrView === "profit" ? "profit" : "value") : (twrView === "rebased" ? "rebased" : "equity");

  // Values per series for the current view
  const rows = useMemo(() => {
    if (view === "value") return chart.map(p => ({ d: p.d, v: p.v, inv: p.inv, qqq: p.qqq, voo: p.voo, raw: p }));
    if (view === "profit") return chart.map(p => ({ d: p.d, raw: p, v: p.v - p.inv, qqq: p.qqq - p.inv, voo: p.voo - p.inv }));
    // equity: one curve from inception (zooming never restarts it); rebased: 0% at the range start
    const a = view === "equity" ? { tp: 1, qqqPp: full[0].qqqPp, vooPp: full[0].vooPp } : chart[0];
    const k = view === "equity" ? 100 : 1, off = view === "equity" ? 0 : 1;
    return chart.map(p => ({
      d: p.d, raw: p,
      v: a.tp > 0 ? p.twr / a.tp * k - off : 0,
      qqq: a.qqqPp > 0 ? p.qqqP / a.qqqPp * k - off : 0,
      voo: a.vooPp > 0 ? p.vooP / a.vooPp * k - off : 0,
    }));
  }, [chart, full, view]);

  const series = VIEWS[view].series;
  const shown = series.filter(s => !hidden.has(s.key) || s.main);
  const stats = useMemo(() => (mode === "mwr" ? rangeMWR(chart, prev) : rangeTWR(chart)), [chart, prev, mode]);
  const refLine = view === "profit" || view === "rebased" ? 0 : view === "equity" ? 100 : null;

  const geo = useMemo(() => {
    const n = rows.length;
    if (n < 2) return null;
    const vals = rows.flatMap(r => shown.map(s => r[s.key]));
    let min = Math.min(...vals), max = Math.max(...vals);
    // Fit the axis to what is visible; keep the zero line in sight where it means something
    if (refLine === 0) { min = Math.min(min, 0); max = Math.max(max, 0); }
    const pad = (max - min) * 0.08 || Math.abs(max) * 0.05 || 1;
    const sc = niceScale(view === "value" ? Math.max(0, min - pad) : min - pad, max + pad);
    const X = i => padL + (W - padL - padR) * i / (n - 1);
    const Y = v => padT + (H - padT - padB) * (1 - (v - sc.lo) / (sc.hi - sc.lo));
    const lines = Object.fromEntries(shown.map(s => [s.key, rows.map((r, i) => X(i).toFixed(1) + "," + Y(r[s.key]).toFixed(1)).join(" ")]));
    const y0 = Y(refLine === 0 ? 0 : sc.lo);
    const area = `${X(0).toFixed(1)},${y0.toFixed(1)} ${lines.v} ${X(n - 1).toFixed(1)},${y0.toFixed(1)}`;
    const tickCount = Math.min(6, n);
    const ticks = Array.from({ length: tickCount }, (_, t) => {
      const i = Math.round(t * (n - 1) / (tickCount - 1));
      return { x: X(i), label: fmtDate(rows[i].d), anchor: t === 0 ? "start" : t === tickCount - 1 ? "end" : "middle" };
    });
    const grid = sc.ticks.map(v => ({ v, y: Y(v) }));
    const step = sc.ticks.length > 1 ? sc.ticks[1] - sc.ticks[0] : 1;
    return { X, Y, grid, ticks, lines, area, y0, step };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, view, hidden]);

  const ref = useRef(null);
  useAnime(ref, () => {
    const drawables = svg.createDrawable(".chart-line");
    animate(drawables, { draw: ["0 0", "0 1"], duration: 1300, ease: "inOutQuart", delay: stagger(110) });
    animate(".chart-dashed", { opacity: { from: 0, to: 1 }, duration: 900, ease: "outQuad" });
    animate(".chart-area", { opacity: { from: 0, to: 1 }, duration: 900, delay: 600, ease: "outQuad" });
  }, [chart, view], active && !!geo);

  const yFirst = +full[0].d.slice(0, 4), yLast = +full[full.length - 1].d.slice(0, 4);
  const yearOpts = [];
  for (let y = yLast; y >= yFirst; y--) yearOpts.push(y);

  const fmtVal = v => view === "value" ? money(v)
    : view === "profit" ? fmtSigned(v, base)
    : view === "rebased" ? pct(v)
    : `${v.toFixed(1)} <span class="${plClass(v - 100)}">(${pct(v / 100 - 1)})</span>`;
  const fmtAxis = v => view === "value" || view === "profit" ? fmtCompact(v, base)
    : view === "rebased" ? (v > 0 ? "+" : "") + +(v * 100).toFixed(geo && geo.step < 0.01 ? 1 : 0) + "%"
    : String(+v.toFixed(geo && geo.step < 1 ? 1 : 0));
  const onMove = e => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = (e.clientX - rect.left) / rect.width * W;
    let i = Math.round((x - padL) / (W - padL - padR) * (rows.length - 1));
    i = Math.max(0, Math.min(rows.length - 1, i));
    setHover(i);
    const r = rows[i];
    const lines = LEGEND_ORDER.map(k => shown.find(s => s.key === k)).filter(Boolean)
      .map(s => `<span style="color:${s.color === C.inv ? "inherit" : s.color}">●</span> ${s.label}: <b>${fmtVal(r[s.key])}</b>`);
    if (view === "value") {
      const pl = r.v - r.inv;
      lines.push(`<span class="${plClass(pl)}">Profit vs invested: ${fmtSigned(pl, base)}</span>`);
    } else if (view === "profit") {
      lines.push(`<span class="muted">Net invested: ${money(r.raw.inv)}</span>`);
    } else if (!hidden.has("qqq")) {
      const d = view === "equity" ? (r.v - r.qqq) / 100 : r.v - r.qqq;
      lines.push(`<span class="${plClass(d)}">vs QQQ${view === "equity" ? " since first trade" : ""}: ${pp(d)}</span>`);
    }
    showTip(e, `<b>${fmtDate(r.d)}</b><br>${lines.join("<br>")}`);
  };
  const subViews = mode === "mwr"
    ? { value: mwrView, set: setMwrView, opts: [["value", "Value"], ["profit", "Profit"]] }
    : { value: twrView, set: setTwrView, opts: [["equity", "Equity curve"], ["rebased", "Rebased"]] };

  const rangeBtns = [["all", "All"], ["ytd", "YTD"], ["1y", "1Y"], ["6m", "6M"], ["3m", "3M"]];
  const rangeLabel = chart.length ? `${fmtDate(chart[0].d)} – ${fmtDate(chart[chart.length - 1].d)}` : "";

  return (
    <>
      <div className="hero-top">
        <div className="sec-title">
          <h2>Portfolio value over time</h2>
          <InfoTip title="MWR หรือ TWR?" width={360}>{TXT.chartModes}{base === "THB" && TXT.thb}</InfoTip>
          <button type="button" className="png-btn" title="Download this chart as PNG" aria-label="Download chart as PNG"
            onClick={() => {
              const el = document.getElementById("valueChart");
              if (!el) return;
              exportSvgPng({
                svg: el, filename: `portfolio-value-${today()}.png`, width: 1000,
                title: "Portfolio value over time",
                subtitle: `${rangeLabel} · ${mode === "mwr" ? "Money-weighted" : "Time-weighted"} · ${subViews.opts.find(o => o[0] === subViews.value)?.[1]} · ${base}`,
                legend: LEGEND_ORDER.map(k => shown.find(x => x.key === k)).filter(Boolean)
                  .map(x => ({ color: x.color === C.inv ? "rgba(235,235,245,.6)" : x.color, label: x.label, value: fmtVal(rows[rows.length - 1][x.key]).replace(/<[^>]+>/g, "") })),
              });
            }}><Icon.download /> PNG</button>
        </div>
        <div className="mode-switch" role="tablist" aria-label="Return method">
          {[["mwr", "MWR", "Money-weighted"], ["twr", "TWR", "Time-weighted"]].map(([k, l, s]) => (
            <button key={k} role="tab" aria-selected={mode === k} className={"mode-btn" + (mode === k ? " active" : "")} onClick={() => setMode(k)}>
              <b>{l}</b><span>{s}</span>
            </button>
          ))}
        </div>
      </div>

      <div className="hero-sub">
        <div className="chart-range">
          {rangeBtns.map(([k, l]) => (
            <button key={k} className={"cr-btn" + (range === k ? " active" : "")} onClick={() => setRange(k)}>{l}</button>
          ))}
          <Select value={String(range).startsWith("y:") ? String(range).slice(2) : ""} placeholder="Year…" ariaLabel="Year"
            className={String(range).startsWith("y:") ? "active" : ""} menuWidth={90}
            onChange={v => setRange("y:" + v)} options={yearOpts.map(String)} />
        </div>
        <span className="range-label">{rangeLabel}</span>
        <div className="chart-range seg-sm sub-view" role="tablist" aria-label="Chart view">
          {subViews.opts.map(([k, l]) => (
            <button key={k} role="tab" aria-selected={subViews.value === k}
              className={"cr-btn" + (subViews.value === k ? " active" : "")} onClick={() => subViews.set(k)}>{l}</button>
          ))}
        </div>
      </div>

      {stats && <StatStrip mode={mode} s={stats} money={money} base={base} />}

      <div id="chartBox" ref={ref}>
        {geo && (
          <svg id="valueChart" viewBox={`0 0 ${W} ${H}`} className="chart-svg"
            onMouseMove={onMove} onMouseLeave={() => { setHover(null); hideTip(); }}>
            <defs>
              <linearGradient id="areaGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={C.v} stopOpacity=".28" />
                <stop offset="100%" stopColor={C.v} stopOpacity="0" />
              </linearGradient>
            </defs>
            {geo.grid.map((g, i) => (
              <g key={i}>
                <line x1={padL} y1={g.y} x2={W - padR} y2={g.y}
                  stroke={refLine != null && Math.abs(g.v - refLine) < 1e-9 ? "rgba(235,235,245,.35)" : C.grid} />
                <text x={padL - 8} y={g.y + 4} textAnchor="end" className="axis-text">{fmtAxis(g.v)}</text>
              </g>
            ))}
            {geo.ticks.map((t, i) => (
              <g key={i}>
                <line x1={t.x} y1={H - padB} x2={t.x} y2={H - padB + 4} stroke={C.grid} />
                <text x={t.x} y={H - 8} textAnchor={t.anchor} className="axis-text">{t.label}</text>
              </g>
            ))}
            <polygon className="chart-area" points={geo.area} fill="url(#areaGrad)" />
            {shown.map(s => (
              <polyline key={view + s.key} className={s.dash ? "chart-dashed" : "chart-line"} fill="none" stroke={s.color}
                strokeWidth={s.w} strokeDasharray={s.dash} strokeLinejoin="round" strokeLinecap="round" points={geo.lines[s.key]} />
            ))}
            {hover != null && (
              <g>
                <line x1={geo.X(hover)} x2={geo.X(hover)} y1={padT} y2={H - padB} stroke={C.cursor} strokeWidth="1" />
                {shown.map(s => (
                  <circle key={s.key} cx={geo.X(hover)} cy={geo.Y(rows[hover][s.key])} r="4" fill={s.color}
                    stroke={C.dotStroke} strokeWidth="2" />
                ))}
              </g>
            )}
          </svg>
        )}
      </div>
      <div className="chart-legend">
        {LEGEND_ORDER.map(k => {
          const s = series.find(x => x.key === k);
          if (!s) return null;
          const off = hidden.has(k) && !s.main;
          return (
            <button key={k} type="button" className={"lg-chip" + (off ? " off" : "") + (s.main ? " lg-main" : "")}
              onClick={() => !s.main && toggle(k)} title={s.main ? undefined : off ? "Show" : "Hide"}>
              <i style={{ background: s.color }} />{s.label}
            </button>
          );
        })}
      </div>
    </>
  );
}

// Headline numbers for the selected range
function StatStrip({ mode, s, money, base }) {
  const short = s.yrs < 1;
  const items = mode === "mwr" ? [
    { label: "Value", value: money(s.mine.end), sub: s.added ? `${fmtSigned(s.added, base)} added` : "no new money", big: true },
    { label: "Profit", value: fmtSigned(s.mine.profit, base), cls: plClass(s.mine.profit),
      sub: s.mine.start > 0 ? `from ${money(s.mine.start)} start` : "since first trade" },
    { label: short ? "MWR · period" : "MWR · per year", value: pct(short ? s.mine.period : s.mine.rate),
      cls: plClass(s.mine.rate), sub: short ? "< 1 year, not annualized" : `${pct(s.mine.period)} total` },
    ...["qqq", "voo"].map(k => {
      const d = s.mine.profit - s[k].profit;
      return { label: `vs ${k.toUpperCase()}`, value: fmtSigned(d, base), cls: plClass(d),
        sub: d >= 0 ? "more profit, same flows" : "less profit, same flows" };
    }),
  ] : [
    { label: "My TWR", value: pct(s.mine), cls: plClass(s.mine), big: true,
      sub: s.mineAnn != null ? `${pct(s.mineAnn)} per year` : "not annualized (< 1 year)" },
    { label: "QQQ", value: pct(s.qqq), cls: plClass(s.qqq), sub: s.qqqAnn != null ? `${pct(s.qqqAnn)} per year` : "buy & hold" },
    { label: "VOO", value: pct(s.voo), cls: plClass(s.voo), sub: s.vooAnn != null ? `${pct(s.vooAnn)} per year` : "buy & hold" },
    ...[["qqq", "QQQ"], ["voo", "VOO"]].map(([k, n]) => {
      const d = s.mine != null && s[k] != null ? s.mine - s[k] : null;
      return { label: `vs ${n}`, value: pp(d), cls: plClass(d), sub: d == null ? "" : d >= 0 ? "ahead of the index" : "behind the index" };
    }),
  ];
  return (
    <div className="stat-strip">
      {items.map(it => (
        <div key={it.label} className={"stat" + (it.big ? " big" : "")}>
          <div className="stat-label">{it.label}</div>
          <div className={"stat-value " + (it.cls || "")}>{it.value}</div>
          {it.sub && <div className="stat-sub">{it.sub}</div>}
        </div>
      ))}
    </div>
  );
}
