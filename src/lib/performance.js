// ---------- Performance (yearly TWR, MWR/XIRR, benchmark what-if) ----------
import { fetchHistory } from "./api.js";
import { txSymbol, makeConverter } from "./assets.js";
import { totalPaid } from "./portfolio.js";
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
  const fromISO = new Date(txs[0].date.getTime() - 7 * 86400000).toISOString().slice(0, 10);

  // Fetch daily history for every symbol (portfolio + benchmarks)
  const results = await Promise.allSettled(symbols.map(s => fetchHistory(s, fromISO)));
  const failed = symbols.filter((s, i) => results[i].status === "rejected");
  if (failed.length) throw new Error("no price history for: " + failed.map(s => tickerOf[s] || s).join(", "));
  const priceMap = {}, divMap = {}, ccyOf = {};
  symbols.forEach((s, i) => {
    priceMap[s] = new Map(results[i].value.series.map(x => [x.date, x.close]));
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
  const aligned = {};
  for (const s of symbols) {
    let last = null;
    aligned[s] = days.map(d => (priceMap[s].has(d) ? (last = priceMap[s].get(d)) : last));
  }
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
  const flowByIdx = new Map(), deltaByIdx = new Map(), totalPaidByIdx = new Map();
  for (const t of txs) {
    const idx = rollIdx(t.date.toISOString().slice(0, 10));
    if (isRatioSplit(t)) continue; // no money moves, and units are already on today's basis
    const isSell = t.action === "Sell";
    // money out of pocket for buys; sale proceeds for sells (price × shares ≈ actual proceeds)
    const flow = cv.tx(t, isSell
      ? -((t.price != null && t.shares != null) ? t.price * t.shares : (t.cost || 0))
      : totalPaid(t));
    flowByIdx.set(idx, (flowByIdx.get(idx) || 0) + flow);
    // "Net invested" chart line = buy Total paid − sell proceeds (Split rows excluded)
    const ni = cv.tx(t, isSell
      ? -((t.price != null && t.shares != null) ? t.price * t.shares : (t.cost || 0))
      : t.action === "Split" ? 0 : totalPaid(t));
    totalPaidByIdx.set(idx, (totalPaidByIdx.get(idx) || 0) + ni);
    const dm = deltaByIdx.get(idx) || new Map();
    const sym = txSymbol(t);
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
  const xirrFlows = [], chart = [], dailyR = [], divBySym = {}, divByYear = {};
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
      }
    }
    let V = 0;
    for (const [sym, sh] of sharesNow) {
      if (sh > 1e-9) { const p = aligned[sym][i]; if (p) V += sh * p * factor(sym, i); }
    }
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
    if (i >= firstFlowIdx) chart.push({
      d: days[i], v: V, inv: cumTotalPaid,
      qqq: benchShares.QQQ * (aligned.QQQ[i] || 0) * factor("QQQ", i),
      voo: benchShares.VOO * (aligned.VOO[i] || 0) * factor("VOO", i),
    });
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
    chart, maxDD, vol, best, worst, divBySym, divByYear, divTotal, base,
  };
}

// Chart range selection (all / ytd / 6m / 3m / "y:<year>")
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
      d.setUTCMonth(d.getUTCMonth() - (range === "6m" ? 6 : 3));
      from = d.toISOString().slice(0, 10);
    }
    filtered = chart.filter(p => p.d >= from);
  }
  return filtered.length > 1 ? filtered : chart; // fall back if the range has no data
}

