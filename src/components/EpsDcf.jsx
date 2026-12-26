import { fmtPct } from "../lib/portfolio.js";
import { fmtBig, peStats } from "../lib/insight.js";
import { dcf, GOAL, MAX_GROWTH, MAX_PE, STEADY, TERMINAL, USUAL_GROWTH, USUAL_PE } from "../lib/dcf.js";
import PriceBar from "./PriceBar.jsx";
import { Field, GrowthField, Limits, OWN, Sources, Sum, Term, Timeline, WhatIf, YearsField, pc, powers, short, up } from "./ValuationParts.jsx";

// ---------- The DCF from earnings per share: the fields and price scale, then how it is worked out ----------
export function EpsForm({ d, a, r, start, field, setYears, money, ccy }) {
  const { eps, forwardEps, pe, forwardPe } = d.valuation, past = peStats(d.peHistory);
  const choices = [["last 12 months", eps], ["expected next year", forwardEps]].filter(([, v]) => v > 0);
  return <>
    <Term name={`Earnings of years 1 to ${a.years}`} kind="earned" value={r && money(r.earned)}>
      <Field label={`EPS (${ccy})`} value={a.eps} scale={1} digits={2} {...field("eps")}
        hint={choices.length ? choices.map(([l, v]) => <button key={l} type="button" className="link-btn" onClick={() => field("eps").onChange(v === start.eps ? null : v)}>{v.toFixed(2)} {l}</button>) : "Yahoo has no positive EPS"} />
      <GrowthField {...{ a, start, field }} />
    </Term>
    <Term sign="+" name="Terminal value" kind="terminal" value={r && money(r.terminal)}>
      <Field label={`P/E in year ${a.years}`} value={a.pe} scale={1} {...field("pe")}
        hint={[pe > 0 && `Now ${pe.toFixed(1)}`, forwardPe > 0 && `${forwardPe.toFixed(1)} on expected EPS`, past && `${past.median.toFixed(1)} median since ${past.since}`].filter(Boolean).join(", ") || "Yahoo has no P/E"} />
      <YearsField {...{ a, setYears }} />
    </Term>
    <Term sign="=" name="Fair value today" value={r && money(r.fair)}>
      <Field label="Return you want (% a year)" value={a.rate} {...field("rate")} hint="Same for every stock" />
      <Field label="Margin of safety (%)" value={a.margin} {...field("margin")} hint="Same for every stock" />
    </Term>
  </>;
}

export function EpsResult({ a, r, now, price, money, other }) {
  if (!r) return <p className="in-partial">กำไรต่อหุ้นยังไม่เป็นบวก ใส่ EPS ที่คิดว่าบริษัทจะทำได้ในภาวะปกติเพื่อคำนวณ</p>;
  return <>
    <PriceBar r={r} price={price} money={money} marginText={pc(a.margin)} />
    <ul className="in-lines">
      {price > 0 && <li><i className="muted">•</i>ราคาตอนนี้{price >= r.price ? "สูง" : "ต่ำ"}กว่าราคาที่คำนวณได้ {fmtPct(Math.abs(price / r.price - 1) * 100).replace("+", "")}</li>}
      {now.rate != null && <li><i className="muted">•</i>ถ้ากำไรและ P/E เป็นไปตามนี้ ซื้อที่ราคาตอนนี้{now.rate >= 0 ? "ได้ผลตอบแทน" : "ขาดทุน"}ราวปีละ {pc(Math.abs(now.rate))} ใน {a.years} ปี โดยนับกำไรทุกปีเป็นเงินของผู้ถือหุ้น</li>}
      {now.growth != null && <li><i className="muted">•</i>ถ้าอยากได้ปีละ {pc(a.rate)} จากราคาตอนนี้ กำไรต้อง{now.growth >= 0 ? "โต" : "ลดลงไม่เกิน"}ปีละ {pc(Math.abs(now.growth))} ใน {Math.min(a.years, STEADY)} ปี{a.years > STEADY && "แรก"}</li>}
      {other > 0 && <li><i className="muted">•</i>วิธี Free cash flow and WACC ได้ราคา {money(other)} หลังหัก Margin of safety เท่ากัน</li>}
    </ul>
  </>;
}

const PE_STEPS = [0.6, 0.8, 1, 1.2, 1.4], GROWTH_STEPS = [-0.05, -0.025, 0, 0.025, 0.05];

export function EpsSections({ d, a, r, start, now, price, money }) {
  const n = a.years, end = r.rows.at(-1).eps;
  const steps = [
    ["", `EPS in year ${n}`, money(end), `เริ่มจาก EPS ${money(a.eps)} แล้วโตตามแถว Growth จนถึงปีที่ ${n}`],
    ["×", `P/E in year ${n}`, String(+a.pe.toFixed(1)), "ราคาเป็นกี่เท่าของกำไรที่คนซื้อยอมจ่ายในปีนั้น มาจากช่อง P/E"],
    ["=", `Share price in year ${n}`, money(r.future), `ราคาหุ้นที่คาดในปีที่ ${n} ยังไม่ใช่มูลค่าวันนี้`, true],
    ["÷", "Discount", (r.future / r.terminal).toFixed(2), <>{powers(`${up(a.rate)}^${n}`)} เงิน 1 หน่วยวันนี้ ถ้าโตปีละ {pc(a.rate)} จะเป็นเท่านี้ในปีที่ {n}</>],
    ["=", "Worth today", money(r.terminal), "ส่วนที่นำไปบวกใน Fair value", true],
  ];
  const sum = [
    [<><i className="pb-swatch earned" />Earnings, years 1 to {n}</>, money(r.earned)],
    [<><i className="pb-swatch terminal" />+ Terminal value</>, money(r.terminal)],
    ["= Fair value", money(r.fair), true],
    [`− Margin of safety, ${pc(a.margin)}`, money(r.fair - r.price)],
    ["= Price", money(r.price), true],
  ];
  return <>
    <Timeline rows={r.rows.map(y => ({ ...y, flow: y.eps }))} name="EPS" rate={a.rate} show={short} money={money} steps={steps}
      endText={`หลังปีที่ ${n} บริษัทยังทำกำไรต่อ แทนที่จะเดากำไรทุกปีไปเรื่อย ๆ จึงถือว่าขายหุ้นในปีที่ ${n} ราคาที่ขายได้คือ Terminal value`}
      info={<>
        <p><b>EPS</b> ของแต่ละปี = EPS ปีก่อนหน้า × (1 + อัตราโตของปีนั้น){n > STEADY && <> โตเต็มอัตรา {STEADY} ปีแรก แล้วค่อย ๆ เข้าหา {pc(TERMINAL)} ในปีที่ 10 เพราะไม่มีบริษัทไหนโตเร็วได้ตลอด</>}</p>
        <p><b>Worth today</b> = EPS ÷ {up(a.rate)} ยกกำลังจำนวนปี เงินที่ได้ช้ากว่ามีค่าน้อยกว่า ปีไกล ๆ จึงถูกหารมากกว่า</p>
        <p><b>Terminal value</b> คือราคาหุ้นในปีที่ {n} ใช้แทนมูลค่าของกำไรทุกปีหลังจากนั้น</p>
        <p>วิธีนี้ใช้ EPS แทนกระแสเงินสดอิสระ แบบในตำราเลือกได้ที่ปุ่มด้านบน</p>
      </>} />
    <div className="val-split">
      <Sum rows={sum} back={now.rate != null && [`Return at the price now, ${money(price)}`, `${pc(now.rate)} a year`]}
        note={`${Math.round((r.terminal / r.fair) * 100)}% ของ Fair value มาจาก Terminal value ยิ่งสัดส่วนนี้สูง ผลยิ่งขึ้นกับ P/E ที่ใส่`} info={<>
        <p><b>Fair value</b> ถ้าซื้อที่ราคานี้และทุกอย่างเป็นไปตามที่คาด จะได้ปีละ {pc(a.rate)} พอดี</p>
        <p><b>Margin of safety</b> ลดราคาลงอีก เผื่อกำไรหรือ P/E ออกมาแย่กว่าที่คาด</p>
        <p><b>Return at the price now</b> คิดกลับทาง โดยลองเปลี่ยนผลตอบแทนจน Fair value เท่ากับราคาตอนนี้ ส่วนอัตราโตที่กำไรต้องทำได้ในสรุปด้านบนหาแบบเดียวกัน แต่เปลี่ยน Growth rate แทน</p>
      </>} />
      <WhatIf corner="P/E" caption={`Price with the margin of safety, by growth (across) and P/E in year ${n} (down)`} info="ราคาหลังหัก Margin of safety เมื่อเปลี่ยน Growth rate และ P/E ปลายทาง"
        down={PE_STEPS.map(s => a.pe * s)} across={GROWTH_STEPS.map(g => a.growth + g)} downText={v => v.toFixed(1)}
        at={(pe, growth) => dcf({ ...a, pe, growth })?.price ?? null} price={price} />
    </div>
    <Sources items={epsSources(d, a, start, money)} />
    <Limits>
      <li>เงินที่บริษัทต้องลงทุนเพิ่มเพื่อให้โต วิธีนี้ถือว่ากำไรทั้งหมดเป็นเงินของผู้ถือหุ้น ราคาของหุ้นที่ลงทุนหนักจึงมักสูงเกินจริง</li>
      <li>หนี้และเงินสดของบริษัท ดูประกอบได้ที่หน้า Key figures</li>
      <li>ปันผลไม่ได้บวกแยก เพราะจ่ายจากกำไรที่นับไปแล้ว</li>
    </Limits>
  </>;
}

/** Where the growth rate comes from; the same for both methods. */
export function growthSource(d, a, start) {
  const { sales } = start, same = Math.abs(start.growth - a.growth) < 1e-9;
  return !same ? { from: OWN + ` (ค่าเริ่มต้นคือ ${pc(start.growth)})` }
    : sales ? {
      sum: `(${fmtBig(sales.to.revenue, d.financialCurrency)} ÷ ${fmtBig(sales.from.revenue, d.financialCurrency)})^(1/${sales.years}) − 1 = ${pc(sales.rate)}`,
      from: <>รายได้ปีบัญชีที่จบ {sales.from.date} และ {sales.to.date} จากงบการเงินใน Yahoo Finance{sales.rate > MAX_GROWTH ? ` จำกัดไว้ที่ ${pc(MAX_GROWTH)} เพราะโตเร็วกว่านี้นาน ๆ ได้ยาก` : sales.rate < 0 ? " รายได้ลดลง จึงเริ่มที่ 0%" : ""}</>,
    } : { from: `Yahoo ไม่มีรายได้ย้อนหลังพอ จึงเริ่มที่ ${pc(USUAL_GROWTH)}` };
}

function epsSources(d, a, start, money) {
  const { eps, forwardEps, pe, forwardPe } = d.valuation;
  const same = (x, y) => x != null && Math.abs(x - y) < 1e-9;

  const epsFrom = same(eps, a.eps) ? { sum: `${money(eps * pe)} ÷ ${pe.toFixed(2)}`, from: "ราคาหุ้น ÷ P/E ย้อนหลัง 12 เดือน จาก Yahoo Finance ณ เวลาที่ดึงข้อมูลบริษัท" }
    : same(forwardEps, a.eps) ? { sum: `${money(forwardEps * forwardPe)} ÷ ${forwardPe.toFixed(2)}`, from: <>ราคาหุ้น ÷ P/E ล่วงหน้า จาก Yahoo Finance คือกำไรที่นักวิเคราะห์คาดในปีหน้า{same(start.eps, a.eps) && (eps > 0 ? " ใช้แทนเพราะกำไร 12 เดือนล่าสุดน้อยมาก (P/E เกิน 100)" : " ใช้แทนเพราะ 12 เดือนล่าสุดไม่มีกำไร")}</> }
    : { from: OWN + (eps > 0 ? ` (EPS 12 เดือนล่าสุดคือ ${money(eps)})` : "") };

  const growthFrom = growthSource(d, a, start);
  const peFrom = !same(start.pe, a.pe) ? `P/E: ${OWN} (ค่าเริ่มต้นคือ ${start.pe})`
    : pe > 0 ? `P/E ย้อนหลัง 12 เดือนจาก Yahoo Finance ตอนนี้ ${pe.toFixed(1)}${pe > MAX_PE ? ` จำกัดไว้ที่ ${MAX_PE} เพราะ P/E สูงมักไม่อยู่นาน` : ""}`
    : forwardPe > 0 ? `P/E ล่วงหน้าจาก Yahoo Finance ${forwardPe.toFixed(1)}${forwardPe > MAX_PE ? ` จำกัดไว้ที่ ${MAX_PE}` : ""} เพราะไม่มี P/E ย้อนหลัง`
    : `Yahoo ไม่มี P/E จึงใช้ ${USUAL_PE} เป็นค่ากลาง ๆ`;
  const goalFrom = key => (a[key] === GOAL[key] ? "ค่าเริ่มต้นของแอป ปรับได้ด้านบน" : OWN);

  return [
    { title: "EPS", value: money(a.eps), ...epsFrom, text: "กำไรต่อหุ้นในหนึ่งปี เป็นฐานของทุกปีต่อไป" },
    { title: "Growth rate", value: pc(a.growth) + " a year", ...growthFrom,
      text: "ใช้รายได้ที่ผ่านมาเป็นจุดเริ่ม เพราะกำไรแกว่งกว่า เท่ากับถือว่าอัตรากำไรและจำนวนหุ้นไม่เปลี่ยน ถ้าบริษัทซื้อหุ้นคืนหรือทำกำไรได้ดีขึ้น EPS จะโตเร็วกว่ารายได้" },
    { title: `P/E in year ${a.years}`, value: String(+a.pe.toFixed(1)), from: peFrom, text: "ราคาเป็นกี่เท่าของกำไรต่อหุ้นที่คาดว่าตลาดจะให้ในปีนั้น" },
    { title: "Return and margin of safety", value: `${pc(a.rate)}, ${pc(a.margin)}`, from: `ผลตอบแทน: ${goalFrom("rate")} · Margin of safety: ${goalFrom("margin")}`,
      text: "เป็นตัวเลขที่คุณเลือก ไม่ใช่ข้อมูลของบริษัท จึงใช้เหมือนกันทุกหุ้น" },
  ];
}
