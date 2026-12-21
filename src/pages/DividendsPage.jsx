import { useMemo, useRef, useState } from "react";
import { animate, stagger } from "animejs";
import { fmtMoney, fmtPct, plClass, CHART_COLORS as C, loadPref, savePref } from "../lib/portfolio.js";
import { useChartStyle } from "../lib/chartStyle.js";
import { BarShape } from "../components/SeriesShape.jsx";
import { dividendTotals, forecastDividends, cleanTax } from "../lib/dividends.js";
import { useAnime } from "../hooks/anime.js";
import { Card, InfoTip, SectionHead, showTip, hideTip } from "../components/common.jsx";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const fmtDate = d => { const [y, m, dd] = d.split("-"); return `${+dd} ${MONTHS[+m - 1]} ${y}`; };

const ABOUT = <>
  <p>เงินปันผลเป็น<b>ค่าประมาณ</b>: ใช้ประวัติปันผลจาก Yahoo Finance × จำนวนหน่วยที่ถืออยู่ ณ วัน ex-dividend</p>
  <p><b>After tax</b> หักภาษี ณ ที่จ่ายตามอัตราที่ตั้งไว้: ค่าเริ่มต้นคือหุ้น/ETF ต่างประเทศ 15% (หุ้นสหรัฐฯ ที่ยื่น W-8BEN ถ้าไม่ได้ยื่นคือ 30%) และหุ้นไทย 10% แก้ได้ตามจริง อัตราเดียวใช้กับทุกปี</p>
  <p><b>Next 12 months</b> สมมติว่าทุกงวดที่จ่ายใน 12 เดือนที่ผ่านมาจะจ่ายซ้ำเท่าเดิมในอีก 1 ปี × จำนวนที่ถืออยู่ตอนนี้ × ค่าเงินวันนี้ ไม่ใช่ประกาศจริงของบริษัท ปันผลพิเศษครั้งเดียวก็ถูกนับซ้ำด้วย</p>
  <p>ไม่รวมกองทุนที่ไม่จ่ายปันผล หรือปันผลที่นำไปลงทุนต่อในกองทุนเอง</p>
</>;

export default function DividendsPage({ active, perf, holdings, cv }) {
  if (perf?.status === "empty")
    return <div className="empty">No transactions in this portfolio yet — add some on the Activity page.</div>;
  if (!perf || perf.status === "loading")
    return <div className="empty"><span className="spinner" /> Loading dividend history…</div>;
  if (perf.status === "error")
    return <div className="empty">Could not load dividends: {perf.error}.</div>;
  return <DividendsContent raw={perf.data} active={active} holdings={holdings} cv={cv} />;
}

function DividendsContent({ raw, active, holdings, cv }) {
  const [net, setNetState] = useState(() => loadPref("divNet", true) !== false);
  const setNet = v => { setNetState(v); savePref("divNet", v); };
  const [taxIn, setTaxState] = useState(() => cleanTax(loadPref("divTax", {})));
  const setTax = (k, v) => setTaxState(t => { const next = { ...t, [k]: v }; savePref("divTax", next); return next; });
  const tax = useMemo(() => (net ? cleanTax(taxIn) : null), [net, taxIn]);
  const P = useMemo(() => ({ ...raw, ...dividendTotals(raw.divEvents, tax) }), [raw, tax]);
  const F = useMemo(() => forecastDividends({ holdings, divHist: raw.divHist, cv, tax }), [holdings, raw, cv, tax]);
  const money = v => fmtMoney(v, P.base);
  const events = P.divEvents || [];
  const years = Object.keys(P.divByYear).filter(y => Object.values(P.divByYear[y]).some(v => v > 0.005)).sort();
  const cy = P.currentYear, ly = String(+cy - 1), lly = String(+cy - 2);
  const yTotal = y => Object.values(P.divByYear[y] || {}).reduce((s, v) => s + v, 0);

  const ttm = useMemo(() => {
    const from = new Date(); from.setUTCFullYear(from.getUTCFullYear() - 1);
    const f = from.toISOString().slice(0, 10);
    return events.filter(e => e.d >= f).reduce((s, e) => s + e.amount, 0);
  }, [events]);
  const top = Object.entries(P.divBySym).filter(([, v]) => v > 0.005).sort((a, b) => b[1] - a[1]);
  const lyChange = yTotal(lly) > 0 ? (yTotal(ly) / yTotal(lly) - 1) * 100 : null;

  const ref = useRef(null);
  useAnime(ref, () => {
    animate("section", { opacity: { from: 0, to: 1 }, y: { from: 16, to: 0 }, duration: 520, ease: "outQuart", delay: stagger(80) });
  }, [raw]);

  if (!years.length && !F.rows.length) return (
    <div className="empty">No dividends detected for your holding periods.
      <div style={{ marginTop: 8 }}><InfoTip title="About these numbers">{ABOUT}</InfoTip></div>
    </div>
  );

  return (
    <div ref={ref}>
      <div className="perf-bar">
        <span>Estimated from ex-dividend dates · {net ? "after" : "before"} withholding tax · values in {P.base}</span>
        <InfoTip title="ตัวเลขนี้มาจากไหน?">{ABOUT}</InfoTip>
      </div>

      <div className="page-tools div-tax">
        <div className="chart-range" role="group" aria-label="Withholding tax">
          {[[true, "After tax"], [false, "Before tax"]].map(([v, l]) => (
            <button key={l} type="button" aria-pressed={net === v} className={"cr-btn" + (net === v ? " active" : "")} onClick={() => setNet(v)}>{l}</button>
          ))}
        </div>
        {net && [["us", "US / foreign"], ["th", "Thai stocks"]].map(([k, l]) => (
          <label key={k} className="risk-opt">{l}
            <input type="number" min="0" max="100" step="any" value={taxIn[k]} onChange={e => setTax(k, e.target.value)} />%</label>
        ))}
      </div>

      <section>
        <div className="cards cards-4" style={{ marginTop: 0 }}>
          <Card label="Total received" cls="pos" value={P.divTotal} format={money} delta={`since ${fmtDate(P.since)}`} />
          <Card label={`${cy} · YTD`} value={yTotal(cy)} format={money}
            delta={yTotal(ly) > 0 ? `${(yTotal(cy) / yTotal(ly) * 100).toFixed(0)}% of last year so far` : ""} />
          <Card label="Last 12 months" value={ttm} format={money} delta={`≈ ${money(ttm / 12)} per month`} />
          <Card label={`${ly} · full year`} value={yTotal(ly)} format={money}
            delta={lyChange == null ? "" : `${fmtPct(lyChange)} vs ${lly}`} deltaCls={plClass(lyChange)} />
        </div>
      </section>

      <section>
        <SectionHead title="Next 12 months" sub="if last year's payments repeat" info={ABOUT} infoTitle="ตัวเลขนี้มาจากไหน?" />
        {F.rows.length ? <>
          <div className="cards cards-4">
            <Card label="Expected income" cls="pos" value={F.total} format={money} delta={`≈ ${money(F.total / 12)} per month`} />
            <Card label="Yield on cost" value={F.yieldCost} format={pctPlain} delta="of what you invested" />
            <Card label="Yield now" value={F.yieldNow} format={pctPlain} delta="of today's value" />
            <Card label="Next expected" text={fmtDate(F.events[0].d)} delta={`${F.events[0].sym} · ${money(F.events[0].amount)}`} />
          </div>
          <ForecastTable F={F} money={money} />
        </> : <div className="panel"><div className="empty">Nothing you hold now paid a dividend in the last 12 months.</div></div>}
      </section>

      <section>
        <DivBars P={P} years={years} events={events} forecast={F.events} yTotal={yTotal} money={money} active={active} />
      </section>

      {years.length > 0 && <section>
        <SectionHead title="By ticker" sub={`${top.length} paying`} />
        <div className="panel table-wrap">
          <table>
            <thead><tr>
              <th className="left">Ticker</th>
              {[...years].reverse().map(y => <th key={y}>{y}{y === cy ? " YTD" : ""}</th>)}
              <th>Total</th><th className="left share-h">Share of total</th>
            </tr></thead>
            <tbody>
              {top.map(([sym, tot]) => (
                <tr key={sym}>
                  <td className="left ticker">{sym}</td>
                  {[...years].reverse().map(y => {
                    const v = P.divByYear[y]?.[sym];
                    return <td key={y} className={v > 0.005 ? "" : "muted"}>{v > 0.005 ? money(v) : "–"}</td>;
                  })}
                  <td><b>{money(tot)}</b></td>
                  <td className="left">
                    <div className="share-cell">
                      <span className="share-bar"><i style={{ width: (tot / P.divTotal * 100) + "%" }} /></span>
                      <span>{(tot / P.divTotal * 100).toFixed(1)}%</span>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot><tr>
              <td className="left"><b>Total</b></td>
              {[...years].reverse().map(y => <td key={y}><b>{money(yTotal(y))}</b></td>)}
              <td><b className="pos">{money(P.divTotal)}</b></td><td />
            </tr></tfoot>
          </table>
        </div>
      </section>}

      <section>
        <SectionHead title="Payments" sub="most recent first" />
        <PaymentList events={events} money={money} />
      </section>
    </div>
  );
}

const pctPlain = v => v.toFixed(2) + "%";

function ForecastTable({ F, money }) {
  const p = v => (v == null ? "–" : pctPlain(v));
  return (
    <div className="panel table-wrap">
      <table>
        <thead><tr><th className="left">Ticker</th><th>Units</th><th>Per unit / yr</th><th>Expected / yr</th><th>Yield now</th><th>Yield on cost</th><th>Next ex-date (est.)</th></tr></thead>
        <tbody>{F.rows.map(r => (
          <tr key={r.symbol}>
            <td className="left ticker">{r.sym}</td>
            <td>{r.shares.toLocaleString(undefined, { maximumFractionDigits: 4 })}</td>
            <td className="muted">{money(r.perUnit)}</td><td className="pos"><b>{money(r.annual)}</b></td>
            <td>{p(r.yieldNow)}</td><td>{p(r.yieldCost)}</td><td className="muted">{fmtDate(r.next)}</td>
          </tr>
        ))}</tbody>
        <tfoot><tr><td className="left"><b>Total</b></td><td /><td /><td><b className="pos">{money(F.total)}</b></td><td colSpan={3} /></tr></tfoot>
      </table>
    </div>
  );
}

// ---------- Bars: per year, per month, or the 12 months ahead ----------
const BAR_VIEWS = [["year", "By year"], ["month", "Last 24 months"], ["next", "Next 12 months"]];
function DivBars({ P, years, events, forecast, yTotal, money, active }) {
  const [view, setViewState] = useState(() => { const v = loadPref("divBarView", "year"); return BAR_VIEWS.some(x => x[0] === v) ? v : "year"; });
  const setView = v => { setViewState(v); savePref("divBarView", v); };

  const bars = useMemo(() => {
    if (view === "year") return years.map(y => ({
      key: y, label: y + (y === P.currentYear ? "*" : ""), value: yTotal(y),
      parts: Object.entries(P.divByYear[y]).filter(([, v]) => v > 0.005).sort((a, b) => b[1] - a[1]),
      title: y + (y === P.currentYear ? " (YTD)" : ""),
    }));
    // Last 24 months or the next 12 (this month to the same one next year), empty months included
    const now = new Date(), ahead = view === "next", src = ahead ? forecast : events;
    const out = [], first = ahead ? 0 : 23;
    for (let k = first; k >= (ahead ? -12 : 0); k--) {
      const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - k, 1));
      const ym = d.toISOString().slice(0, 7);
      const ev = src.filter(e => e.d.startsWith(ym));
      const by = {};
      for (const e of ev) by[e.sym] = (by[e.sym] || 0) + e.amount;
      out.push({
        key: ym, label: d.getUTCMonth() === 0 || k === first ? `${MONTHS[d.getUTCMonth()]} ${String(d.getUTCFullYear()).slice(2)}` : MONTHS[d.getUTCMonth()][0],
        value: ev.reduce((s, e) => s + e.amount, 0),
        parts: Object.entries(by).sort((a, b) => b[1] - a[1]),
        title: `${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}${ahead ? " (expected)" : ""}`,
      });
    }
    return out;
  }, [view, years, events, forecast, P]);

  const chartStyle = useChartStyle();
  const BW = 860, BH = 220, l = 58, r = 8, t = 18, b = 24;
  const max = Math.max(...bars.map(x => x.value), 1e-9) * 1.1;
  const slot = (BW - l - r) / bars.length;
  const bw = Math.min(56, slot * 0.64);
  const Y = v => t + (BH - t - b) * (1 - v / max);
  const grid = [0, 0.5, 1].map(f => max / 1.1 * f);

  const ref = useRef(null);
  useAnime(ref, () => {
    animate(".div-bar", { scaleY: { from: 0, to: 1 }, duration: 700, ease: "outQuart", delay: stagger(view === "year" ? 70 : 20) });
  }, [view, P, chartStyle], active);

  const tip = (e, x) => {
    const rows = x.parts.slice(0, 6).map(([s, v]) => `${s}: <b>${money(v)}</b>`);
    if (x.parts.length > 6) rows.push(`+${x.parts.length - 6} more`);
    showTip(e, `<b>${x.title}</b> · ${money(x.value)}${rows.length ? "<br>" + rows.join("<br>") : "<br>no payments"}`);
  };
  // Cents only matter while the amounts are small
  const barMoney = v => (max >= 110 ? money(v).replace(/\.\d+$/, "") : money(v));

  return (
    <>
      <SectionHead title="Dividend income">
        <div className="chart-range seg-sm">
          {BAR_VIEWS.map(([k, lbl]) => (
            <button key={k} className={"cr-btn" + (view === k ? " active" : "")} onClick={() => setView(k)}>{lbl}</button>
          ))}
        </div>
      </SectionHead>
      <div className="panel" ref={ref}>
        <svg viewBox={`0 0 ${BW} ${BH}`} className="chart-svg" onMouseLeave={hideTip}>
          {grid.map((g, i) => (
            <g key={i}>
              <line x1={l} x2={BW - r} y1={Y(g)} y2={Y(g)} stroke={C.grid} strokeDasharray={i ? "2 4" : undefined} />
              <text x={l - 8} y={Y(g) + 4} textAnchor="end" className="axis-text">{barMoney(g)}</text>
            </g>
          ))}
          {bars.map((x, i) => {
            const cx = l + slot * (i + 0.5);
            const h = BH - b - Y(x.value);
            return (
              <g key={x.key} onMouseMove={e => tip(e, x)}>
                <rect x={cx - slot / 2} y={t} width={slot} height={BH - t - b} fill="transparent" />
                {x.value > 0 && <BarShape styleId={chartStyle} className="div-bar" cx={cx} y0={BH - b} h={h} w={bw} slot={slot}
                  color={C.voo} style={{ opacity: view === "next" ? 0.6 : 1, transformBox: "fill-box", transformOrigin: "bottom" }} />}
                {view === "year" && x.value > 0 && <text x={cx} y={Y(x.value) - 6} textAnchor="middle" className="axis-text bar-val">{barMoney(x.value)}</text>}
                <text x={cx} y={BH - 7} textAnchor="middle" className="axis-text">{x.label}</text>
              </g>
            );
          })}
        </svg>
        {view === "year" && years.includes(P.currentYear) && <div className="mini-note" style={{ marginTop: 6 }}>* {P.currentYear} is year-to-date</div>}
      </div>
    </>
  );
}

// ---------- Payment list ----------
// Every payment, in a box that scrolls on its own (the header row stays on top)
function PaymentList({ events, money }) {
  const shown = [...events].reverse();
  return (
    <div className="panel pay-panel">
      <div className="pay-scroll">
      <table>
        <thead><tr><th className="left">Ex-date</th><th className="left">Ticker</th><th>Units held</th><th>Per unit</th><th>Amount</th></tr></thead>
        <tbody>
          {shown.map((e, i) => (
            <tr key={e.d + e.sym + i}>
              <td className="left">{fmtDate(e.d)}</td>
              <td className="left ticker">{e.sym}</td>
              <td>{e.shares.toLocaleString(undefined, { maximumFractionDigits: 4 })}</td>
              <td className="muted">{money(e.perShare)}</td>
              <td className="pos">{money(e.amount)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      </div>
      <div className="pay-count">{shown.length} payments</div>
    </div>
  );
}
