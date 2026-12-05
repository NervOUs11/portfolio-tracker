// ---------- Formatting ----------
export const fmtUSD = n => n == null ? "–" : n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
// Display shares with exactly 3 decimals; the underlying value keeps full precision for math
export const fmtSh  = n => n == null ? "–" : n.toLocaleString("en-US", { minimumFractionDigits: 3, maximumFractionDigits: 3 });
export const fmtPct = n => n == null ? "–" : (n >= 0 ? "+" : "") + n.toFixed(2) + "%";
export const fmtDate = d => d.toISOString().slice(0, 10);
export const plClass = n => n == null ? "" : n >= 0 ? "pos" : "neg";
export const fmtSigned = n => (n >= 0 ? "+$" : "-$") + fmtUSD(Math.abs(n));

// Apple system colors (dark appearance)
export const COLORS = ["#0A84FF","#30D158","#FF9F0A","#BF5AF2","#FF375F","#64D2FF","#FFD60A","#5E5CE6","#63E6E2","#FF453A","#AC8E68","#32ADE6"];
export const CASH_COLOR = "#FFD60A";
export const UNTAGGED_COLOR = "#8E8E93";
export const CHART_COLORS = {
  v: "#0A84FF", inv: "rgba(235,235,245,.45)", qqq: "#FF9F0A", voo: "#30D158",
  grid: "rgba(84,84,88,.45)", axis: "rgba(235,235,245,.5)",
  cursor: "rgba(235,235,245,.35)", dotStroke: "#1C1C1E",
};

// ---------- Portfolio math ----------
export function computeHoldings(txs) {
  const h = {};
  for (const t of txs) {
    if (!h[t.ticker]) h[t.ticker] = { ticker: t.ticker, shares: 0, cost: 0, curValue: 0, hasCur: false };
    const p = h[t.ticker];
    const isRemove = t.action === "Sell";
    const shares = t.shares || 0;
    const cost = t.cost != null ? t.cost : (t.amount || 0);
    if (isRemove) {
      // Remove current value proportionally to shares sold (sell rows carry no live value)
      if (p.shares > 0) p.curValue -= p.curValue * Math.min(shares / p.shares, 1);
      p.shares -= shares; p.cost -= cost;
    } else {
      p.shares += shares; p.cost += cost;
      if (t.curValue != null) { p.curValue += t.curValue; p.hasCur = true; }
    }
  }
  // Filter out fully sold positions (tiny float residue tolerated)
  return Object.values(h)
    .map(p => { if (Math.abs(p.shares) < 1e-9) { p.shares = 0; } if (Math.abs(p.cost) < 0.005) p.cost = 0; return p; })
    .filter(p => p.shares > 0)
    .sort((a, b) => b.cost - a.cost);
}

// Returns new holding objects with live quote values applied (pure)
export function applyLivePrices(holdings, quotes) {
  return holdings.map(p => {
    const q = quotes[p.ticker];
    if (!q || q.price == null) return p;
    return { ...p, livePrice: q.price, liveChangePct: q.changePercent, curValue: q.price * p.shares, hasCur: true, live: true };
  });
}

// Net invested = buy Total paid − sell proceeds. Split rows are excluded, and a Sell
// on the same day as a Split of the same ticker is a split artifact → skip it too.
export function computeSummary(txs, holdings) {
  const splitDays = new Set(txs.filter(t => t.action === "Split").map(t => t.ticker + "|" + fmtDate(t.date)));
  const netInvested = txs.reduce((s, t) => {
    if (t.action === "Split") return s;
    if (t.action === "Sell") {
      if (splitDays.has(t.ticker + "|" + fmtDate(t.date))) return s;
      return s - ((t.price != null && t.shares != null) ? t.price * t.shares : (t.cost || 0));
    }
    return s + (t.amount ?? 0);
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
