import { useMemo, useState } from "react";
import { fmtSigned, fmtPct, plClass, loadPref, savePref } from "../lib/portfolio.js";
import { attribution, filterChart } from "../lib/performance.js";
import { Hint, SectionHead } from "./common.jsx";
import Select from "./Select.jsx";

const RANGES = [["all", "All"], ["ytd", "YTD"], ["1y", "1Y"], ["6m", "6M"], ["3m", "3M"], ["1m", "1M"]];

/** Performance: which tickers lifted the portfolio and which held it back, over a chosen range. */
export default function Attribution({ P, fmtDate }) {
  const years = [...new Set(P.chart.map(p => p.d.slice(0, 4)))].reverse();
  const [saved, setRangeState] = useState(() => String(loadPref("attrRange", "ytd")));
  const range = saved.startsWith("y:") && !years.includes(saved.slice(2)) ? "ytd" : saved;
  const setRange = r => { setRangeState(r); savePref("attrRange", r); };
  const A = useMemo(() => attribution(P.contrib, P.chart, filterChart(P.chart, range)), [P, range]);
  const signed = v => fmtSigned(Math.abs(v) < 0.005 ? 0 : v, P.base);
  const pp = v => (v == null ? "–" : (v >= 0 ? "+" : "") + v.toFixed(2) + " pp");
  const max = Math.max(...A.rows.map(r => Math.abs(r.pl)), 1e-9);
  const sum = k => A.rows.reduce((s, r) => s + r[k], 0);
  return (
    <>
      <SectionHead title="What moved the portfolio" sub={`${fmtDate(A.from)} – ${fmtDate(A.to)}`} infoTitle="ตัวไหนดัน ตัวไหนฉุด?" info={<>
        <p>กำไร/ขาดทุนของแต่ละตัว<b>เฉพาะในช่วงที่เลือก</b> รวมส่วนที่ขายไปแล้ว ปันผล (ก่อนภาษี) และผลของค่าเงิน</p>
        <p><b>Contribution</b> = กำไรของตัวนั้น ÷ มูลค่าเฉลี่ยของทั้งพอร์ตในช่วงนั้น รวมทุกตัวได้เท่าผลรวมแถวล่าง</p>
        <p><b>Own return</b> = ผลตอบแทนของตัวนั้นเองช่วงที่ถืออยู่ (TWR) ตัวที่ขึ้นแรงแต่ถือน้อยอาจดันพอร์ตได้นิดเดียว</p>
        <p>ผลรวมจะไม่เท่ากับ TWR ด้านบนพอดี เพราะวิธีถ่วงน้ำหนักต่างกัน</p>
      </>}>
        <div className="chart-range seg-sm" aria-label="Range">
          {RANGES.map(([k, l]) => <button key={k} type="button" aria-pressed={range === k} className={"cr-btn" + (range === k ? " active" : "")} onClick={() => setRange(k)}>{l}</button>)}
          <Select value={range.startsWith("y:") ? range : ""} onChange={setRange} ariaLabel="Year" placeholder="Year"
            className={range.startsWith("y:") ? "active" : ""} options={years.map(y => ({ value: "y:" + y, label: y }))} />
        </div>
      </SectionHead>
      <div className="panel table-wrap">
        <table className="attr-table">
          <thead><tr><th className="left">Ticker</th><th className="attr-bar-h" aria-label="P/L bar" /><th>P/L</th><th>Price</th><th>Dividends</th><th>Contribution</th><th>Own return</th></tr></thead>
          <tbody>{A.rows.map(r => (
            <tr key={r.symbol}>
              <td className="left ticker">{r.ticker}</td>
              <td><span className="attr-bar"><i className={r.pl >= 0 ? "up" : "down"} style={{ width: Math.abs(r.pl) / max * 50 + "%" }} /></span></td>
              <td className={plClass(r.pl)}><b>{signed(r.pl)}</b></td>
              <td className="muted">{signed(r.price)}</td><td className="muted">{r.div > 0.005 ? signed(r.div) : "–"}</td>
              <td className={plClass(r.contrib)}>{pp(r.contrib)}</td><td className={plClass(r.own)}>{fmtPct(r.own)}</td>
            </tr>
          ))}</tbody>
          <tfoot><tr><td className="left"><b>Total</b></td><td /><td className={plClass(A.total)}><b>{signed(A.total)}</b></td>
            <td>{signed(sum("price"))}</td><td>{signed(sum("div"))}</td><td className={plClass(A.ret)}><b>{pp(A.ret)}</b></td><td /></tr></tfoot>
        </table>
        <Hint>Uses daily closing prices, so today's figures can differ slightly from the live values above.</Hint>
      </div>
    </>
  );
}
