// ---------- Performance (yearly TWR, MWR/XIRR, benchmark what-if) ----------
import { fetchHistory } from "./api.js";
import { txSymbol, makeConverter } from "./assets.js";
import { totalPaid, netProceeds } from "./portfolio.js";
import { isRatioSplit, splitFactor } from "./splits.js";

const FX = "THB=X"; // THB per USD

export const BENCHMARKS = ["QQQ", "VOO"];

// XIRR: internal rate of return for dated cash flows (negative = money in), via bisection
export function xirr(flows) {
  if (flows.length < 2) return null;
  const t0 = flows[0].date;
  const yrs = f => (f.date - t0) / (365.25 * 86400000);
  const npv = r => flows.reduce((s, f) => s + f.amount / Math.pow(1 + r, yrs(f)), 0);
  let lo = -0.999, hi = 10, flo = npv(lo), fhi = npv(hi);
  if (isNaN(flo) || isNaN(fhi) || flo * fhi > 0) return null;
  for (let i = 0; i < 200; i++) {
    const mid = (lo + hi) / 2, fm = npv(mid);
    if (Math.abs(fm) < 1e-7) return mid;
    if (flo * fm < 0) { hi = mid; fhi = fm; } else { lo = mid; flo = fm; }
  }
  return (lo + hi) / 2;
}

// Everything is valued in the portfolio's base currency: trades at their trade-date rate (or the
// rate stored on the transaction), daily holding values and benchmarks at that day's THB=X close.
export async function computePerformance(txs, base = "USD") {
  const tickerOf = {};
  for (const t of txs) tickerOf[txSymbol(t)] = t.ticker;
  const tickers = Object.keys(tickerOf); // quote symbols held at some point
  const symbols = [...new Set([...tickers, ...BENCHMARKS, FX])];
  // From just before the first trade, and at least 13 months back: the dividend forecast repeats the last year
  const fromISO = new Date(Math.min(txs[0].date.getTime() - 7 * 86400000, Date.now() - 400 * 86400000)).toISOString().slice(0, 10);

  // Fetch daily history for every symbol (portfolio + benchmarks)
  const results = await Promise.allSettled(symbols.map(s => fetchHistory(s, fromISO)));
  const failed = symbols.filter((s, i) => results[i].status === "rejected");
  if (failed.length) throw new Error("no price history for: " + failed.map(s => tickerOf[s] || s).join(", "));
  const priceMap = {}, rawMap = {}, divMap = {}, ccyOf = {};
  symbols.forEach((s, i) => {
    priceMap[s] = new Map(results[i].value.series.map(x => [x.date, x.close]));
    rawMap[s] = new Map(results[i].value.series.map(x => [x.date, x.raw ?? x.close])); // not adjusted for dividends
    divMap[s] = results[i].value.dividends || [];
    ccyOf[s] = results[i].value.currency === "THB" ? "THB" : "USD";
  });

  // Live quotes for today's values (fall back to last close)
  let quotes = {};
  try {
    const r = await fetch("/api/quotes?symbols=" + encodeURIComponent(symbols.join(",")));
    if (r.ok) quotes = (await r.json()).quotes || {};
  } catch { /* use last closes */ }
  const fxSeries = results[symbols.indexOf(FX)].value.series;
  const cv = makeConverter(base, fxSeries, quotes[FX]?.price);

  // Trading-day timeline (VOO trades every US market day); carry prices forward over gaps
  const days = [...priceMap.VOO.keys()].sort();
  const alignTo = map => { let last = null; return days.map(d => (map.has(d) ? (last = map.get(d)) : last)); };
  const aligned = Object.fromEntries(symbols.map(s => [s, alignTo(priceMap[s])]));
  const raw = Object.fromEntries(tickers.map(s => [s, alignTo(rawMap[s])]));
  // Quote currency → base currency factor for symbol s on day i (null i = today's live rate)
  const factor = (s, i) => {
    if (ccyOf[s] === base) return 1;
    const r = i == null ? cv.live : (aligned[FX][i] || cv.live);
    return ccyOf[s] === "USD" ? r : 1 / r;
  };
  const lastPrice = s => (quotes[s]?.price ?? aligned[s][days.length - 1]) * factor(s, null);
  const rollIdx = d => { // first trading day >= d (clamped to last)
    let lo = 0, hi = days.length - 1, ans = days.length - 1;
    while (lo <= hi) { const m = (lo + hi) >> 1; if (days[m] >= d) { ans = m; hi = m - 1; } else lo = m + 1; }
    return ans;
  };

  // Yahoo's price history is split-adjusted backwards (pre-split closes divided by the ratio), so
  // units are counted on today's basis: a trade's units × every later split of that symbol.
  const ratioSplits = txs.filter(isRatioSplit);
  const laterSplitFactor = t => ratioSplits
    .filter(s => s.date > t.date && txSymbol(s) === txSymbol(t))
    .reduce((f, s) => f * splitFactor(s), 1);

  // External flows & share changes per trading day (weekend trades roll to next session)
  const flowByIdx = new Map(), deltaByIdx = new Map(), totalPaidByIdx = new Map(), symFlowByIdx = new Map();
  for (const t of txs) {
    const idx = rollIdx(t.date.toISOString().slice(0, 10));
    if (isRatioSplit(t)) continue; // no money moves, and units are already on today's basis
    const isSell = t.action === "Sell";
    // money out of pocket for buys; money back for sells (net proceeds, after the fee)
    const flow = cv.tx(t, isSell ? -netProceeds(t) : totalPaid(t));
    flowByIdx.set(idx, (flowByIdx.get(idx) || 0) + flow);
    // "Net invested" chart line = buy Total paid − sell Net proceeds (Split rows excluded)
    const ni = cv.tx(t, isSell ? -netProceeds(t) : t.action === "Split" ? 0 : totalPaid(t));
    totalPaidByIdx.set(idx, (totalPaidByIdx.get(idx) || 0) + ni);
    const dm = deltaByIdx.get(idx) || new Map();
    const sym = txSymbol(t);
    const sf = symFlowByIdx.get(idx) || new Map();
    sf.set(sym, (sf.get(sym) || 0) + flow);
    symFlowByIdx.set(idx, sf);
    const units = (t.shares || 0) * laterSplitFactor(t);
    dm.set(sym, (dm.get(sym) || 0) + (isSell ? -units : units));
    deltaByIdx.set(idx, dm);
  }
  const firstFlowIdx = Math.min(...flowByIdx.keys());

  // Dividend events per trading day (portfolio tickers only)
  const divByIdx = new Map();
  for (const s of tickers) for (const d of divMap[s]) {
    const idx = rollIdx(d.date);
    if (!divByIdx.has(idx)) divByIdx.set(idx, []);
    divByIdx.get(idx).push({ sym: s, amount: d.amount });
  }

  // Walk the timeline: daily-linked TWR (per year + overall), benchmark mirroring,
  // XIRR flows, daily value series for the chart, risk stats, dividend accrual
  const sharesNow = new Map();
  const benchShares = Object.fromEntries(BENCHMARKS.map(b => [b, 0]));
  const yearTWR = {}, etfYearTWR = Object.fromEntries(BENCHMARKS.map(b => [b, {}]));
  const xirrFlows = [], chart = [], dailyR = [], divBySym = {}, divByYear = {}, divEvents = [];
  // Daily P/L per symbol, one entry per chart point: price change, dividends, and the money at work
  const contrib = Object.fromEntries(tickers.map(s => [s, { ticker: tickerOf[s], price: [], div: [], cap: [] }]));
  const worth = {};
  let twr = 1, prevV = 0, cumFlow = 0, cumTotalPaid = 0, ddIndex = 1, ddPeak = 1, maxDD = 0;

  for (let i = 0; i < days.length; i++) {
    const year = days[i].slice(0, 4);
    const F = flowByIdx.get(i) || 0;
    const dm = deltaByIdx.get(i);
    if (dm) for (const [sym, ds] of dm) sharesNow.set(sym, (sharesNow.get(sym) || 0) + ds);
    if (F) {
      cumFlow += F;
      for (const b of BENCHMARKS) { const p = aligned[b][i]; if (p) benchShares[b] += F / (p * factor(b, i)); }
      xirrFlows.push({ date: new Date(days[i]), amount: -F });
    }
    cumTotalPaid += totalPaidByIdx.get(i) || 0;
    const divs = divByIdx.get(i);
    if (divs) for (const dv of divs) {
      const sh = sharesNow.get(dv.sym) || 0;
      if (sh > 1e-9) {
        const amt = sh * dv.amount * factor(dv.sym, i), name = tickerOf[dv.sym];
        divBySym[name] = (divBySym[name] || 0) + amt;
        divByYear[year] = divByYear[year] || {};
        divByYear[year][name] = (divByYear[year][name] || 0) + amt;
        divEvents.push({ d: days[i], sym: name, symbol: dv.sym, shares: sh, perShare: dv.amount * factor(dv.sym, i), amount: amt });
      }
    }
    let V = 0;
    for (const [sym, sh] of sharesNow) {
      if (sh > 1e-9) { const p = aligned[sym][i]; if (p) V += sh * p * factor(sym, i); }
    }
    if (i >= firstFlowIdx) {
      const sf = symFlowByIdx.get(i);
      for (const s of tickers) {
        const c = contrib[s], cap = (worth[s] || 0) + (sf?.get(s) || 0), sh = sharesNow.get(s) || 0, p = raw[s][i];
        // No price yet: carry the money at cost instead of showing a loss
        const now = sh > 1e-9 ? (p ? sh * p * factor(s, i) : cap) : 0;
        c.price.push(now - cap); c.cap.push(Math.max(0, cap)); c.div.push(0);
        worth[s] = now;
      }
      if (divs) for (const dv of divs) {
        const sh = sharesNow.get(dv.sym) || 0, d = contrib[dv.sym].div;
        if (sh > 1e-9) d[d.length - 1] += sh * dv.amount * factor(dv.sym, i);
      }
    }
    const twrBefore = twr;
    const base = prevV + F;
    if (base > 1e-9 && (prevV > 1e-9 || F > 0)) {
      const f = V / base;
      if (isFinite(f) && f > 0) {
        twr *= f; yearTWR[year] = (yearTWR[year] || 1) * f;
        dailyR.push({ d: days[i], r: f - 1 });
        ddIndex *= f; if (ddIndex > ddPeak) ddPeak = ddIndex;
        maxDD = Math.min(maxDD, ddIndex / ddPeak - 1);
      }
    }
    if (i > firstFlowIdx) {
      for (const b of BENCHMARKS) {
        const p0 = aligned[b][i - 1], p1 = aligned[b][i];
        if (p0 && p1) etfYearTWR[b][year] = (etfYearTWR[b][year] || 1) * ((p1 * factor(b, i)) / (p0 * factor(b, i - 1)));
      }
    }
    if (i >= firstFlowIdx) {
      // Benchmark price in base currency today and on the previous session (the first point has
      // no previous: its own close, so the benchmarks start where the portfolio's first flow is)
      const bp = (b, j) => (aligned[b][j] || 0) * factor(b, j);
      const prev = i > firstFlowIdx ? i - 1 : i;
      chart.push({
        d: days[i], v: V, inv: cumTotalPaid, f: F,
        qqq: benchShares.QQQ * bp("QQQ", i),
        voo: benchShares.VOO * bp("VOO", i),
        // TWR index after / before this day, and benchmark prices for time-weighted comparisons
        twr, tp: twrBefore,
        qqqP: bp("QQQ", i), qqqPp: bp("QQQ", prev),
        vooP: bp("VOO", i), vooPp: bp("VOO", prev),
      });
    }
    prevV = V;
  }

  // Risk stats from the daily TWR factors
  const meanR = dailyR.reduce((s, x) => s + x.r, 0) / (dailyR.length || 1);
  const vol = dailyR.length > 1
    ? Math.sqrt(dailyR.reduce((s, x) => s + (x.r - meanR) ** 2, 0) / (dailyR.length - 1)) * Math.sqrt(252)
    : null;
  let best = null, worst = null;
  for (const x of dailyR) {
    if (!best || x.r > best.r) best = x;
    if (!worst || x.r < worst.r) worst = x;
  }
  const divTotal = Object.values(divBySym).reduce((s, v) => s + v, 0);

  // Today's values
  let myValue = 0;
  for (const [sym, sh] of sharesNow) if (sh > 1e-9) myValue += sh * lastPrice(sym);
  const netInvested = [...flowByIdx.values()].reduce((s, v) => s + v, 0);
  const today = new Date();
  const yearsSpan = (today - new Date(days[firstFlowIdx])) / (365.25 * 86400000);

  const mine = { name: "My portfolio", value: myValue, mwr: xirr([...xirrFlows, { date: today, amount: myValue }]) };
  const bench = BENCHMARKS.map(b => {
    const value = benchShares[b] * lastPrice(b);
    return { name: b, value, mwr: xirr([...xirrFlows, { date: today, amount: value }]) };
  });

  return {
    yearTWR, etfYearTWR, twr,
    twrAnnual: yearsSpan > 0 ? Math.pow(twr, 1 / yearsSpan) - 1 : null,
    mine, bench, netInvested, yearsSpan,
    since: days[firstFlowIdx], currentYear: String(today.getUTCFullYear()),
    chart, maxDD, vol, best, worst, divBySym, divByYear, divEvents, divTotal, base, contrib,
    divHist: Object.fromEntries(tickers.map(s => [s, { currency: ccyOf[s], events: divMap[s] }])),
  };
}

// ---------- Range statistics (used by the chart header) ----------
const YEAR_MS = 365.25 * 86400000;
const periodFromRate = (r, yrs) => (r == null ? null : Math.pow(1 + r, yrs) - 1);

/**
 * Money-weighted stats for a slice of the chart. `prev` is the chart point just before the slice
 * (null when the slice starts at the first trade): its closing value counts as money put in at the
 * start, every flow inside the slice as it happened, the last value as money taken out at the end.
 * Same flows for the QQQ / VOO mirrors.
 */
export function rangeMWR(pts, prev) {
  if (pts.length < 2) return null;
  const a = prev || pts[0], b = pts[pts.length - 1];
  const yrs = (new Date(b.d) - new Date(a.d)) / YEAR_MS;
  const flowsIn = pts.filter(p => p.f).map(p => ({ date: new Date(p.d), amount: -p.f }));
  const added = flowsIn.reduce((s, f) => s - f.amount, 0);
  const one = key => {
    const start = prev ? prev[key] : 0;
    const flows = [{ date: new Date(a.d), amount: -start }, ...flowsIn, { date: new Date(b.d), amount: b[key] }];
    const rate = yrs > 0 ? xirr(flows) : null;
    return { start, end: b[key], profit: b[key] - start - added, rate, period: periodFromRate(rate, yrs) };
  };
  return { yrs, added, mine: one("v"), qqq: one("qqq"), voo: one("voo") };
}

/** Time-weighted stats for a slice: chained daily returns from the close before the first day. */
export function rangeTWR(pts) {
  if (pts.length < 2) return null;
  const a = pts[0], b = pts[pts.length - 1];
  const yrs = (new Date(b.d) - new Date(a.d)) / YEAR_MS;
  const ann = r => (yrs >= 1 && r != null ? Math.pow(1 + r, 1 / yrs) - 1 : null);
  const ret = (end, start) => (start > 0 ? end / start - 1 : null);
  const mine = ret(b.twr, a.tp), qqq = ret(b.qqqP, a.qqqPp), voo = ret(b.vooP, a.vooPp);
  return { yrs, mine, qqq, voo, mineAnn: ann(mine), qqqAnn: ann(qqq), vooAnn: ann(voo) };
}

/**
 * What each ticker added or cost over part of the chart. `pts` is a slice of `chart` (filterChart).
 *   price + div = pl, in the base currency (dividends before tax, currency moves included)
 *   contrib = pl ÷ the portfolio's average money at work in the range; adds up to `ret`
 *   own     = the ticker's own time-weighted return on the days it was held
 */
export function attribution(contrib, chart, pts) {
  const from = chart.indexOf(pts[0]), to = chart.indexOf(pts[pts.length - 1]);
  const sum = a => { let s = 0; for (let i = from; i <= to; i++) s += a[i]; return s; };
  const list = Object.entries(contrib);
  const avgCap = list.reduce((s, [, c]) => s + sum(c.cap), 0) / (to - from + 1);
  const rows = list.map(([symbol, c]) => {
    const price = sum(c.price), div = sum(c.div), pl = price + div;
    let held = 0, own = 1;
    for (let i = from; i <= to; i++) if (c.cap[i] > 0.005) { held++; own *= Math.max(0, 1 + (c.price[i] + c.div[i]) / c.cap[i]); }
    return { symbol, ticker: c.ticker, price, div, pl, held, contrib: avgCap > 0 ? pl / avgCap * 100 : null, own: held ? (own - 1) * 100 : null };
  }).filter(r => r.held || Math.abs(r.pl) > 0.005).sort((a, b) => b.pl - a.pl);
  const total = rows.reduce((s, r) => s + r.pl, 0);
  return { rows, total, ret: avgCap > 0 ? total / avgCap * 100 : null, from: pts[0].d, to: pts[pts.length - 1].d };
}

/** Monthly TWR returns: { "2024": { 0: r, 1: r … }, … } for the portfolio and both benchmarks. */
export function monthlyReturns(chart) {
  const out = { mine: {}, QQQ: {}, VOO: {} };
  let i = 0;
  while (i < chart.length) {
    const ym = chart[i].d.slice(0, 7);
    let j = i;
    while (j + 1 < chart.length && chart[j + 1].d.startsWith(ym)) j++;
    const [y, m] = [ym.slice(0, 4), +ym.slice(5) - 1];
    const put = (k, r) => { if (r != null && isFinite(r)) (out[k][y] ||= {})[m] = r; };
    put("mine", chart[i].tp > 0 ? chart[j].twr / chart[i].tp - 1 : null);
    put("QQQ", chart[i].qqqPp > 0 ? chart[j].qqqP / chart[i].qqqPp - 1 : null);
    put("VOO", chart[i].vooPp > 0 ? chart[j].vooP / chart[i].vooPp - 1 : null);
    i = j + 1;
  }
  return out;
}

// ---------- Risk metrics ----------
const TRADING_DAYS = 252;
const DAY_MS = 86400000;

/** Daily returns for one subject of the chart: "mine" (TWR index), "QQQ" or "VOO" (price in base currency). */
export function dailyReturns(chart, subject = "mine") {
  const k = subject === "mine" ? null : subject.toLowerCase();
  return chart.map(p => {
    const end = k ? p[k + "P"] : p.twr, start = k ? p[k + "Pp"] : p.tp;
    const r = start > 0 && end > 0 ? end / start - 1 : 0;
    return { d: p.d, r: isFinite(r) ? r : 0 };
  });
}

const FLAT = 5e-5; // a move that shows as 0.00%

/**
 * Runs of consecutive up / down days. A flat day (market holiday for everything held, 0.00%) neither
 * extends nor breaks a run. `rets` should not include the first purchase day: it has no previous close.
 * → { current, up, down, days }: the latest run and the longest of each kind (most recent one on a tie),
 *   each { dir: 1 | -1, days, from, to, ret } or null; and per day { d, r, dir, n } where n is how
 *   many days its run had lasted by then (0 on a flat day).
 */
export function streakStats(rets) {
  let current = null, up = null, down = null;
  const days = [];
  for (const { d, r } of rets) {
    const dir = dayDir(r);
    if (!dir) { days.push({ d, r, dir, n: 0 }); continue; }
    if (current?.dir === dir) { current.days++; current.to = d; current.ret = (1 + current.ret) * (1 + r) - 1; }
    else current = { dir, days: 1, from: d, to: d, ret: r };
    days.push({ d, r, dir, n: current.days });
    if (dir > 0) { if (!up || current.days >= up.days) up = current; }
    else if (!down || current.days >= down.days) down = current;
  }
  return { current, up, down, days };
}
/** 1 = up day, -1 = down day, 0 = flat */
const dayDir = r => (r >= FLAT ? 1 : r <= -FLAT ? -1 : 0);

/** Drawdown walk over daily returns: underwater series, deepest drop, longest time below a peak. */
export function drawdownStats(rets) {
  let idx = 1, peak = 1, peakD = rets[0]?.d, cur = null;
  let worst = { dd: 0 }, longest = null;
  const close = (endD, recovered) => {
    if (!cur) return;
    const days = Math.round((new Date(endD) - new Date(cur.peak)) / DAY_MS);
    if (cur.dd < worst.dd) worst = { ...cur, recovered: recovered ? endD : null };
    if (!longest || days > longest.days) longest = { peak: cur.peak, end: endD, recovered, days, dd: cur.dd };
  };
  const series = rets.map(({ d, r }) => {
    idx *= 1 + r;
    if (idx >= peak - 1e-12) {
      close(d, true);
      peak = idx; peakD = d; cur = null;
      return { d, dd: 0 };
    }
    const dd = idx / peak - 1;
    if (!cur) cur = { dd, peak: peakD, trough: d };
    else if (dd < cur.dd) { cur.dd = dd; cur.trough = d; }
    return { d, dd };
  });
  if (cur) close(rets[rets.length - 1].d, false);
  return { series, worst, longest, current: series.length ? series[series.length - 1].dd : 0 };
}

const mean = a => a.reduce((s, x) => s + x, 0) / (a.length || 1);

/**
 * Risk numbers for a slice of the chart. rf = annual risk-free rate (e.g. 0.04), bench = "QQQ" | "VOO"
 * for beta / alpha. Ratios use daily returns annualized with 252 trading days.
 */
export function riskMetrics(chart, { subject = "mine", bench = "VOO", rf = 0, from = null } = {}) {
  if (chart.length < 3) return null;
  const rets = dailyReturns(chart, subject);
  const r = rets.map(x => x.r), n = r.length;
  const rfD = Math.pow(1 + rf, 1 / TRADING_DAYS) - 1;
  const m = mean(r);
  const sd = Math.sqrt(r.reduce((s, x) => s + (x - m) ** 2, 0) / (n - 1));
  const downside = Math.sqrt(r.reduce((s, x) => s + Math.min(0, x - rfD) ** 2, 0) / n);
  const dd = drawdownStats(rets);

  const total = r.reduce((p, x) => p * (1 + x), 1) - 1;
  // Years from the range start to now, the same span the Performance page annualizes over
  const yrs = (Date.now() - new Date(from || chart[0].d)) / (365.25 * DAY_MS);
  const cagr = yrs > 0 && total > -1 ? Math.pow(1 + total, 1 / yrs) - 1 : null;

  const b = dailyReturns(chart, bench).map(x => x.r), mb = mean(b);
  const varB = b.reduce((s, x) => s + (x - mb) ** 2, 0) / (n - 1);
  const cov = r.reduce((s, x, i) => s + (x - m) * (b[i] - mb), 0) / (n - 1);
  const beta = varB > 0 ? cov / varB : null;

  let best = null, worst = null;
  rets.forEach((x, i) => {
    if (i === 0 && subject !== "mine") return; // benchmarks have no return on the first point
    if (!best || x.r > best.r) best = x;
    if (!worst || x.r < worst.r) worst = x;
  });

  return {
    yrs, total, cagr, dd,
    vol: sd * Math.sqrt(TRADING_DAYS),
    sharpe: sd > 0 ? (m - rfD) / sd * Math.sqrt(TRADING_DAYS) : null,
    sortino: downside > 0 ? (m - rfD) / downside * Math.sqrt(TRADING_DAYS) : null,
    calmar: cagr != null && dd.worst.dd < 0 ? cagr / -dd.worst.dd : null,
    beta,
    // Jensen's alpha: excess return not explained by the benchmark exposure, annualized
    alpha: beta == null ? null : ((m - rfD) - beta * (mb - rfD)) * TRADING_DAYS,
    corr: varB > 0 && sd > 0 ? cov / (Math.sqrt(varB) * sd) : null,
    best, worst,
  };
}

// Chart range selection (all / ytd / 6m / 3m / 1y / 3y / 5y / "y:<year>")
export function filterChart(chart, range) {
  if (!chart.length || range === "all") return chart;
  let filtered;
  if (range.startsWith("y:")) {
    const y = range.slice(2);
    filtered = chart.filter(p => p.d.startsWith(y));
  } else {
    const last = new Date(chart[chart.length - 1].d);
    let from;
    if (range === "ytd") from = last.getUTCFullYear() + "-01-01";
    else {
      const d = new Date(last);
      const n = parseInt(range, 10) || 3;
      d.setUTCMonth(d.getUTCMonth() - (range.endsWith("y") ? n * 12 : n));
      from = d.toISOString().slice(0, 10);
    }
    filtered = chart.filter(p => p.d >= from);
  }
  return filtered.length > 1 ? filtered : chart; // fall back if the range has no data
}

