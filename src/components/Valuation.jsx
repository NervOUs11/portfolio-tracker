import { useMemo, useRef, useState } from "react";
import { animate, stagger } from "animejs";
import { loadPref, savePref } from "../lib/portfolio.js";
import { fmtPrice } from "../lib/insight.js";
import { dcf, dcfDefaults, firmDcf, firmDefaults, firmGrowth, implied, FOREVER, GOAL, HORIZONS } from "../lib/dcf.js";
import { useAnime, fadeUp } from "../hooks/anime.js";
import { EpsForm, EpsResult, EpsSections } from "./EpsDcf.jsx";
import { CashForm, CashResult, CashSections } from "./CashDcf.jsx";

const LIMITS = { eps: [0.0001, 1e7], growth: [-0.5, 1], pe: [0.1, 500], years: [3, 10], rate: [0.03, 0.5], margin: [0, 0.9], fcf: [1, 1e16], wacc: [0.03, 0.3], forever: [0, 0.05] };
const STOCK_KEYS = ["eps", "growth", "pe", "fcf", "wacc"];
const METHODS = [["eps", "EPS and P/E"], ["fcf", "Free cash flow and WACC"]];
const isObject = v => v && typeof v === "object" && !Array.isArray(v);
/** Only usable numbers from what was saved. */
const clean = (v, keys) => Object.fromEntries(keys.filter(k => isObject(v) && v[k] >= LIMITS[k][0] && v[k] <= LIMITS[k][1]).map(k => [k, v[k]]));
const allStocks = () => { const v = loadPref("valuationStocks", {}); return isObject(v) ? v : {}; };

/**
 * Valuation: a share price from one of two DCFs. "eps": earnings per share and a P/E (EpsDcf.jsx); "fcf": the textbook one,
 * free cash flow, WACC and growth forever (CashDcf.jsx). Figures of the company changed by hand are kept per stock; the years,
 * return, margin and growth forever are shared by all stocks.
 */
export default function Valuation({ d, quote }) {
  if (d.fund || d.etfReceipt || d.quoteType !== "EQUITY") return (
    <div className="panel goal-empty in-first"><div className="goal-empty-title">DCF doesn't fit here</div>
      <p>ETF และกองทุนไม่มีกำไรต่อหุ้นของตัวเอง มูลค่ามาจากหุ้นที่ถืออยู่ จึงใช้ DCF ไม่ได้</p></div>
  );
  return <Model d={d} price={quote?.price ?? null} ccy={d.currency || quote?.currency || "USD"} />;
}

function Model({ d, price, ccy }) {
  const ref = useRef(null);
  useAnime(ref, () => { animate(":scope > section, :scope > .val-split", fadeUp({ delay: stagger(60) })); }, []);
  const start = useMemo(() => dcfDefaults(d), [d]), firm = useMemo(() => firmDefaults(d), [d]);
  const [method, setMethod] = useState(() => (loadPref("valuationMethod", "eps") === "fcf" ? "fcf" : "eps"));
  const [stock, setStock] = useState(() => clean(allStocks()[d.symbol], STOCK_KEYS));
  const [goal, setGoal] = useState(() => {
    const g = clean(loadPref("valuationGoal", {}), ["years", "rate", "margin", "forever"]);
    if (!HORIZONS.includes(g.years)) delete g.years;
    return g;
  });
  const [resets, setResets] = useState(0); // new fields, so nothing half-typed stays behind

  const saveStock = next => {
    const all = { ...allStocks(), [d.symbol]: next };
    if (!Object.keys(next).length) delete all[d.symbol];
    savePref("valuationStocks", all);
    setStock(next);
  };
  const saveGoal = next => { savePref("valuationGoal", next); setGoal(next); };
  const put = (obj, key, value) => { const next = { ...obj, [key]: value }; if (value == null) delete next[key]; return next; };
  const field = key => (key in GOAL || key === "forever"
    ? { limits: LIMITS[key], tip: TIPS[key], changed: key in goal, onChange: v => saveGoal(put(goal, key, v)) }
    : { limits: LIMITS[key], tip: TIPS[key], changed: key in stock, onChange: v => saveStock(put(stock, key, v)) });

  const a = { eps: start.eps, growth: start.growth, pe: start.pe, fcf: firm?.fcf ?? null, wacc: firm?.wacc ?? null, forever: FOREVER, ...GOAL, ...stock, ...goal };
  const firmInput = firm && { ...firm, ...a };
  const r = dcf(a), now = implied(a, price), whole = firm && firmDcf(firmInput), byCash = method === "fcf";
  const money = v => fmtPrice(v, ccy);

  const shared = { d, a, start, field, price, money, ccy, setYears: y => saveGoal(put(goal, "years", y === GOAL.years ? null : y)) };

  return (
    <div ref={ref}>
      <section className="panel hero-panel">
        <div className="in-top">
          <div className="in-name"><h2>{d.name}</h2><div className="in-meta"><b>{d.symbol}</b>{[d.exchange, d.profile.industry].filter(Boolean).join(" · ")}</div></div>
          <div className="chart-range seg-sm val-method" role="group" aria-label="Valuation method">
            {METHODS.map(([id, name]) => <button key={id} type="button" aria-pressed={method === id} className={"cr-btn" + (method === id ? " active" : "")} onClick={() => { savePref("valuationMethod", id); setMethod(id); }}>{name}</button>)}
          </div>
        </div>
        {byCash && !firm ? <p className="in-partial">Yahoo ไม่มีงบกระแสเงินสด จำนวนหุ้น หรืออัตราแลกเปลี่ยนที่วิธีนี้ต้องใช้ ลองกด ↻ ที่หน้า Overview หรือใช้วิธี EPS and P/E</p> : <>
          <div className={"sim-form val-form" + (byCash ? " four" : "")} key={method + resets}>
            {byCash ? <CashForm {...shared} r={whole} firm={firm} /> : <EpsForm {...shared} r={r} />}
          </div>
          {byCash ? <CashResult {...shared} r={whole} firm={firm} growth={firmGrowth(firmInput, price)} other={r?.price} /> : <EpsResult {...shared} r={r} now={now} other={whole?.share.price} />}
        </>}
        <p className="val-note">เป็นผลจากตัวเลขที่ใส่ ไม่ใช่ราคาเป้าหมายหรือคำแนะนำให้ซื้อหรือขาย
          {(Object.keys(stock).length > 0 || Object.keys(goal).length > 0) && <> · <button type="button" className="link-btn" onClick={() => { saveStock({}); saveGoal({}); setResets(n => n + 1); }}>Reset all</button></>}</p>
        {d.partial && <p className="in-partial">Yahoo didn't answer every request, so some figures may be missing. Try ↻ on the Overview page.</p>}
      </section>

      {byCash ? whole?.equity > 0 && <CashSections {...shared} r={whole} firm={firm} input={firmInput} /> : r && <EpsSections {...shared} r={r} now={now} />}
    </div>
  );
}

const TIPS = {
  eps: <><p>กำไรของบริษัทหารด้วยจำนวนหุ้น คือกำไรที่เป็นของหุ้น 1 หุ้นในหนึ่งปี หน้านี้ใช้แทนกระแสเงินสดต่อหุ้นใน DCF</p><p>ถ้าปีล่าสุดมีกำไรหรือขาดทุนพิเศษก้อนใหญ่ ควรใส่ค่าที่บริษัททำได้ในปีปกติ</p></>,
  growth: <><p>EPS หรือกระแสเงินสดจะโตปีละกี่เปอร์เซ็นต์ เป็นช่องที่เดายากและมีผลต่อราคามาก</p><p>อดีตเป็นแค่จุดเริ่ม บริษัทใหญ่มักโตช้าลง ลองใส่ค่าที่ต่ำกว่าเพื่อดูว่าราคายังรับได้ไหม</p></>,
  pe: <><p>ในปีปลายทาง ตลาดจะยอมจ่ายกี่เท่าของกำไรต่อหุ้น</p><p>หุ้นที่โตเร็วมักมี P/E สูง และมักลดลงเมื่อโตช้าลง จึงไม่ควรใส่ค่าสูงของวันนี้ไปตลอด</p></>,
  rate: <p>ผลตอบแทนต่อปีที่อยากได้จากหุ้นนี้ ยิ่งอยากได้มาก ราคาที่ซื้อได้ยิ่งต่ำ เทียบได้กับผลตอบแทนที่คิดว่าจะได้จากกองทุนดัชนี</p>,
  margin: <p>ส่วนลดเผื่อคาดผิด เช่น 25% คือยอมซื้อที่ 75 เมื่อคิดว่าหุ้นมีค่า 100 ยิ่งไม่มั่นใจในตัวเลขที่ใส่ ยิ่งควรเผื่อมาก</p>,
  fcf: <><p>เงินสดที่เหลือจากการทำธุรกิจหลังลงทุนในทรัพย์สินแล้ว ก่อนจ่ายดอกเบี้ย จึงเป็นเงินของทั้งผู้ถือหุ้นและเจ้าหนี้</p><p>ถ้าปีล่าสุดลงทุนหนักหรือเบาผิดปกติ ลองใช้ค่าเฉลี่ยหรือใส่ค่าของปีปกติ</p></>,
  forever: <><p>หลังปีสุดท้าย กระแสเงินสดจะโตปีละเท่านี้ไปตลอด ไม่ควรสูงกว่าการโตของเศรษฐกิจในระยะยาว ซึ่งราว 2–3% รวมเงินเฟ้อ</p><p>มีผลต่อราคามาก และต้องต่ำกว่า WACC</p></>,
  wacc: <><p>ผลตอบแทนเฉลี่ยที่ผู้ถือหุ้นและเจ้าหนี้ต้องการ ถ่วงน้ำหนักตามมูลค่าหุ้นและหนี้ ใช้เป็นอัตราคิดลด</p><p>แอปคำนวณให้จาก beta ดอกเบี้ย และภาษีของบริษัท ดูแต่ละส่วนได้ที่ Where the numbers come from</p></>,
};
