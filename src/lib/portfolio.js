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
/** A see-through step of a CSS colour variable: tint("--green", 0.4) */
export const tint = (name, alpha) => `color-mix(in srgb, var(${name}) ${+(alpha * 100).toFixed(1)}%, transparent)`;
// CSS variables follow the theme
export const CHART_COLORS = {
  v: "var(--chart-main)", inv: "rgba(var(--label),.45)", qqq: "var(--chart-qqq)", voo: "var(--chart-voo)",
  grid: "rgba(var(--label),.14)", axis: "rgba(var(--label),.5)",
  cursor: "rgba(var(--label),.35)", dotStroke: "var(--panel)",
};

// ---------- Money of one transaction (fills gaps when a CSV lacks a column) ----------
const pxu = t => (t.price != null && t.shares != null ? t.price * t.shares : null);
// Total paid: the saved amount; else for a Thai fund NAV × units (the fee is inside the NAV);
// else invested + fee; else price × units.
export const totalPaid = t => t.action === "Split" ? (t.amount ?? t.cost ?? 0) :
  t.amount ?? (t.assetType === "fund" ? pxu(t) : null) ?? (t.cost != null ? t.cost + (t.fee || 0) : null) ?? pxu(t) ?? 0;
// Invested (cost basis): the saved cost; else total paid − fee
export const investedOf = t => t.cost ?? totalPaid(t) - (t.fee || 0);
// Money a sale brought back, net of its fee: the saved Net proceeds; else Total received − fee;
// else price × units − fee. The same figure Realized P/L uses, so Net invested and P/L agree.
export const netProceeds = t => investedOf(t);

// ---------- Portfolio math ----------
// Every money figure of a holding is in the portfolio's base currency (cv.base): each transaction
// is converted at its own trade-date rate, live prices at today's rate.
//
// Cost basis is the AVERAGE COST method: a buy adds its Invested (excl. fee) to the basis; a sell
// removes average cost × units sold, and what the sale brought in beyond that is realized P/L.
// So Unrealized (open positions) + Realized (closed parts) never count the same gain twice.
const saleProceeds = (t, cv) => cv.tx(t, netProceeds(t));

function walkPositions(txs, cv) {
  const h = {}, sales = [];
  for (const t of txs) {
    const sym = txSymbol(t);
    if (!h[sym]) h[sym] = { ticker: t.ticker, symbol: sym, assetType: t.assetType || null, shares: 0, cost: 0, curValue: 0, hasCur: false, realized: 0 };
    const p = h[sym];
    if (t.assetType && !p.assetType) p.assetType = t.assetType;
    // Split: every unit becomes splitTo/splitFrom units; cost basis and value are unchanged
    if (isRatioSplit(t)) { p.shares *= splitFactor(t); continue; }
    const shares = t.shares || 0;
    if (t.action === "Sell") {
      const sold = Math.min(shares, Math.max(p.shares, 0)); // never remove more basis than is held
      const frac = p.shares > 0 ? sold / p.shares : 0;
      const basis = p.cost * frac;
      const proceeds = saleProceeds(t, cv);
      // Remove current value proportionally to shares sold (sell rows carry no live value)
      p.curValue -= p.curValue * frac;
      p.cost -= basis; p.shares -= shares;
      const pl = proceeds - basis;
      p.realized += pl;
      sales.push({
        id: t.id, date: t.date, ticker: t.ticker, symbol: sym, assetType: p.assetType, pid: t.pid,
        shares, proceeds, basis, pl, plPct: basis ? pl / basis * 100 : null, oversold: shares - sold > Math.max(1e-6, shares * 1e-6),
      });
    } else {
      p.shares += shares; p.cost += cv.tx(t, investedOf(t));
      if (t.curValue != null) { p.curValue += cv.now(t.curValue, txCcy(t)); p.hasCur = true; }
    }
  }
  return { positions: Object.values(h), sales };
}

export function computeHoldings(txs, cv) {
  // Filter out fully sold positions (tiny float residue tolerated)
  return walkPositions(txs, cv).positions
    .map(p => { if (Math.abs(p.shares) < 1e-9) { p.shares = 0; } if (Math.abs(p.cost) < 0.005) p.cost = 0; return p; })
    .filter(p => p.shares > 0)
    .sort((a, b) => b.cost - a.cost);
}

/** Every sale with its average-cost basis and realized P/L, newest first, plus totals per year. */
export function computeRealized(txs, cv) {
  const { positions, sales } = walkPositions(txs, cv);
  const byYear = {};
  for (const s of sales) {
    const y = s.date.getUTCFullYear();
    const b = (byYear[y] ||= { year: y, proceeds: 0, basis: 0, pl: 0, count: 0 });
    b.proceeds += s.proceeds; b.basis += s.basis; b.pl += s.pl; b.count++;
  }
  const bySymbol = Object.fromEntries(positions.map(p => [p.symbol, p.realized]));
  return {
    sales: sales.slice().reverse(),
    byYear: Object.values(byYear).sort((a, b) => b.year - a.year),
    total: sales.reduce((s, x) => s + x.pl, 0),
    bySymbol,
  };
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

// Net invested = buy Total paid − sell Net proceeds (both count the fee). Split rows move no money and are excluded.
// (Old Sell + Split pairs are converted to one ratio Split row when loaded / imported.)
export function computeSummary(txs, holdings, cv) {
  const netInvested = txs.reduce((s, t) => {
    if (t.action === "Split") return s;
    if (t.action === "Sell") {
      return s - cv.tx(t, netProceeds(t));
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
