// ---------- Insight mode: formatting and the "at a glance" lines (pure) ----------
const SYMBOLS = { USD: "$", THB: "฿", EUR: "€", GBP: "£", JPY: "¥" };
// Yahoo quotes London, Johannesburg and Tel Aviv prices in hundredths, but their market value in the whole currency
const MAJOR = { GBp: "GBP", ZAc: "ZAR", ILA: "ILS" };
export const majorCcy = c => MAJOR[c] || c;

const withCcy = (n, ccy, body) => (n < 0 ? "-" : "") + (SYMBOLS[ccy] ?? (ccy ? ccy + " " : "")) + body;
export const fmtPrice = (n, ccy) => n == null ? "–"
  : withCcy(n, ccy, Math.abs(n).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
/** 4962812690432 → $4.96T */
export function fmtBig(n, ccy) {
  if (n == null) return "–";
  const a = Math.abs(n);
  const [div, unit] = [[1e12, "T"], [1e9, "B"], [1e6, "M"], [1e3, "K"], [1, ""]].find(([d]) => a >= d * 0.999995) || [1, ""];
  return withCcy(n, ccy, (a / div).toFixed(2) + unit);
}
export const fmtRatioX = n => n == null ? "–" : n.toFixed(2) + "×";
/** A share given as a fraction: 0.25 → 25.00% */
export const fmtShare = n => n == null ? "–" : (n * 100).toFixed(2) + "%";

/** Change in % from `before` to `now`; null when it started at zero or a loss. */
export const growthOf = (now, before) => now == null || before == null || before <= 0 ? null : (now / before - 1) * 100;

/** The last fiscal year's free cash flow as a share of the market value; null without both, or the exchange rate between them. */
export function fcfYield(d) {
  const flow = d.health?.freeCashflow, worth = d.valuation?.marketCap;
  const rate = !d.financialCurrency || d.financialCurrency === majorCcy(d.currency) ? 1 : d.rates?.major;
  return d.fund || flow == null || !(worth > 0) || !(rate > 0) ? null : (flow * rate) / worth;
}

/** Middle, lowest and highest P/E of the past, and since when; null with fewer than three. The middle one, as a year with hardly any profit can be in the thousands. */
export function peStats(history) {
  if (!(history?.length >= 3)) return null;
  const v = history.map(p => p.pe).sort((a, b) => a - b), m = v.length >> 1;
  return { median: v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2, low: v[0], high: v.at(-1), since: history[0].date.slice(0, 4) };
}

/** Shares of revenue in each period: [{ date, gross, operating, net, fcf }], null where a figure is missing. */
export const marginRows = rows => rows.map(r => {
  const of = k => (r.revenue > 0 && r[k] != null ? r[k] / r.revenue : null);
  return { date: r.date, gross: of("grossProfit"), operating: of("operatingIncome"), net: of("netIncome"), fcf: of("freeCashFlow") };
});

const pct = n => Math.abs(n).toFixed(1) + "%";

/**
 * Facts worth seeing first, in Thai: [{ id, tone: "good" | "bad" | "info", text }]. They restate Yahoo's figures; a
 * line is left out when its figure is missing. Up is "good" and down "bad" only for the company's own results;
 * price and valuation are always "info", since high or low is not good or bad by itself.
 */
export function highlights(d, price) {
  const out = [];
  const add = (id, tone, text) => out.push({ id, tone, text });
  const updown = v => (v >= 0 ? "good" : "bad");
  const { growth: g, margins: m, health: h, valuation: v, trading: t, analysts: a, earnings: e, dividend: div } = d;

  if (g.revenue != null) add("revenue", updown(g.revenue), `รายได้ไตรมาสล่าสุด${g.revenue >= 0 ? "โต" : "ลดลง"} ${pct(g.revenue * 100)} จากปีก่อน`);
  if (g.eps != null) add("eps", updown(g.eps), `กำไรต่อหุ้นไตรมาสล่าสุด${g.eps >= 0 ? "โต" : "ลดลง"} ${pct(g.eps * 100)} จากปีก่อน`);
  if (m.net != null) add("margin", updown(m.net), m.net >= 0 ? `ขายได้ 100 เหลือเป็นกำไรสุทธิ ${(m.net * 100).toFixed(1)}` : `ยังขาดทุน: ขายได้ 100 ขาดทุน ${(-m.net * 100).toFixed(1)}`);
  if (h.freeCashflow != null && !d.fund) add("fcf", updown(h.freeCashflow), h.freeCashflow >= 0
    ? `กระแสเงินสดอิสระปีบัญชีล่าสุดเป็นบวก ${fmtBig(h.freeCashflow, d.financialCurrency)}${fcfYield(d) != null ? ` คิดเป็น ${pct(fcfYield(d) * 100)} ของ market cap` : ""}` : `กระแสเงินสดอิสระปีบัญชีล่าสุดติดลบ ${fmtBig(-h.freeCashflow, d.financialCurrency)}`);
  if (e.history.length) {
    const known = e.history.filter(x => x.estimate != null), beat = known.filter(x => x.actual > x.estimate).length;
    if (known.length) add("beat", "info", `กำไรต่อหุ้นดีกว่าที่นักวิเคราะห์คาด ${beat} จาก ${known.length} ไตรมาสล่าสุด`);
  }
  if (v.pe != null && v.forwardPe != null) add("pe", "info", `P/E ${v.pe.toFixed(1)} เท่า และ ${v.forwardPe.toFixed(1)} เท่าเมื่อใช้กำไรที่คาดในปีหน้า`);
  if (price != null && t.high52 > 0) add("range", "info", price >= t.high52 ? "ราคาอยู่ที่จุดสูงสุดในรอบ 52 สัปดาห์"
    : `ราคาต่ำกว่าจุดสูงสุดในรอบ 52 สัปดาห์ ${pct((1 - price / t.high52) * 100)}`);
  if (price != null && t.ma200 > 0) add("trend", "info", `ราคา${price >= t.ma200 ? "สูง" : "ต่ำ"}กว่าค่าเฉลี่ย 200 วัน ${pct((price / t.ma200 - 1) * 100)}`);
  if (price > 0 && a?.mean != null) add("target", "info", `เป้าราคาเฉลี่ยของนักวิเคราะห์${a.count ? ` ${a.count} ราย` : ""}${a.mean >= price ? "สูง" : "ต่ำ"}กว่าราคาตอนนี้ ${pct((a.mean / price - 1) * 100)}`);
  if (div.yield > 0) add("dividend", "info", `ปันผลประมาณ ${(div.yield * 100).toFixed(2)}% ต่อปี`);
  return out;
}

// ---------- Axes of the price chart ----------
/** Round steps covering lo..hi, about `n` of them. */
export function axisSteps(lo, hi, n = 4) {
  const span = hi - lo || Math.abs(hi) || 1, p = 10 ** Math.floor(Math.log10(span / n));
  const step = [1, 2, 2.5, 5, 10].map(k => k * p).find(s => span / s <= n + 1);
  const from = Math.floor(lo / step + 1e-9), to = Math.ceil(hi / step - 1e-9);
  return Array.from({ length: to - from + 1 }, (_, i) => (from + i) * step);
}

/**
 * Left edges for labels of these widths, each as near its centre as fits in 0 … width with `gap` between them. centers
 * ascend. null when they can't fit side by side.
 */
export function spreadLabels(centers, widths, width, gap) {
  if (widths.reduce((sum, w) => sum + w, gap * (widths.length - 1)) > width) return null;
  const left = centers.map((c, i) => c - widths[i] / 2);
  left.forEach((_, i) => { left[i] = Math.max(left[i], i ? left[i - 1] + widths[i - 1] + gap : 0); });
  for (let i = left.length - 1; i >= 0; i--) left[i] = Math.min(left[i], i < left.length - 1 ? left[i + 1] - gap - widths[i] : width - widths[i]);
  return left;
}

const MIN = 60e3;
const formats = {};
/** Date and time of an instant in a time zone, as numbers and short names. */
export function zoned(t, tz) {
  formats[tz] ||= new Intl.DateTimeFormat("en-GB", { timeZone: tz, hourCycle: "h23", weekday: "short", day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
  const p = Object.fromEntries(formats[tz].formatToParts(t).map(x => [x.type, x.value]));
  return { weekday: p.weekday, day: +p.day, month: p.month.slice(0, 3), year: +p.year, hour: +p.hour, minute: +p.minute, time: `${p.hour}:${p.minute}` };
}

/** Clock times across one trading session, at the finest of 15 min … 2 h that gives at most `max`: [{ t, label }] */
export function sessionTicks({ start, end }, tz, max) {
  let out = [];
  for (const step of [15, 30, 60, 120]) {
    out = [];
    for (let t = Math.ceil(start / (15 * MIN)) * 15 * MIN; t <= end; t += 15 * MIN) {
      const z = zoned(t, tz);
      if ((z.hour * 60 + z.minute) % step === 0) out.push({ t, label: z.time });
    }
    if (out.length <= max) break;
  }
  return out;
}

const DAY_RANGES = ["5d", "1m", "3m"];
/**
 * Where a new day, month or quarter (by range) starts along points [{ t }], thinned evenly to at most `max`:
 * [{ i, label }]. January is labelled with its year and is kept when thinning.
 */
export function dateTicks(points, range, tz, max) {
  const byDay = DAY_RANGES.includes(range), all = [];
  let prev = null;
  points.forEach((p, i) => {
    const z = zoned(p.t, tz), key = `${z.year} ${z.month}` + (byDay ? " " + z.day : "");
    const starts = key !== prev;
    prev = key;
    if (!starts || (i === 0 && !byDay)) return; // the first month has usually begun before the chart
    if (range === "all" && !["Jan", "Apr", "Jul", "Oct"].includes(z.month)) return;
    const jan = !byDay && z.month === "Jan";
    all.push({ i, jan, label: jan ? String(z.year) : byDay ? (range === "5d" ? `${z.weekday} ${z.day}` : `${z.day} ${z.month}`) : z.month });
  });
  // Months and quarters are skipped so that the same ones come back every year
  const least = all.length / Math.max(1, max), even = byDay ? [] : range === "all" ? [1, 2, 4] : [1, 2, 3, 6, 12];
  const stride = even.find(n => n >= least) ?? Math.max(1, Math.ceil(least));
  const offset = Math.max(0, all.findIndex(x => x.jan)) % stride;
  return all.filter((_, k) => k % stride === offset).map(({ i, label }) => ({ i, label }));
}

// ---------- The pages of the Insight mode ----------
export const INSIGHT_VIEWS = [["insight", "Overview"], ["figures", "Key figures"], ["financials", "Financials"], ["analysts", "Analysts & earnings"],
  ["holdings", "Holdings"], ["news", "News"], ["compare", "Compare"], ["valuation", "Valuation"]];
const COMPANY_ONLY = ["financials", "analysts", "valuation"], FUND_ONLY = ["holdings"];
export const viewsFor = fund => INSIGHT_VIEWS.filter(([id]) => !(fund ? COMPANY_ONLY : FUND_ONLY).includes(id));
/** The page to show when the chosen one doesn't exist for this kind: a company's pages become a fund's holdings, and back. */
export const viewOf = (view, fund) => (viewsFor(fund).some(([id]) => id === view) ? view
  : fund && COMPANY_ONLY.includes(view) ? "holdings" : !fund && FUND_ONLY.includes(view) ? "financials" : "insight");
