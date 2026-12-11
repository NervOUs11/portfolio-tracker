// ---------- CSV import review: what is each ticker? ----------
// Before an imported CSV is saved, every ticker is looked up as each kind of asset it could be —
// a US/global listing (AAPL), a Thai stock (PTT → PTT.BK), a coin (BTC → BTC-USD) and a Thai fund
// code (FUND:K-USA-A(A)) — and the user confirms the asset type (and US / Thailand market) per ticker.
// The preselection uses the CSV's own asset type / currency when given, else the price closest to
// the price paid in the CSV.

import { isRatioSplit, fmtRatio } from "./splits.js";

const isBare = t => /^[A-Z0-9&]+$/.test(t); // no market suffix or pair (".BK", "-USD", "=X", "(A)")

// Every symbol to fetch a quote for
export function reviewSymbols(txs) {
  const out = new Set();
  for (const T of new Set(txs.map(t => t.ticker))) {
    out.add(T);
    out.add("FUND:" + T);
    if (isBare(T)) { out.add(T + ".BK"); out.add(T + "-USD"); }
  }
  return [...out];
}

const median = xs => {
  const s = xs.filter(x => x > 0).sort((a, b) => a - b);
  return s.length ? s[Math.floor(s.length / 2)] : null;
};
const quoteCcy = q => (q.currency === "THB" ? "THB" : "USD");
const kindOf = q => (q.quoteType === "ETF" ? "etf" : "stock");

/**
 * One review row per ticker: { ticker, rowCount, avgPrice, statedCcy, statedType, found, type, market }.
 * found: the quotes that exist — us (T as listed), th (T.BK), crypto (T-USD / T), fund (FUND:T).
 * rate: THB per USD, to compare a CSV price with a quote in the other currency.
 */
export function buildImportReview(txs, quotes, rate, existing = []) {
  const rows = [];
  for (const T of [...new Set(txs.map(t => t.ticker))]) {
    const mine = txs.filter(t => t.ticker === T);
    const avgPrice = median(mine.map(t => t.price));
    const statedCcy = mine.find(t => !t.ccyDefaulted)?.currency || null;
    const statedType = mine.find(t => t.assetType)?.assetType || null;

    const q = sym => (quotes[sym]?.price ? quotes[sym] : null);
    const self = q(T);
    const found = {
      us: self && self.quoteType !== "CRYPTOCURRENCY" ? self : null,
      th: isBare(T) ? q(T + ".BK") : null,
      crypto: self?.quoteType === "CRYPTOCURRENCY" ? self
        : (isBare(T) && q(T + "-USD")?.quoteType === "CRYPTOCURRENCY" ? q(T + "-USD") : null),
      fund: q("FUND:" + T),
    };

    // Candidates as (type, market, quote)
    const cands = [];
    if (found.us) cands.push({ type: kindOf(found.us), market: "us", quote: found.us });
    if (found.th) cands.push({ type: kindOf(found.th), market: "th", quote: found.th });
    if (found.crypto) cands.push({ type: "crypto", market: "us", quote: found.crypto });
    if (found.fund) cands.push({ type: "fund", market: "th", quote: found.fund });

    // Score: distance of the CSV price from the quote (log scale) + penalties for contradicting the CSV
    const score = c => {
      let s = 0;
      if (avgPrice) {
        let p = avgPrice;
        if (statedCcy && statedCcy !== quoteCcy(c.quote)) p = statedCcy === "USD" ? p * rate : p / rate;
        s += Math.abs(Math.log(p / c.quote.price));
      }
      if (statedCcy && statedCcy !== quoteCcy(c.quote)) s += 1.5;
      if (statedType && statedType !== c.type && !(statedType === "etf" && c.type === "stock")) s += 10;
      return s;
    };
    const best = cands.slice().sort((a, b) => score(a) - score(b))[0];

    let type, market;
    if (statedType && (!best || best.type !== statedType)) {
      // The CSV says what it is: keep that type, on the market that has a listing for it
      type = statedType;
      market = statedType === "fund" ? "th" : (found.th && !found.us) || (found.th && statedCcy === "THB") ? "th" : "us";
    } else if (best) ({ type, market } = best);
    else { type = "stock"; market = T.endsWith(".BK") ? "th" : "us"; }

    // Already in the portfolio (as T, or as T.BK for a Thai stock): keep what it is saved as
    const saved = existing.find(t => t.ticker === T) || (isBare(T) && existing.find(t => t.ticker === T + ".BK"));
    if (saved?.assetType) {
      type = saved.assetType;
      market = type === "fund" || saved.ticker.endsWith(".BK") ? "th" : "us";
    }

    rows.push({ ticker: T, rowCount: mine.length, avgPrice, statedCcy, statedType, found, type, market, saved: !!saved });
  }
  return rows;
}

// The quote the current choice will be priced from (null → no price found for it)
export function chosenQuote(r) {
  if (r.type === "fund") return r.found.fund;
  if (r.type === "crypto") return r.found.crypto;
  return r.market === "th" && r.found.th ? r.found.th : r.found.us;
}

// Ticker as it will be saved
export function chosenTicker(r) {
  if ((r.type === "stock" || r.type === "etf") && r.market === "th" && isBare(r.ticker)) return r.ticker + ".BK";
  return r.ticker;
}

// ---------- Adding a CSV to a portfolio that already has transactions ----------
// A row is the same trade when date, ticker, action, units and price match (a split: date, ticker,
// ratio). Matching rows keep the saved version; only rows not yet in the portfolio are added.
// Counted, not just looked up: two identical buys in the CSV against one saved adds one.
const rnd = (v, dp) => (v == null || v === "" ? "" : String(Math.round(Number(v) * 10 ** dp) / 10 ** dp));
export const txKey = t => [
  t.date.toISOString().slice(0, 10), t.ticker, t.action,
  isRatioSplit(t) ? fmtRatio(t) : rnd(t.shares, 6), isRatioSplit(t) ? "" : rnd(t.price, 4),
].join("|");

export function mergeImport(existing, incoming) {
  const have = new Map();
  for (const t of existing) { const k = txKey(t); have.set(k, (have.get(k) || 0) + 1); }
  const added = [];
  let skipped = 0;
  for (const t of incoming) {
    const k = txKey(t), n = have.get(k) || 0;
    if (n > 0) { have.set(k, n - 1); skipped++; } else added.push(t);
  }
  return { txs: [...existing, ...added].sort((a, b) => a.date - b.date), added: added.length, skipped };
}

// Apply the choices: ticker (+ ".BK"), asset type, THB for Thai stocks / funds when the CSV didn't
// say which currency, and Total paid = NAV × units for fund buys missing it. The parse-time
// ccyDefaulted / ratioFrom markers are dropped.
export function applyImportChoices(txs, rows) {
  const byTicker = Object.fromEntries(rows.map(r => [r.ticker, r]));
  return txs.map(({ ccyDefaulted, ratioFrom, ...t }) => {
    const r = byTicker[t.ticker];
    if (!r) return t;
    const thai = r.type === "fund" || ((r.type === "stock" || r.type === "etf") && r.market === "th");
    const out = { ...t, ticker: chosenTicker(r), assetType: r.type, currency: ccyDefaulted && thai ? "THB" : t.currency };
    // Thai fund buy without a Total paid column: total paid = NAV × units (fee is inside the NAV)
    if (r.type === "fund" && t.action === "Buy" && t.amount == null && t.price != null && t.shares != null) {
      out.amount = Math.round(t.price * t.shares * 100) / 100;
      if (out.cost == null) out.cost = Math.round((out.amount - (t.fee || 0)) * 100) / 100;
    }
    return out;
  });
}
