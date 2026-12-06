import { ccySym, txCcy, txSymbol, inferAssetType } from "./assets.js";
import { isRatioSplit, splitFactor } from "./splits.js";

// ---------- Formatting ----------
export const fmtUSD = n => n == null ? "–" : n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
// Display units with exactly 3 decimals (8 for crypto, satoshi precision); full precision is kept for math
export const unitDecimals = type => (type === "crypto" ? 8 : 3);
export const fmtSh = (n, type) => {
  if (n == null) return "–";
  const d = unitDecimals(type);
  return n.toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });
};
export const fmtPct = n => n == null ? "–" : (n >= 0 ? "+" : "") + n.toFixed(2) + "%";
export const fmtDate = d => d.toISOString().slice(0, 10);
export const plClass = n => n == null ? "" : n >= 0 ? "pos" : "neg";
export const fmtSigned = (n, ccy = "USD") => (n >= 0 ? "+" : "-") + ccySym(ccy) + fmtUSD(Math.abs(n));
// Money with its currency symbol: fmtMoney(1234.5, "THB") → "฿1,234.50"
export const fmtMoney = (n, ccy = "USD") => n == null ? "–" : (n < 0 ? "-" : "") + ccySym(ccy) + fmtUSD(Math.abs(n));

// Apple system colors (dark appearance)
export const COLORS = ["#0A84FF","#30D158","#FF9F0A","#BF5AF2","#FF375F","#64D2FF","#FFD60A","#5E5CE6","#63E6E2","#FF453A","#AC8E68","#32ADE6"];
export const CASH_COLOR = "#FFD60A";
export const UNTAGGED_COLOR = "#8E8E93";
export const CHART_COLORS = {
  v: "#0A84FF", inv: "rgba(235,235,245,.45)", qqq: "#FF9F0A", voo: "#30D158",
  grid: "rgba(84,84,88,.45)", axis: "rgba(235,235,245,.5)",
  cursor: "rgba(235,235,245,.35)", dotStroke: "#1C1C1E",
};

// ---------- Money of one transaction (fills gaps when a CSV lacks a column) ----------
const pxu = t => (t.price != null && t.shares != null ? t.price * t.shares : null);
// Total paid: the saved amount; else for a Thai fund NAV × units (the fee is inside the NAV);
// else invested + fee; else price × units.
export const totalPaid = t => t.action === "Split" ? (t.amount ?? t.cost ?? 0) :
  t.amount ?? (t.assetType === "fund" ? pxu(t) : null) ?? (t.cost != null ? t.cost + (t.fee || 0) : null) ?? pxu(t) ?? 0;
// Invested (cost basis): the saved cost; else total paid − fee
export const investedOf = t => t.cost ?? totalPaid(t) - (t.fee || 0);

// ---------- Portfolio math ----------
// Every money figure of a holding is in the portfolio's base currency (cv.base): each transaction
// is converted at its own trade-date rate, live prices at today's rate.
export function computeHoldings(txs, cv) {
  const h = {};
  for (const t of txs) {
    const sym = txSymbol(t);
    if (!h[sym]) h[sym] = { ticker: t.ticker, symbol: sym, assetType: t.assetType || null, shares: 0, cost: 0, curValue: 0, hasCur: false };
    const p = h[sym];
    if (t.assetType && !p.assetType) p.assetType = t.assetType;
    // Split: every unit becomes splitTo/splitFrom units; cost basis and value are unchanged
    if (isRatioSplit(t)) { p.shares *= splitFactor(t); continue; }
    const isRemove = t.action === "Sell";
    const shares = t.shares || 0;
    const cost = cv.tx(t, investedOf(t));
    if (isRemove) {
      // Remove current value proportionally to shares sold (sell rows carry no live value)
      if (p.shares > 0) p.curValue -= p.curValue * Math.min(shares / p.shares, 1);
      p.shares -= shares; p.cost -= cost;
    } else {
      p.shares += shares; p.cost += cost;
      if (t.curValue != null) { p.curValue += cv.now(t.curValue, txCcy(t)); p.hasCur = true; }
    }
  }
  // Filter out fully sold positions (tiny float residue tolerated)
  return Object.values(h)
    .map(p => { if (Math.abs(p.shares) < 1e-9) { p.shares = 0; } if (Math.abs(p.cost) < 0.005) p.cost = 0; return p; })
    .filter(p => p.shares > 0)
    .sort((a, b) => b.cost - a.cost);
}

// Returns new holding objects with live quote values applied (pure).
// livePrice/quoteCcy stay in the quote's own currency; livePriceBase/curValue are in the base currency.
export function applyLivePrices(holdings, quotes, cv) {
  return holdings.map(p => {
    const q = quotes[p.symbol];
    const assetType = p.assetType || inferAssetType(q?.quoteType);
    if (!q || q.price == null) return { ...p, assetType };
    const quoteCcy = q.currency === "THB" ? "THB" : "USD";
    const livePriceBase = cv.now(q.price, quoteCcy);
    return {
      ...p, assetType, livePrice: q.price, quoteCcy, livePriceBase, liveChangePct: q.changePercent,
      curValue: livePriceBase * p.shares, hasCur: true, live: true,
    };
  });
}

// Net invested = buy Total paid − sell proceeds. Split rows move no money and are excluded.
// (Old Sell + Split pairs are converted to one ratio Split row when loaded / imported.)
export function computeSummary(txs, holdings, cv) {
  const netInvested = txs.reduce((s, t) => {
    if (t.action === "Split") return s;
    if (t.action === "Sell") {
      return s - cv.tx(t, (t.price != null && t.shares != null) ? t.price * t.shares : (t.cost || 0));
    }
    return s + cv.tx(t, totalPaid(t));
  }, 0);
  const curKnown = holdings.filter(p => p.hasCur);
  const curValue = curKnown.reduce((s, p) => s + p.curValue, 0);
  const curCost = curKnown.reduce((s, p) => s + p.cost, 0);
  const unreal = curValue - curCost;
  return {
    anyLive: holdings.some(p => p.live),
    curValue, netInvested, unreal,
    unrealPct: curCost ? unreal / curCost * 100 : null,
  };
}

export const holdingValue = p => p.hasCur ? p.curValue : p.cost;

// ---------- Tags ----------
export const parseTags = s => [...new Set((s || "").split(",").map(x => x.trim()).filter(Boolean))];
export function allTags(tags) {
  const set = new Set();
  for (const t in tags) parseTags(tags[t]).forEach(tag => set.add(tag));
  return [...set].sort((a, b) => a.localeCompare(b));
}
export function setTagsFor(tags, ticker, list) {
  const clean = [...new Set(list.map(s => s.trim()).filter(Boolean))];
  const next = { ...tags };
  if (clean.length) next[ticker] = clean.join(", ");
  else delete next[ticker];
  return next;
}

// ---------- Persisted UI preferences ----------
// Strings are stored raw (compatible with the keys the pre-React version wrote), the rest as JSON
export function loadPref(key, fallback) {
  let v;
  try { v = localStorage.getItem(key); } catch { return fallback; }
  if (v == null) return fallback;
  try { return JSON.parse(v); } catch { return v; }
}
export function savePref(key, value) {
  try { localStorage.setItem(key, typeof value === "string" ? value : JSON.stringify(value)); }
  catch { /* storage unavailable */ }
}
export function loadColOrder(key, defaults) {
  const saved = loadPref(key, null);
  if (Array.isArray(saved) && saved.length === defaults.length && defaults.every(k => saved.includes(k))) return saved;
  return [...defaults];
}
