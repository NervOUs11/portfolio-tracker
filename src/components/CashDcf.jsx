import { fmtPct } from "../lib/portfolio.js";
import { fmtBig } from "../lib/insight.js";
import { firmDcf, BETA, FOREVER, MIN_SPREAD, PREMIUM, STEADY } from "../lib/dcf.js";
import PriceBar from "./PriceBar.jsx";
import { growthSource } from "./EpsDcf.jsx";
import { Field, GrowthField, Limits, OWN, Sources, Sum, Term, Timeline, WhatIf, YearsField, pc, short, up } from "./ValuationParts.jsx";

// ---------- The textbook DCF: free cash flow of the whole company, WACC, growth forever, then net debt and shares ----------
const LOW_WACC = 0.07; // below this the result says so
const same = (x, y) => x != null && Math.abs(x - y) < 1e-6 * Math.max(1, Math.abs(y));
const unitOf = v => (Math.abs(v ?? 0) >= 1e9 || v == null ? [1e9, "billion"] : [1e6, "million"]);

export function CashForm({ d, a, r, firm, start, field, setYears, money }) {
  const cur = d.financialCurrency || d.currency, [unit, unitName] = unitOf(firm.last?.fcf);
  const big = v => fmtBig(v, cur), net = firm.cash - firm.debt - firm.minority;
  const choices = [[`in ${firm.last?.date.slice(0, 4)}`, firm.last?.fcf], [`${firm.averageYears}-year average`, firm.average]].filter(([, v]) => v > 0);
  return <>
    <Term name={`Cash flow of years 1 to ${a.years}`} kind="earned" value={r && money(r.share.earned)}>
      <Field label={`Free cash flow (${unitName} ${cur})`} value={a.fcf} scale={unit} digits={2} {...field("fcf")}
        hint={choices.length ? choices.map(([l, v]) => <button key={l} type="button" className="link-btn" onClick={() => field("fcf").onChange(v === firm.fcf ? null : v)}>{(v / unit).toFixed(2)} {l}</button>) : "No positive cash flow in the last years"} />
      <GrowthField {...{ a, start, field }} />
    </Term>
    <Term sign="+" name="Terminal value" kind="terminal" value={r && money(r.share.terminal)}>
      <Field label="Growth forever (% a year)" value={a.forever} {...field("forever")} hint="Same for every stock" />
      <YearsField {...{ a, setYears }} />
    </Term>
    <Term sign={net < 0 ? "−" : "+"} name={net < 0 ? "Net debt" : "Net cash"} kind="net" value={money(Math.abs((net * firm.fx) / firm.shares))}>
      <dl className="val-add val-net">
        <div><dt>Cash</dt><dd>{big(firm.cash)}</dd></div>
        <div><dt>− Debt</dt><dd>{big(firm.debt)}</dd></div>
        {firm.minority > 0 && <div><dt>− Minority interest</dt><dd>{big(firm.minority)}</dd></div>}
      </dl>
    </Term>
    <Term sign="=" name="Fair value today" value={r && money(r.share.fair)}>
      <Field label="WACC (% a year)" value={a.wacc} {...field("wacc")} hint={`${pc(firm.wacc)} from beta, interest and tax`} />
      <Field label="Margin of safety (%)" value={a.margin} {...field("margin")} hint="Same for every stock" />
    </Term>
  </>;
}

export function CashResult({ d, a, r, firm, growth, price, money, other }) {
  const bank = /bank|insurance/i.test(d.profile.industry || "");
  if (!r) return <p className="in-partial">{a.wacc - a.forever < MIN_SPREAD
    ? `WACC ต้องสูงกว่า Growth forever อย่างน้อย ${pc(MIN_SPREAD)} ไม่อย่างนั้นมูลค่าจะไม่มีที่สิ้นสุด`
    : bank ? "วิธีนี้ใช้กับธนาคารและประกันไม่ได้ เพราะเงินฝากและหนี้เป็นส่วนหนึ่งของธุรกิจ กระแสเงินสดอิสระจึงไม่มีความหมาย"
      : "กระแสเงินสดอิสระปีล่าสุดไม่เป็นบวก ใส่ค่าที่คิดว่าบริษัทจะทำได้ในปีปกติเพื่อคำนวณ"}</p>;
  if (!(r.equity > 0)) return <p className="in-partial">หนี้มากกว่ามูลค่ากิจการที่คำนวณได้ จึงไม่เหลือมูลค่าให้ผู้ถือหุ้น ลองดูว่า Free cash flow ที่ใส่เป็นค่าของปีปกติหรือไม่</p>;
  const cur = d.financialCurrency || d.currency, profit = d.annual.findLast(y => y.netIncome != null)?.netIncome;
  const heavy = same(firm.last?.fcf, a.fcf) && profit > 0 && a.fcf < profit * 0.75;
  return <>
    <PriceBar r={r.share} price={price} money={money} marginText={pc(a.margin)} />
    <ul className="in-lines">
      {price > 0 && <li><i className="muted">•</i>ราคาตอนนี้{price >= r.share.price ? "สูง" : "ต่ำ"}กว่าราคาที่คำนวณได้ {fmtPct(Math.abs(price / r.share.price - 1) * 100).replace("+", "")}</li>}
      {growth != null && <li><i className="muted">•</i>ราคาตอนนี้เท่ากับคาดว่ากระแสเงินสดจะ{growth >= 0 ? "โต" : "ลดลง"}ปีละ {pc(Math.abs(growth))} ใน {Math.min(a.years, STEADY)} ปี{a.years > STEADY && "แรก"}</li>}
      {other > 0 && <li><i className="muted">•</i>วิธี EPS and P/E ได้ราคา {money(other)} หลังหัก Margin of safety เท่ากัน</li>}
      {heavy && <li><i className="muted">•</i>กระแสเงินสดอิสระ ({fmtBig(a.fcf, cur)}) ต่ำกว่ากำไรสุทธิ ({fmtBig(profit, cur)}) มาก มักเพราะเป็นปีที่ลงทุนหนัก ถ้าการลงทุนจะลดลงในภายหลัง ราคาที่ได้จะต่ำเกินจริง ลองใส่ค่าของปีปกติ</li>}
      {a.wacc < LOW_WACC && <li><i className="muted">•</i>WACC {pc(a.wacc)} ถือว่าต่ำ{same(firm.wacc, a.wacc) && firm.beta < 0.8 && " เพราะ beta ต่ำ"} ราคาที่ได้จึงสูงและไวต่อตัวเลขมาก ลองใส่ {pc(LOW_WACC)} ขึ้นไปเพื่อเทียบ</li>}
      {bank && <li><i className="muted">•</i>ผลของธนาคารและประกันเชื่อถือได้น้อย เพราะเงินฝากและหนี้เป็นส่วนหนึ่งของธุรกิจ</li>}
    </ul>
  </>;
}

const WACC_STEPS = [-0.02, -0.01, 0, 0.01, 0.02], FOREVER_STEPS = [-0.01, -0.005, 0, 0.005, 0.01];

export function CashSections({ d, a, r, firm, input, start, price, money }) {
  const cur = d.financialCurrency || d.currency, big = v => fmtBig(v, cur), n = a.years, end = r.rows.at(-1).flow;
  const [unit, unitName] = unitOf(end), rate = firm.fx, foreign = Math.abs(rate - 1) > 1e-9;
  const steps = [
    ["", `Cash flow in year ${n}`, big(end), `เริ่มจาก ${big(a.fcf)} แล้วโตตามแถว Growth`],
    ["×", `Growth to year ${n + 1}`, (1 + a.forever).toFixed(3), "กระแสเงินสดของปีแรกหลังช่วงที่คาด มาจากช่อง Growth forever"],
    ["÷", "WACC − growth forever", pc(a.wacc - a.forever), `${pc(a.wacc)} − ${pc(a.forever)} เงินที่โตตลอดไปมีมูลค่าเท่ากับเงินปีถัดไปหารด้วยส่วนต่างนี้`],
    ["=", `Value in year ${n}`, big(r.future), "มูลค่ากิจการในปีนั้น ยังไม่ใช่มูลค่าวันนี้", true],
    ["÷", "Discount", (r.future / r.terminal).toFixed(2), <>{up(a.wacc)}<sup>{n}</sup></>],
    ["=", "Worth today", big(r.terminal), "ส่วนที่นำไปบวกใน Enterprise value", true],
  ];
  const sum = [
    [<><i className="pb-swatch earned" />Cash flow, years 1 to {n}</>, big(r.earned)],
    [<><i className="pb-swatch terminal" />+ Terminal value</>, big(r.terminal)],
    ["= Enterprise value", big(r.enterprise), true],
    ["+ Cash", big(firm.cash)],
    ["− Debt", big(firm.debt)],
    firm.minority > 0 && ["− Minority interest", big(firm.minority)],
    ["= Equity value", big(r.equity), true],
    foreign && [`× ${d.currency} for 1 ${cur}`, String(+rate.toPrecision(4))],
    ["÷ Shares", fmtBig(firm.shares).replace(/^[^\d-]+/, "")],
    ["= Fair value per share", money(r.share.fair), true],
    [`− Margin of safety, ${pc(a.margin)}`, money(r.share.fair - r.share.price)],
    ["= Price", money(r.share.price), true],
  ].filter(Boolean);
  return <>
    <Timeline rows={r.rows} name="Cash flow" rate={a.wacc} show={v => short(v / unit)} money={big} steps={steps}
      endText={`หลังปีที่ ${n} ถือว่ากระแสเงินสดโตปีละ ${pc(a.forever)} ไปตลอด แล้วรวมมูลค่าของทุกปีหลังจากนั้นด้วยสูตรเดียว (Gordon growth)`}
      info={<>
        <p>ตัวเลขในตารางเป็นหน่วย {unitName} {cur} ของทั้งบริษัท ไม่ใช่ต่อหุ้น</p>
        <p><b>Cash flow</b> ของแต่ละปี = ปีก่อนหน้า × (1 + อัตราโตของปีนั้น){n > STEADY && <> โตเต็มอัตรา {STEADY} ปีแรก แล้วค่อย ๆ เข้าหา {pc(a.forever)} ในปีที่ 10</>}</p>
        <p><b>Worth today</b> = Cash flow ÷ {up(a.wacc)} ยกกำลังจำนวนปี</p>
      </>} />
    <div className="val-split">
      <Sum rows={sum} note={`${Math.round((r.terminal / r.enterprise) * 100)}% ของ Enterprise value มาจาก Terminal value ยิ่งสัดส่วนนี้สูง ผลยิ่งขึ้นกับ WACC และ Growth forever`} info={<>
        <p><b>Enterprise value</b> คือมูลค่าของทั้งกิจการ เป็นของทั้งเจ้าหนี้และผู้ถือหุ้น</p>
        <p><b>Equity value</b> คือส่วนของผู้ถือหุ้น หลังบวกเงินสดและหักหนี้{firm.minority > 0 && " รวมถึงหักส่วนของผู้ถือหุ้นรายอื่นในบริษัทลูก (Minority interest) ตามมูลค่าทางบัญชี"}</p>
        <p><b>Margin of safety</b> ลดราคาลงอีก เผื่อตัวเลขที่คาดผิด</p>
      </>} />
      <WhatIf corner="WACC" caption="Price with the margin of safety, by growth forever (across) and WACC (down)" info="ราคาหลังหัก Margin of safety เมื่อเปลี่ยน WACC และ Growth forever"
        down={WACC_STEPS.map(s => a.wacc + s)} across={FOREVER_STEPS.map(s => a.forever + s)} downText={pc}
        at={(wacc, forever) => { const v = firmDcf({ ...input, wacc, forever }); return v?.equity > 0 ? v.share.price : null; }} price={price} />
    </div>
    <Sources items={sources(d, a, firm, start, big)} />
    <Limits>
      <li>เงินลงทุนระยะยาวที่ไม่ได้นับเป็นเงินสด เช่น พันธบัตรระยะยาวหรือหุ้นในบริษัทอื่น ถ้าบริษัทมีมาก ราคาที่ได้จะต่ำกว่าจริง</li>
      <li>หุ้นที่จ่ายให้พนักงาน กระแสเงินสดไม่ได้หักส่วนนี้ ราคาจึงอาจสูงไปในบริษัทที่จ่ายเป็นหุ้นมาก</li>
      <li>บริษัทที่ใช้มาตรฐานบัญชี IFRS บางแห่งไม่ได้หักดอกเบี้ยในกระแสเงินสดตั้งแต่แรก การบวกดอกเบี้ยกลับจึงทำให้สูงไปเล็กน้อย</li>
    </Limits>
  </>;
}

function sources(d, a, firm, start, big) {
  const latest = same(firm.last?.fcf, a.fcf), average = !latest && same(firm.average, a.fcf), ownWacc = !same(firm.wacc, a.wacc);
  const c = d.capital, year = f => f?.date.slice(0, 4), taxText = c.tax ? `อัตราภาษีปี ${year(c.tax)}` : "อัตราภาษี 21% เพราะ Yahoo ไม่มีข้อมูล";
  return [
    { title: "Free cash flow", value: big(a.fcf),
      sum: latest ? `${big(firm.last.value)} + ${big(firm.interest)} × (1 − ${pc(firm.tax)})` : undefined,
      text: "กระแสเงินสดในงบหักดอกเบี้ยแล้ว จึงบวกกลับ โดยหักภาษีที่ดอกเบี้ยช่วยประหยัด เพื่อให้เป็นเงินของทั้งผู้ถือหุ้นและเจ้าหนี้",
      from: latest || average ? `${average ? `ค่าเฉลี่ย ${firm.averageYears} ปีล่าสุดของ` : ""}กระแสเงินสดอิสระจากงบปีบัญชีที่จบ ${firm.last.date}${c.interest ? ` ดอกเบี้ยปี ${year(c.interest)}` : " ไม่มีข้อมูลดอกเบี้ย"} และ${taxText}`
        : OWN + (firm.last ? ` (ปีบัญชีล่าสุดคือ ${big(firm.last.fcf)})` : "") },
    { title: "Growth rate", value: pc(a.growth) + " a year", ...growthSource(d, a, start), text: "ใช้รายได้ที่ผ่านมาเป็นจุดเริ่ม เท่ากับถือว่าสัดส่วนกระแสเงินสดต่อรายได้ไม่เปลี่ยน ใช้ค่าเดียวกับวิธี EPS and P/E" },
    { title: "Cost of equity", value: pc(firm.costEquity), sum: `${pc(firm.riskFree, 2)} + ${firm.beta.toFixed(2)} × ${pc(PREMIUM)}`,
      text: "ผลตอบแทนที่ผู้ถือหุ้นต้องการ (CAPM) คือผลตอบแทนที่แทบไม่มีความเสี่ยง บวกค่าชดเชยความเสี่ยงของตลาดคูณ beta",
      from: `${d.rates.riskFree ? "ผลตอบแทนพันธบัตรสหรัฐ 10 ปี (^TNX)" : "ผลตอบแทนพันธบัตรสมมติ เพราะดึงค่าล่าสุดไม่ได้"} · ${firm.rawBeta == null ? "ไม่มี beta จึงใช้ 1" : `beta ${firm.rawBeta.toFixed(2)} จาก Yahoo${firm.rawBeta !== firm.beta ? ` จำกัดไว้ในช่วง ${BETA.join("–")}` : ""}`} · ค่าชดเชยความเสี่ยงของตลาด ${pc(PREMIUM)} เป็นค่าที่แอปสมมติ` },
    { title: "Cost of debt after tax", value: pc(firm.costDebt * (1 - firm.tax)), sum: `${pc(firm.costDebt, 2)} × (1 − ${pc(firm.tax)})`,
      text: "ดอกเบี้ยนำไปหักภาษีได้ ต้นทุนจริงของหนี้จึงต่ำกว่าอัตราดอกเบี้ย",
      from: `${firm.paid == null ? "ไม่มีข้อมูลดอกเบี้ย จึงใช้ผลตอบแทนพันธบัตร" : `ดอกเบี้ย ÷ หนี้ ในงบปี ${year(c.interest)} ได้ ${pc(firm.paid, 2)}${firm.costDebt > firm.paid ? " แต่กู้ใหม่ตอนนี้ไม่น่าถูกกว่าพันธบัตรรัฐบาล จึงใช้ผลตอบแทนพันธบัตร" : firm.costDebt < firm.paid ? ` จำกัดไว้ที่ ${pc(firm.costDebt)}` : ""}`} · ${taxText}` },
    { title: "WACC", value: pc(a.wacc), sum: ownWacc ? undefined : `${pc(1 - firm.debtShare)} × ${pc(firm.costEquity)} + ${pc(firm.debtShare)} × ${pc(firm.costDebt * (1 - firm.tax))}`,
      text: "เฉลี่ยต้นทุนของหุ้นและหนี้ ตามสัดส่วนมูลค่าตลาดของหุ้นกับหนี้",
      from: ownWacc ? OWN + ` (ที่แอปคำนวณได้คือ ${pc(firm.wacc)})` : `Market cap ${fmtBig(d.valuation.marketCap, d.currency === "GBp" ? "GBP" : d.currency)} และหนี้ ${big(firm.debt)}` },
    { title: "Net debt and shares", value: big(firm.debt + firm.minority - firm.cash), sum: `${big(firm.debt)}${firm.minority > 0 ? ` + ${big(firm.minority)}` : ""} − ${big(firm.cash)}`,
      text: "ค่าติดลบคือมีเงินสดมากกว่าหนี้ เงินสดรวมเงินลงทุนระยะสั้น",
      from: `งบดุลล่าสุด${c.debt ? ` ณ ${c.debt.date}` : ""} และจำนวนหุ้นทุกประเภทจาก Yahoo Finance` },
    { title: "Growth forever and margin of safety", value: `${pc(a.forever)}, ${pc(a.margin)}`, from: `Growth forever: ${a.forever === FOREVER ? "ค่าเริ่มต้นของแอป ปรับได้ด้านบน" : OWN} · Margin of safety: ${a.margin === 0.25 ? "ค่าเริ่มต้นของแอป ปรับได้ด้านบน" : OWN}`,
      text: "เป็นตัวเลขที่คุณเลือก จึงใช้เหมือนกันทุกหุ้น" },
  ];
}
