// ---------- Dividends: withholding tax and a 12-month forecast (pure) ----------
import { symbolCcy } from "./assets.js";
import { holdingValue } from "./portfolio.js";

// Withholding tax by where the dividend comes from. Defaults: US shares held by a Thai resident with
// a W-8BEN, and Thai listed shares. Both can be changed on the page.
export const DEFAULT_TAX = { us: 15, th: 10 };
export const taxGroup = symbol => (symbolCcy(symbol) === "THB" ? "th" : "us");
export const cleanTax = t => Object.fromEntries(Object.entries(DEFAULT_TAX).map(([k, d]) => {
  const v = t?.[k];
  return [k, v !== "" && v != null && isFinite(+v) ? Math.min(100, Math.max(0, +v)) : d];
}));
const keep = (symbol, tax) => (tax ? 1 - tax[taxGroup(symbol)] / 100 : 1);

/** Dividend events after tax (tax null = before tax), with the totals the page shows. */
export function dividendTotals(events, tax) {
  const bySym = {}, byYear = {};
  let total = 0;
  const out = events.map(e => {
    const f = keep(e.symbol, tax), amount = e.amount * f, y = e.d.slice(0, 4);
    bySym[e.sym] = (bySym[e.sym] || 0) + amount;
    (byYear[y] ||= {})[e.sym] = (byYear[y][e.sym] || 0) + amount;
    total += amount;
    return { ...e, amount, perShare: e.perShare * f };
  });
  return { divEvents: out, divBySym: bySym, divByYear: byYear, divTotal: total };
}

const plusYear = iso => {
  const d = new Date(iso + "T00:00:00Z"), m = d.getUTCMonth();
  d.setUTCFullYear(d.getUTCFullYear() + 1);
  if (d.getUTCMonth() !== m) d.setUTCDate(0); // 29 Feb → 28 Feb
  return d.toISOString().slice(0, 10);
};

/**
 * Next 12 months, assuming every payment of the last 12 months repeats a year later, per unit, for
 * the units held now at today's exchange rate. divHist: { symbol: { currency, events: [{ date, amount }] } }.
 * → { events: [{ d, sym, symbol, shares, perShare, amount }], rows: [{ …, annual, next, yieldNow, yieldCost }], total, yieldNow, yieldCost }
 */
export function forecastDividends({ holdings, divHist, cv, tax = null, today = new Date().toISOString().slice(0, 10) }) {
  const events = [], rows = [];
  for (const h of holdings) {
    const hist = divHist?.[h.symbol];
    if (!hist || !(h.shares > 0)) continue;
    let annual = 0, perUnit = 0, next = null;
    for (const e of hist.events) {
      const d = plusYear(e.date);
      if (e.date > today || d <= today) continue;
      const perShare = cv.now(e.amount, hist.currency) * keep(h.symbol, tax), amount = perShare * h.shares;
      events.push({ d, sym: h.ticker, symbol: h.symbol, shares: h.shares, perShare, amount });
      annual += amount; perUnit += perShare;
      if (!next || d < next) next = d;
    }
    if (annual > 0) {
      const value = holdingValue(h);
      rows.push({ sym: h.ticker, symbol: h.symbol, assetType: h.assetType, shares: h.shares, perUnit, annual, next, value, cost: h.cost,
        yieldNow: value > 0 ? annual / value * 100 : null, yieldCost: h.cost > 0 ? annual / h.cost * 100 : null });
    }
  }
  const total = rows.reduce((s, r) => s + r.annual, 0);
  const value = holdings.reduce((s, h) => s + holdingValue(h), 0), cost = holdings.reduce((s, h) => s + h.cost, 0);
  return {
    events: events.sort((a, b) => (a.d < b.d ? -1 : a.d > b.d ? 1 : 0)), rows: rows.sort((a, b) => b.annual - a.annual), total,
    yieldNow: value > 0 ? total / value * 100 : null, yieldCost: cost > 0 ? total / cost * 100 : null,
  };
}
