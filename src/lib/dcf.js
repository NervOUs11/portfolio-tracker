// ---------- Share price from future earnings (pure) ----------
// A DCF per share, with EPS in place of free cash flow: the earnings of every year, plus the share price in the last one
// (its EPS × the P/E expected then, the terminal value), all discounted at the return wanted.
// Rates and growth are fractions: 0.08 = 8% a year.
export const HORIZONS = [3, 5, 10];
export const STEADY = 5;       // growth holds this many years, then moves evenly to TERMINAL in year 10
export const TERMINAL = 0.025;
export const GOAL = { years: 10, rate: 0.1, margin: 0.25 }; // to start from
export const MAX_GROWTH = 0.2, MAX_PE = 20, USUAL_PE = 15, USUAL_GROWTH = 0.05; // limits and stand-ins of dcfDefaults

/** Growth in a year: steady, then moving evenly to `end` in year 10. */
const growthIn = (year, growth, end) => growth + (end - growth) * Math.max(0, (year - STEADY) / (10 - STEADY));

/**
 * → { rows, earned, future, terminal, fair, price }. rows: EPS of each year and its `value` today; earned: the sum of those.
 * future: the share price after `years`; terminal: that today. fair = earned + terminal; price = fair less the margin of
 * safety. null without positive earnings and P/E.
 */
export function dcf({ eps, growth, pe, years, rate, margin = 0 }) {
  if (!(eps > 0) || !(pe > 0) || !(rate > -1) || !isFinite(growth)) return null;
  const rows = [];
  let e = eps, earned = 0;
  for (let year = 1; year <= years; year++) {
    const g = growthIn(year, growth, TERMINAL);
    e *= 1 + g;
    const value = e / (1 + rate) ** year;
    earned += value;
    rows.push({ year, growth: g, eps: e, value });
  }
  const future = e * pe, terminal = future / (1 + rate) ** years, fair = earned + terminal;
  return { rows, earned, future, terminal, fair, price: fair * (1 - margin) };
}

/** The x in lo … hi where the rising function f reaches `target`, or null when it is outside. */
function solve(f, target, lo, hi) {
  if (!(f(lo) <= target && f(hi) >= target)) return null;
  for (let i = 0; i < 60; i++) {
    const mid = (lo + hi) / 2;
    if (f(mid) < target) lo = mid; else hi = mid;
  }
  return (lo + hi) / 2;
}

/** What today's price assumes, without a margin of safety: the return at this growth, and the growth at this return (null outside −50% … +100%). */
export function implied(input, price) {
  if (!dcf(input) || !(price > 0)) return { rate: null, growth: null };
  const falling = solve(x => dcf({ ...input, rate: -x }).fair, price, -1, 0.5); // a higher return means a lower value
  return { rate: falling == null ? null : -falling, growth: solve(growth => dcf({ ...input, growth }).fair, price, -0.5, 1) };
}

/** Growth a year from the first to the last fiscal year that has `key`: { rate, years, from, to } (the two rows), or null (too short, or from a loss). */
export function yearly(annual, key) {
  const rows = annual.filter(r => r[key] != null), a = rows[0], b = rows.at(-1);
  const years = rows.length > 1 ? (Date.parse(b.date) - Date.parse(a.date)) / (365.25 * 864e5) : 0;
  return years > 0.9 && a[key] > 0 && b[key] > 0 ? { rate: (b[key] / a[key]) ** (1 / years) - 1, years: Math.round(years), from: a, to: b } : null;
}

/** EPS, growth and P/E to start from, with where they came from. d: the insight object. */
export function dcfDefaults(d) {
  const { eps, forwardEps, pe, forwardPe } = d.valuation, sales = yearly(d.annual, "revenue"), profit = yearly(d.annual, "netIncome");
  // A profit that has only just begun (a P/E in the hundreds) says little about the years ahead
  const barely = pe > 100 && forwardEps > eps;
  return {
    eps: eps > 0 && !barely ? eps : forwardEps > 0 ? forwardEps : null,
    growth: Math.round(Math.min(MAX_GROWTH, Math.max(0, sales?.rate ?? USUAL_GROWTH)) * 1000) / 1000,
    // Today's P/E, but no higher than 20: a high one rarely lasts for years
    pe: Math.round(Math.min(MAX_PE, pe > 0 ? pe : forwardPe > 0 ? forwardPe : USUAL_PE) * 10) / 10,
    sales, profit,
  };
}

// ---------- The textbook DCF (pure) ----------
// The whole company: its free cash flow before interest, discounted at the WACC, then growing at a steady rate forever.
// Less debt and other owners' part, plus cash, over the number of shares.
export const FOREVER = 0.025, PREMIUM = 0.05, USUAL_RISK_FREE = 0.045, USUAL_TAX = 0.21;
export const MIN_SPREAD = 0.005; // the WACC must be above the growth forever, or the value has no limit
export const BETA = [0.5, 2], MAX_TAX = 0.35, MAX_DEBT_COST = 0.15;

/**
 * Amounts in the statements' currency; fx: one unit of it in the unit of the share price.
 * → { rows, earned, future, terminal, enterprise, equity, share: { earned, terminal, net, fair, price } }, `share` per share
 * in the price's unit (net: cash less debt). null without a positive cash flow, shares or exchange rate, or with too low a WACC.
 */
export function firmDcf({ fcf, growth, forever, years, wacc, debt = 0, cash = 0, minority = 0, shares, fx = 1, margin = 0 }) {
  if (!(fcf > 0) || !(shares > 0) || !(fx > 0) || !isFinite(growth) || !(wacc - forever >= MIN_SPREAD - 1e-9)) return null;
  const rows = [];
  let flow = fcf, earned = 0;
  for (let year = 1; year <= years; year++) {
    const g = growthIn(year, growth, forever);
    flow *= 1 + g;
    const value = flow / (1 + wacc) ** year;
    earned += value;
    rows.push({ year, growth: g, flow, value });
  }
  const future = (flow * (1 + forever)) / (wacc - forever), terminal = future / (1 + wacc) ** years;
  const enterprise = earned + terminal, equity = enterprise - debt - minority + cash, per = v => (v * fx) / shares;
  return { rows, earned, future, terminal, enterprise, equity,
    share: { earned: per(earned), terminal: per(terminal), net: per(cash - debt - minority), fair: per(equity), price: per(equity) * (1 - margin) } };
}

/** The growth at which the textbook DCF gives today's price, or null (outside −50% … +100%). */
export const firmGrowth = (input, price) => (firmDcf(input) && price > 0 ? solve(growth => firmDcf({ ...input, growth }).share.fair, price, -0.5, 1) : null);

/** What the textbook DCF starts from, with every part of the WACC. d: the insight object with `rates`. null without the data. */
export function firmDefaults(d) {
  const c = d.capital, { riskFree: yield10, major, fx } = d.rates || {};
  if (!c || !(c.shares > 0) || !(fx > 0)) return null;
  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  const tax = clamp(c.tax?.value ?? USUAL_TAX, 0, MAX_TAX), interest = Math.abs(c.interest?.value ?? 0);
  const debt = c.debt?.value ?? 0, cash = c.cash?.value ?? 0, minority = Math.max(0, c.minority?.value ?? 0);
  // Yahoo's free cash flow is after interest; the part of it that goes to lenders is added back, less the tax it saved
  const addBack = interest * (1 - tax), flows = c.flows.map(f => ({ ...f, fcf: f.value + addBack }));
  const last = flows.at(-1) || null, recent = flows.slice(-3);
  const riskFree = yield10 ?? USUAL_RISK_FREE, rawBeta = d.trading.beta, beta = clamp(rawBeta ?? 1, ...BETA);
  const paid = interest > 0 && c.interestDebt > 0 ? interest / c.interestDebt : null;
  const costEquity = riskFree + beta * PREMIUM, costDebt = clamp(paid ?? riskFree, riskFree, MAX_DEBT_COST);
  const worth = d.valuation.marketCap, owed = debt * major;
  const debtShare = worth > 0 ? owed / (owed + worth) : 0;
  return {
    fcf: last?.fcf > 0 ? last.fcf : null, last, average: recent.length > 1 ? recent.reduce((t, f) => t + f.fcf, 0) / recent.length : null, averageYears: recent.length,
    addBack, interest, tax, debt, cash, minority, shares: c.shares, fx,
    riskFree, rawBeta, beta, paid, costEquity, costDebt, debtShare,
    wacc: Math.round(((1 - debtShare) * costEquity + debtShare * costDebt * (1 - tax)) * 1000) / 1000,
  };
}
