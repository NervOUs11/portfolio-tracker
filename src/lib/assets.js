// ---------- Asset types, quote symbols, currencies & FX conversion (pure) ----------

// The colours come from the theme or Settings (TEXT_COLORS in appearance.js)
export const ASSET_TYPES = [
  { id: "stock",  label: "Stock",     placeholder: "AAPL / PTT.BK", color: "var(--type-stock)" },
  { id: "etf",    label: "ETF",       placeholder: "VOO",           color: "var(--type-etf)" },
  { id: "fund",   label: "Thai fund", placeholder: "K-USA-A(A)",    color: "var(--type-fund)" },
  { id: "crypto", label: "Crypto",    placeholder: "BTC",           color: "var(--type-crypto)" },
];
export const assetLabel = id => ASSET_TYPES.find(a => a.id === id)?.label ?? "Stock";
export const assetColor = id => ASSET_TYPES.find(a => a.id === id)?.color ?? "#8E8E93";

export const CURRENCIES = ["USD", "THB"];
export const ccySym = c => (c === "THB" ? "฿" : "$");
export const txCcy = t => (t.currency === "THB" ? "THB" : "USD");

// Normalize free-text asset types from a CSV / older data
export function normAssetType(s) {
  const v = String(s || "").trim().toLowerCase();
  if (!v) return null;
  if (/fund|กองทุน|mutual/.test(v)) return "fund";
  if (/crypto|คริปโต|coin/.test(v)) return "crypto";
  if (/etf/.test(v)) return "etf";
  if (/stock|หุ้น|equity|share/.test(v)) return "stock";
  return null;
}

// The symbol prices are fetched under:
//   stock / ETF → the ticker as typed (Yahoo: AAPL, VOO, PTT.BK)
//   crypto      → BTC → BTC-USD (Binance first on the server, then Bitkub, then Yahoo);
//                 a ticker with a pair (ETH-USD) is kept
//   Thai fund   → FUND:<code> (NAV from Finnomena on the server)
export function quoteSymbol(ticker, type) {
  const t = String(ticker || "").trim().toUpperCase();
  if (type === "fund") return "FUND:" + t;
  if (type === "crypto") return t.includes("-") ? t : t + "-USD";
  return t;
}

/** What the Watchlist shows: held first (portfolio order), then watched-only tickers in the order they were added. */
export function watchRows(holdings, watch) {
  const out = holdings.map(p => ({
    ticker: p.ticker, type: p.assetType || "stock", symbol: p.symbol, held: true,
    watched: watch.some(w => w.ticker === p.ticker),
  }));
  const heldSyms = new Set(out.map(r => r.symbol));
  for (const w of watch) {
    const symbol = quoteSymbol(w.ticker, w.type);
    if (!heldSyms.has(symbol)) out.push({ ticker: w.ticker, type: w.type, symbol, held: false, watched: true });
  }
  return out;
}

// ---------- Exchange pair tickers → coin + the currency paid ----------
// THB_BTC / BTC_THB (Bitkub) → BTC paid in THB; BTC_USDT / BTC/USDT → BTC paid in USD.
// BTCUSDT (no separator) is only read as a pair when the row is already crypto. "-" is left alone:
// BTC-USD is Yahoo's price symbol, not what was paid, and fund codes use "-" too.
const PAIR_QUOTES = "THB|USDT|USDC|FDUSD|BUSD|USD";
export function splitCryptoPair(ticker, isCrypto = false) {
  const t = String(ticker || "").trim().toUpperCase();
  const sep = "[_/]";
  const ccy = q => (q === "THB" ? "THB" : "USD");
  let m = t.match(new RegExp(`^THB${sep}([A-Z0-9]+)$`));                    // THB_BTC
  if (m) return { coin: m[1], currency: "THB" };
  m = t.match(new RegExp(`^([A-Z0-9]+)${sep}(${PAIR_QUOTES})$`));            // BTC_THB, BTC/USDT
  if (m) return { coin: m[1], currency: ccy(m[2]) };
  m = isCrypto && t.match(/^([A-Z0-9]+?)(USDT|USDC|FDUSD)$/);                // BTCUSDT
  if (m) return { coin: m[1], currency: "USD" };
  return null;
}

// A transaction whose ticker is a pair becomes that coin, as crypto, paid in the pair's currency
export function normCryptoTx(t) {
  const p = splitCryptoPair(t.ticker, t.assetType === "crypto");
  if (!p) return t;
  return { ...t, ticker: p.coin, assetType: "crypto", currency: p.currency, ccyDefaulted: false };
}
// The currency an asset is priced in, read from its quote symbol (for when there is no live quote)
export const symbolCcy = symbol => (/^FUND:|\.BK$|-THB$/.test(symbol) ? "THB" : "USD");
export const txSymbol = t => quoteSymbol(t.ticker, t.assetType);

// Asset type for a holding whose transactions carry none (older data): ask the quote
export function inferAssetType(quoteType) {
  switch (quoteType) {
    case "ETF": return "etf";
    case "CRYPTOCURRENCY": return "crypto";
    case "THAIFUND": return "fund";
    default: return "stock";
  }
}

// ---------- FX ----------
// All rates are THB per 1 USD (Yahoo "THB=X").
const FALLBACK_USDTHB = 33;

export function convert(amount, from, to, rate) {
  if (amount == null || from === to) return amount;
  return from === "USD" ? amount * rate : amount / rate;
}

/**
 * Converter into a portfolio's base currency.
 * series: [{date, close}] daily THB=X history (may be empty); live: current THB=X rate (may be null).
 *   cv.tx(t, amount)       → a transaction's amount, at the trade-date rate (or the tx's own fx)
 *   cv.now(amount, ccy)    → today's rate
 *   cv.rateFor(t)          → THB per USD used for that transaction
 */
export function makeConverter(base, series = [], live = null) {
  const dates = series.map(s => s.date), vals = series.map(s => s.close);
  const liveRate = live || vals[vals.length - 1] || FALLBACK_USDTHB;
  const rateOn = iso => {
    if (!dates.length) return liveRate;
    let lo = 0, hi = dates.length - 1, ans = -1;
    while (lo <= hi) { const m = (lo + hi) >> 1; if (dates[m] <= iso) { ans = m; lo = m + 1; } else hi = m - 1; }
    return vals[ans < 0 ? 0 : ans];
  };
  const rateFor = t => (+t.fx > 0 ? +t.fx : rateOn(t.date.toISOString().slice(0, 10)));
  return {
    base, live: liveRate, approximate: !live && !dates.length, rateOn, rateFor,
    tx: (t, amount) => convert(amount, txCcy(t), base, rateFor(t)),
    now: (amount, ccy) => convert(amount, ccy === "THB" ? "THB" : "USD", base, liveRate),
  };
}
