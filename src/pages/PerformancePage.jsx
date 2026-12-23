import { useMemo, useRef, useState } from "react";
import { animate, stagger, svg } from "animejs";
import { fmtPct, plClass, fmtSigned, fmtMoney, CHART_COLORS as C, loadPref, savePref } from "../lib/portfolio.js";
import { ccySym } from "../lib/assets.js";
import { BENCHMARKS, filterChart, rangeMWR, rangeTWR, monthlyReturns, dailyReturns, streakStats } from "../lib/performance.js";
import { useAnime } from "../hooks/anime.js";
import { Card, Icon, InfoTip, SectionHead, ViewTabs, Drawer, showTip, hideTip } from "../components/common.jsx";
import SeriesShape, { SideLine } from "../components/SeriesShape.jsx";
import { useChartStyle } from "../lib/chartStyle.js";
import Attribution from "../components/Attribution.jsx";
import Select from "../components/Select.jsx";
import StreakSprite, { streakSprite } from "../components/StreakSprite.jsx";
import { exportSvgPng, today } from "../lib/exportImage.js";

const pctFmt = v => fmtPct(v);
export const pct = r => (r == null || !isFinite(r) ? "–" : fmtPct(r * 100));
const pp = r => (r == null || !isFinite(r) ? "–" : (r >= 0 ? "+" : "") + (r * 100).toFixed(2) + " pp");
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export const fmtDate = d => { const [y, m, dd] = d.split("-"); return `${+dd} ${MONTHS[+m - 1]} ${y}`; };
const fmtCompact = (v, base) => {
  const a = Math.abs(v), s = (v < 0 ? "-" : "") + ccySym(base);
  if (a >= 1e6) return s + (a / 1e6).toFixed(a >= 1e7 ? 1 : 2).replace(/\.?0+$/, "") + "M";
  if (a >= 1e3) return s + (a / 1e3).toFixed(a >= 1e4 ? 0 : 1).replace(/\.0$/, "") + "k";
  return s + Math.round(a);
};

export default function PerformancePage({ active, perf, streakStyle, onStyle }) {
  return <PerfGate perf={perf}>{P => <PerformanceContent P={P} active={active} streakStyle={streakStyle} onStyle={onStyle} />}</PerfGate>;
}

/** Loading / empty / error states shared by every page built on the price history (Performance, Risk). */
export function PerfGate({ perf, children }) {
  if (perf?.status === "empty")
    return <div className="empty">No transactions in this portfolio yet — add some on the Activity page.</div>;
  if (!perf || perf.status === "loading")
    return <div className="empty"><span className="spinner" /> Loading historical prices… (first run fetches a few years of data)</div>;
  if (perf.status === "error")
    return <div className="empty">Could not compute performance: {perf.error}.<br />
      The server must be running (npm run dev) with internet access to Yahoo Finance / Finnomena.
      Check that every ticker is valid (crypto: BTC, ETH… · Thai funds: the fund code, e.g. K-USA-A(A) · Thai stocks: PTT.BK).</div>;
  return children(perf.data);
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
  monthly: <p>ผลตอบแทน TWR รายเดือน สีเขียวยิ่งเข้มยิ่งดี สีแดงยิ่งเข้มยิ่งแย่ · ชี้ที่ช่องเพื่อดูเทียบ QQQ / VOO เดือนเดียวกัน · คอลัมน์ Year คือผลตอบแทนทั้งปี</p>,
  cagr: <>
    <p><b>CAGR</b> = อัตราโตเฉลี่ยต่อปีแบบทบต้น คิดจาก TWR (ตัดผลของการเติม/ถอนเงิน) เทียบกับการถือ QQQ / VOO ช่วงเดียวกัน</p>
    <p>แต่ละแถววัดตั้งแต่จุดเริ่มถึงวันนี้: ตั้งแต่ซื้อครั้งแรก, ตั้งแต่ต้นปีต่าง ๆ และย้อนหลัง 1 / 3 / 5 ปี · แสดงเฉพาะช่วงที่ยาวอย่างน้อย 1 ปี</p>
    <p>คอลัมน์ "vs" คือส่วนต่างเป็น percentage point ต่อปี (บวก = ชนะดัชนี) · ผลตอบแทนแยกแต่ละปีปฏิทินดูได้ที่ตาราง Yearly returns</p>
  </>,
  yearly: <>
    <p>ผลตอบแทน <b>TWR ของแต่ละปีปฏิทิน</b> (1 ม.ค. – 31 ธ.ค. ตัดผลของการเติม/ถอนเงิน) เทียบกับการถือ QQQ / VOO ในปีเดียวกัน</p>
    <p>ปีแรกนับจากวันที่ซื้อครั้งแรก และปีปัจจุบันนับถึงวันนี้ (YTD) — ดัชนีนับช่วงเดียวกัน ไม่ได้แปลงเป็นต่อปี</p>
    <p>คอลัมน์ "vs" คือส่วนต่างเป็น percentage point (บวก = ปีนั้นชนะดัชนี)</p>
  </>,
  streak: <>
    <p>จำนวน<b>วันทำการติดต่อกัน</b>ที่พอร์ตปิด<span className="pos">บวก</span>หรือ<span className="neg">ลบ</span> นับถึงวันล่าสุดที่มีราคา</p>
    <p>คิดจากผลตอบแทนรายวันแบบ TWR การเติม/ถอนเงินจึงไม่ทำให้ streak เปลี่ยน · วันที่พอร์ตไม่ขยับ (0.00%) ไม่นับเพิ่มและไม่ตัด streak</p>
    <p>รูปมี 7 level: ติดกันเพิ่ม 1 วันขยับไป 1 level และตั้งแต่ 7 วันขึ้นไปใช้รูปสุดท้าย · เปลี่ยนชุดรูปได้ที่ <b>Settings</b></p>
    <p>นับตามวันทำการของตลาดสหรัฐฯ: ราคาที่ขยับช่วงเสาร์–อาทิตย์ (เช่น คริปโต) รวมอยู่ในวันทำการถัดไป · ถ้าตลาดยังไม่ปิด วันล่าสุดยังเปลี่ยนได้</p>
  </>,
  whatIf: <p>สมมติว่าทุกครั้งที่คุณซื้อ/ขาย เอาเงินจำนวนเดียวกัน วันเดียวกัน ไปซื้อ/ขาย QQQ หรือ VOO แทน วันนี้จะมีเงินเท่าไร — เทียบแบบ MWR (รวมจังหวะเงิน)</p>,
};

function PerformanceContent({ P, active, streakStyle, onStyle }) {
  const money = v => fmtMoney(v, P.base);
  const [guide, setGuide] = useState(false);
  const [view, setViewState] = useState(() => (loadPref("perfView", "mine") === "vs" ? "vs" : "mine"));
  const setView = v => { setViewState(v); savePref("perfView", v); };
  const timing = P.mine.mwr != null && P.twrAnnual != null ? P.mine.mwr - P.twrAnnual : null;

  const ref = useRef(null);
  useAnime(ref, () => {
    animate("section", { opacity: { from: 0, to: 1 }, y: { from: 16, to: 0 }, duration: 520, ease: "outQuart", delay: stagger(80) });
  }, [P, view]);

  return (
    <div ref={ref}>
      <div className="perf-bar">
        <span>Since <b>{fmtDate(P.since)}</b> · {P.yearsSpan.toFixed(1)} years · values in {P.base}</span>
        <button type="button" className="guide-btn" onClick={() => setGuide(true)}><Icon.book /> อ่านค่ายังไง?</button>
      </div>

      <div className="page-tools">
        <ViewTabs value={view} onChange={setView} label="Performance view" />
      </div>

      {view === "mine" ? <>
        <StreakPanel chart={P.chart} base={P.base} style={streakStyle} onStyle={onStyle} />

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
          <Attribution P={P} fmtDate={fmtDate} />
        </section>

        <section>
          <MonthlyHeatmap chart={P.chart} currentYear={P.currentYear} />
        </section>
      </> : <>
        <section>
          <SectionHead title="Yearly returns" sub="calendar years, time-weighted (TWR)" info={TXT.yearly} infoTitle="Yearly returns (TWR)" />
          <YearlyTable P={P} />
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
      </>}

      {guide && <Drawer title="อ่านหน้า Performance ยังไง" onClose={() => setGuide(false)}>
        <GuideSection title="กราฟ: MWR vs TWR">{TXT.chartModes}</GuideSection>
        <GuideSection title="MWR · Money-weighted">{TXT.mwr}</GuideSection>
        <GuideSection title="TWR · Time-weighted">{TXT.twr}{TXT.twrAnn}</GuideSection>
        <GuideSection title="ดูยังไง?">
          <p>ถ้า <b>MWR สูงกว่า TWR</b> แปลว่าคุณจับจังหวะใส่เงินได้ดี (ใส่เงินก่อนตลาดขึ้น) ถ้าต่ำกว่า แปลว่าจังหวะใส่เงินยังไม่ค่อยดี
            ส่วน TWR ใช้เทียบกับ benchmark ในตาราง "CAGR vs benchmarks" (หน้าย่อย <b>Vs VOO / QQQ</b>) ได้เลย</p>
        </GuideSection>
        <GuideSection title="Risk">
          <p>Drawdown, volatility, Sharpe / Sortino / Calmar, Beta และ Alpha ย้ายไปอยู่หน้า <b>Risk</b> แล้ว</p>
        </GuideSection>
        <GuideSection title="Streak">{TXT.streak}</GuideSection>
        <GuideSection title="Yearly returns">{TXT.yearly}</GuideSection>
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

// ---------- Streak: consecutive up / down days, Duolingo style ----------
const nDays = n => `${n} day${n === 1 ? "" : "s"}`;
const weekday = d => ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][new Date(d).getUTCDay()];
const runDates = s => (s.days === 1 ? fmtDate(s.to) : `${fmtDate(s.from)} – ${fmtDate(s.to)}`);

function StreakPanel({ chart, base, style, onStyle }) {
  const rets = useMemo(() => dailyReturns(chart).slice(1), [chart]); // the first point has no previous close
  const { current: cur, up, down, days } = useMemo(() => streakStats(rets), [rets]);
  const ref = useRef(null);
  useAnime(ref, () => {
    animate(".streak-icon", { scale: { from: 0.4, to: 1 }, duration: 700, ease: "outBack(2)" });
    animate(".streak-day i", { scale: { from: 0, to: 1 }, duration: 420, delay: stagger(55, { start: 180 }), ease: "outBack(1.8)" });
  }, [rets], !!cur);
  if (!cur) return null;

  const rising = cur.dir > 0, best = rising ? up : down;
  const left = best.days - cur.days;
  const note = left > 0
    ? `${nDays(left)} short of the longest ${rising ? "up" : "down"} streak`
    : `the longest ${rising ? "up" : "down"} streak so far`;
  return (
    <section ref={ref}>
      <SectionHead title="Streak" sub={`as of ${fmtDate(rets[rets.length - 1].d)} · ${base}`} info={TXT.streak} infoTitle="Streak · ขึ้น/ลงติดต่อกัน">
        <button type="button" className="guide-btn" onClick={onStyle}>Change style</button>
      </SectionHead>
      <div className={"panel streak " + (rising ? "streak-up" : "streak-down")}>
        <div className="streak-main">
          <StreakSprite sprite={streakSprite(style, cur.dir, cur.days)} className="streak-icon" />
          <div>
            <div className="streak-count"><b>{cur.days}</b> {cur.days === 1 ? "day" : "days"} {rising ? "up" : "down"}{cur.days > 1 && " in a row"}</div>
            <div className="streak-note"><span className={plClass(cur.ret)}>{pct(cur.ret)}</span> · {note}</div>
          </div>
        </div>
        <div className="streak-week" onMouseLeave={hideTip}>
          {days.slice(-7).map(({ d, r, dir, n }) => (
              <div key={d} className={"streak-day" + (d >= cur.from ? " on" : "")} aria-label={`${fmtDate(d)}: ${pct(r)}`}
                onMouseMove={e => showTip(e, `<b>${weekday(d)} ${fmtDate(d)}</b><br><b class="${plClass(dir)}">${pct(r)}</b>`)}>
                <span>{weekday(d)}</span>
                <i>{dir ? <StreakSprite fit sprite={streakSprite(style, dir, n)} /> : "–"}</i>
              </div>
          ))}
        </div>
        <div className="streak-records">
          {[["Longest up", up], ["Longest down", down]].map(([label, s]) => (
            <div key={label}>
              <span>{label}</span>
              <b>{s ? nDays(s.days) : "–"}{s && <em className={plClass(s.ret)}>{pct(s.ret)}</em>}</b>
              <small>{s ? runDates(s) : "none yet"}</small>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

// Cells shared by the yearly and CAGR tables
const Bar = ({ v, max }) => v == null ? null : (
  <span className="ybar"><i className={v >= 0 ? "up" : "down"} style={{ width: Math.min(100, Math.abs(v) / max * 100) + "%" }} /></span>
);
const DiffPill = ({ mine, v }) => {
  const d = v == null || mine == null ? null : mine - v;
  return d == null ? "–" : <span className={"diff-pill " + plClass(d)}>{pp(d)}</span>;
};

// ---------- Yearly table: TWR of each calendar year, newest first ----------
function YearlyTable({ P }) {
  const ret = f => (f == null ? null : f - 1);
  const rows = Object.keys(P.yearTWR).sort().reverse().map(y => ({
    y, mine: ret(P.yearTWR[y]), bench: BENCHMARKS.map(b => ret(P.etfYearTWR[b][y])),
  }));
  if (!rows.length) return <div className="panel empty">No returns yet.</div>;
  const maxAbs = Math.max(0.0001, ...rows.flatMap(r => [r.mine, ...r.bench].map(v => Math.abs(v ?? 0))));
  const firstYear = P.since.slice(0, 4);
  return (
    <div className="panel table-wrap">
      <table className="year-table">
        <thead><tr>
          <th className="left">Year</th><th>My portfolio</th>
          {BENCHMARKS.map(b => <th key={b}>{b}</th>)}
          {BENCHMARKS.map(b => <th key={"d" + b}>vs {b}</th>)}
        </tr></thead>
        <tbody>
          {rows.map(({ y, mine, bench }) => (
            <tr key={y}>
              <td className="left"><b>{y}</b>{y === P.currentYear && <span className="pf-tag">YTD</span>}
                {y === firstYear && <div className="cagr-from">from {fmtDate(P.since)}</div>}</td>
              <td className={plClass(mine)}><div className="ycell"><Bar v={mine} max={maxAbs} />{pct(mine)}</div></td>
              {bench.map((v, i) => <td key={i} className={plClass(v)}>{pct(v)}</td>)}
              {bench.map((v, i) => <td key={"d" + i}><DiffPill mine={mine} v={v} /></td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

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
                <td className={plClass(mine)}><div className="ycell"><Bar v={mine} max={maxAbs} />{pct(mine)}</div></td>
                {bv.map((v, i) => <td key={i} className={plClass(v)}>{pct(v)}</td>)}
                {bv.map((v, i) => <td key={"d" + i}><DiffPill mine={mine} v={v} /></td>)}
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
    return { background: `color-mix(in srgb, var(${r >= 0 ? "--green" : "--red"}) calc(${(a * 100).toFixed(1)}% * var(--heat)), transparent)` };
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
  const lineStyle = useChartStyle();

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
    const lines = Object.fromEntries(shown.map(s => [s.key, rows.map((r, i) => [X(i), Y(r[s.key])])]));
    const y0 = Y(refLine === 0 ? 0 : sc.lo);
    const tickCount = Math.min(6, n);
    const ticks = Array.from({ length: tickCount }, (_, t) => {
      const i = Math.round(t * (n - 1) / (tickCount - 1));
      return { x: X(i), label: fmtDate(rows[i].d), anchor: t === 0 ? "start" : t === tickCount - 1 ? "end" : "middle" };
    });
    const grid = sc.ticks.map(v => ({ v, y: Y(v) }));
    const step = sc.ticks.length > 1 ? sc.ticks[1] - sc.ticks[0] : 1;
    return { X, Y, grid, ticks, lines, y0, step };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, view, hidden]);

  const ref = useRef(null);
  useAnime(ref, () => {
    const drawables = svg.createDrawable(".chart-line"); // none when the main line is pixels and the others are hidden
    if (drawables.length) animate(drawables, { draw: ["0 0", "0 1"], duration: 1300, ease: "inOutQuart", delay: stagger(110) });
    animate(".chart-dashed", { opacity: { from: 0, to: 1 }, duration: 900, ease: "outQuad" });
    animate(".chart-area", { opacity: { from: 0, to: 1 }, duration: 900, delay: 600, ease: "outQuad" });
  }, [chart, view, lineStyle], active && !!geo);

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
                  .map(x => ({ color: x.color === C.inv ? "var(--muted)" : x.color, label: x.label, value: fmtVal(rows[rows.length - 1][x.key]).replace(/<[^>]+>/g, "") })),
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
            {geo.grid.map((g, i) => (
              <g key={i}>
                <line x1={padL} y1={g.y} x2={W - padR} y2={g.y}
                  stroke={refLine != null && Math.abs(g.v - refLine) < 1e-9 ? "rgba(var(--label),.35)" : C.grid} />
                <text x={padL - 8} y={g.y + 4} textAnchor="end" className="axis-text">{fmtAxis(g.v)}</text>
              </g>
            ))}
            {geo.ticks.map((t, i) => (
              <g key={i}>
                <line x1={t.x} y1={H - padB} x2={t.x} y2={H - padB + 4} stroke={C.grid} />
                <text x={t.x} y={H - 8} textAnchor={t.anchor} className="axis-text">{t.label}</text>
              </g>
            ))}
            <SeriesShape part="back" styleId={lineStyle} pts={geo.lines.v} y0={geo.y0} color={C.v} />
            {/* Pixel: the others go on top, where their small squares don't hide the big ones */}
            {lineStyle === "pixel" && <SeriesShape part="front" styleId={lineStyle} pts={geo.lines.v} y0={geo.y0} color={C.v} />}
            {shown.filter(s => !s.main).map(s => (
              <SideLine key={view + s.key} styleId={lineStyle} pts={geo.lines[s.key]} y0={geo.y0} color={s.color} width={s.w} dash={s.dash} />
            ))}
            {lineStyle !== "pixel" && <SeriesShape part="front" styleId={lineStyle} pts={geo.lines.v} y0={geo.y0} color={C.v} />}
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
