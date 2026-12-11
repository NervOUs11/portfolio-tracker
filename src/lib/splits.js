// ---------- Stock splits ----------
// A split is one transaction: { action: "Split", ticker, date, splitTo, splitFrom } — 4:1 means every
// 1 unit becomes 4 (splitTo 4, splitFrom 1); a 1:10 reverse split is splitTo 1, splitFrom 10.
// Units are multiplied, the cost basis is unchanged, no money moves.
//
// Older data (and Google-Sheet exports) record a split as a Sell of the old units plus a "Split" buy
// of the new units on the same day. convertSplitPairs() replaces each such pair with one ratio row.

export const isRatioSplit = t => t.action === "Split" && t.splitTo > 0 && t.splitFrom > 0;
export const splitFactor = t => (isRatioSplit(t) ? t.splitTo / t.splitFrom : 1);
export const fmtRatio = t => `${t.splitTo}:${t.splitFrom}`;

// Closest small fraction n/d (d ≤ 10) to a ratio: 4.0000 → [4, 1], 1.5 → [3, 2], 0.1 → [1, 10]
export function niceFraction(r) {
  for (let d = 1; d <= 10; d++) {
    const n = Math.round(r * d);
    if (n > 0 && Math.abs(n / d - r) / r < 0.01) return [n, d];
  }
  return [+r.toFixed(4), 1];
}

const day = t => t.date.toISOString().slice(0, 10);

/**
 * Replace every Sell + old-style Split pair (same ticker, same day, both with units) by one ratio
 * Split row: ratio = split units ÷ sold units. Pure. Returns { txs, converted: [{ ticker, date, splitTo, splitFrom }] }.
 */
export function convertSplitPairs(txs) {
  const legacy = txs.filter(t => t.action === "Split" && !isRatioSplit(t) && t.shares > 0);
  if (!legacy.length) return { txs, converted: [] };
  const drop = new Set(), add = [], converted = [];
  for (const sp of legacy) {
    const sell = txs.find(t => t.action === "Sell" && t.ticker === sp.ticker && day(t) === day(sp)
      && t.shares > 0 && !drop.has(t.id));
    if (!sell) continue; // a lone legacy Split row keeps its old meaning (units added, no money)
    const [splitTo, splitFrom] = niceFraction(sp.shares / sell.shares);
    drop.add(sell.id); drop.add(sp.id);
    const row = {
      id: sp.id, date: sp.date, ticker: sp.ticker, action: "Split", assetType: sp.assetType ?? sell.assetType ?? null,
      currency: sp.currency, splitTo, splitFrom,
      ...(sp.ccyDefaulted ? { ccyDefaulted: true } : {}), // import-time marker, dropped when the import is applied
      price: null, shares: null, amount: null, fee: null, cost: null, note: sp.note || sell.note || "",
    };
    add.push(row);
    converted.push({ ticker: row.ticker, date: day(row), splitTo, splitFrom });
  }
  return { txs: [...txs.filter(t => !drop.has(t.id)), ...add].sort((a, b) => a.date - b.date), converted };
}

/**
 * Check converted splits against Yahoo's split history (within 7 days) and take Yahoo's exact ratio
 * and date when the ratios agree. history(symbol, fromISO) → { splits: [{ date, numerator, denominator }] }.
 * Returns { txs, checks: [{ ticker, date, splitTo, splitFrom, yahoo: true|false|null }] } — null = no data.
 */
export async function checkSplitsWithYahoo(txs, converted, history) {
  const checks = [];
  let out = txs;
  for (const c of converted) {
    const from = new Date(Date.parse(c.date) - 30 * 86400000).toISOString().slice(0, 10);
    let ys = null;
    try { ys = (await history(c.ticker, from)).splits || []; } catch { /* unknown to Yahoo */ }
    if (!ys) { checks.push({ ...c, yahoo: null }); continue; }
    const near = ys.find(y => Math.abs(Date.parse(y.date) - Date.parse(c.date)) <= 7 * 86400000);
    const ok = near && Math.abs(near.numerator / near.denominator - c.splitTo / c.splitFrom)
      / (c.splitTo / c.splitFrom) < 0.05;
    if (ok) {
      const date = new Date(near.date + "T00:00:00Z");
      out = out.map(t => (isRatioSplit(t) && t.ticker === c.ticker && day(t) === c.date
        ? { ...t, date, splitTo: near.numerator, splitFrom: near.denominator } : t));
      checks.push({ ...c, date: near.date, splitTo: near.numerator, splitFrom: near.denominator, yahoo: true });
    } else checks.push({ ...c, yahoo: false });
  }
  return { txs: out.slice().sort((a, b) => a.date - b.date), checks };
}

/**
 * Split rows with no ratio (and no units to pair with a sell) get the ratio of the split Yahoo lists
 * for that ticker within 7 days of the row's date; the date moves to Yahoo's. Thai funds and crypto
 * have no split history there. A ticker without a suffix is also tried as a Thai stock (PTT → PTT.BK).
 * Ratio rows read from the CSV are reported too, so the review lists every split it imports.
 * history(symbol, fromISO) → { splits: [{ date, numerator, denominator }] }.
 * Returns { txs, checks: [{ ticker, date, splitTo, splitFrom, kind: "file" | "lookup" | "missing" }] }.
 */
export async function fillSplitRatios(txs, history) {
  const checks = [];
  const cache = new Map();
  const splitsOf = async (sym, from) => {
    const key = sym + "|" + from;
    if (!cache.has(key)) cache.set(key, history(sym, from).then(h => h.splits || [], () => []));
    return cache.get(key);
  };
  const out = [];
  for (const t of txs) {
    if (isRatioSplit(t) && t.ratioFrom === "file") {
      checks.push({ ticker: t.ticker, date: day(t), splitTo: t.splitTo, splitFrom: t.splitFrom, kind: "file" });
    }
    if (t.action !== "Split" || isRatioSplit(t) || t.shares > 0) { out.push(t); continue; }
    let hit = null;
    if (t.assetType !== "fund" && t.assetType !== "crypto") {
      const from = new Date(t.date - 30 * 86400000).toISOString().slice(0, 10);
      const syms = /[.\-]/.test(t.ticker) ? [t.ticker] : [t.ticker, t.ticker + ".BK"];
      for (const sym of syms) {
        const near = (await splitsOf(sym, from))
          .map(y => ({ ...y, gap: Math.abs(Date.parse(y.date) - t.date) }))
          .filter(y => y.gap <= 7 * 86400000 && y.numerator > 0 && y.denominator > 0)
          .sort((a, b) => a.gap - b.gap)[0];
        if (near) { hit = near; break; }
      }
    }
    if (hit) {
      const row = { ...t, date: new Date(hit.date + "T00:00:00Z"), splitTo: hit.numerator, splitFrom: hit.denominator,
        price: null, shares: null, amount: null, fee: null, cost: null };
      out.push(row);
      checks.push({ ticker: t.ticker, date: hit.date, splitTo: hit.numerator, splitFrom: hit.denominator, kind: "lookup" });
    } else {
      out.push(t);
      checks.push({ ticker: t.ticker, date: day(t), kind: "missing" });
    }
  }
  return { txs: out.sort((a, b) => a.date - b.date), checks };
}
