import { loadPref } from "./portfolio.js";
import { dcf, dcfDefaults, firmDcf, firmDefaults, FOREVER, GOAL, HORIZONS } from "./dcf.js";

// ---------- What was typed on the Valuation page, and the result of both methods ----------
export const LIMITS = { eps: [0.0001, 1e7], growth: [-0.5, 1], pe: [0.1, 500], years: [3, 10], rate: [0.03, 0.5], margin: [0, 0.9], fcf: [1, 1e16], wacc: [0.03, 0.3], forever: [0, 0.05] };
const STOCK_KEYS = ["eps", "growth", "pe", "fcf", "wacc"], GOAL_KEYS = ["years", "rate", "margin", "forever"];
const isObject = v => v && typeof v === "object" && !Array.isArray(v);
/** Only usable numbers from what was saved. */
const clean = (v, keys) => Object.fromEntries(keys.filter(k => isObject(v) && v[k] >= LIMITS[k][0] && v[k] <= LIMITS[k][1]).map(k => [k, v[k]]));

export const allStocks = () => { const v = loadPref("valuationStocks", {}); return isObject(v) ? v : {}; };
export const savedStock = symbol => clean(allStocks()[symbol], STOCK_KEYS);
export function savedGoal() {
  const g = clean(loadPref("valuationGoal", {}), GOAL_KEYS);
  if (!HORIZONS.includes(g.years)) delete g.years;
  return g;
}

/** a: every input; r: the result of "EPS and P/E"; whole: that of "Free cash flow and WACC", from firmInput. null where one can't be worked out. */
export function valuate({ start, firm, stock, goal }) {
  const a = { eps: start.eps, growth: start.growth, pe: start.pe, fcf: firm?.fcf ?? null, wacc: firm?.wacc ?? null, forever: FOREVER, ...GOAL, ...stock, ...goal };
  const firmInput = firm && { ...firm, ...a };
  return { a, r: dcf(a), firmInput, whole: firm && firmDcf(firmInput) };
}
/** The fair value per share of both methods with the saved inputs: { eps, fcf }; null for a fund. */
export function fairValues(d) {
  if (d.fund || d.etfReceipt || d.quoteType !== "EQUITY") return null;
  const { r, whole } = valuate({ start: dcfDefaults(d), firm: firmDefaults(d), stock: savedStock(d.symbol), goal: savedGoal() });
  return { eps: r?.fair ?? null, fcf: whole?.equity > 0 ? whole.share.fair : null };
}
