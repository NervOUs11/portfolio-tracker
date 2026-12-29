// ---------- Cash wallet ----------
// All cash is kept in one wallet as plain balances per currency (no history). Each portfolio gets its
// own share (%) of each currency: shares = { <portfolio id>: { THB: 40, USD: 100 } }. What no portfolio
// is given stays unallocated. Main (all portfolios) shows the whole wallet.

export const CASH_ID = "__cash__";

export const CASH_CURRENCIES = [
  { code: "THB", name: "Thai baht", sym: "฿" },
  { code: "USD", name: "US dollar", sym: "$" },
  { code: "EUR", name: "Euro", sym: "€" },
  { code: "GBP", name: "British pound", sym: "£" },
  { code: "JPY", name: "Japanese yen", sym: "¥" },
  { code: "CNY", name: "Chinese yuan", sym: "CN¥" },
  { code: "HKD", name: "Hong Kong dollar", sym: "HK$" },
  { code: "SGD", name: "Singapore dollar", sym: "S$" },
  { code: "AUD", name: "Australian dollar", sym: "A$" },
  { code: "CHF", name: "Swiss franc", sym: "CHF " },
  { code: "KRW", name: "South Korean won", sym: "₩" },
];
export const cashSym = c => CASH_CURRENCIES.find(x => x.code === c)?.sym ?? c + " ";
export const fmtCash = (v, c) => cashSym(c) + (+v || 0).toLocaleString("en-US", {
  minimumFractionDigits: c === "JPY" || c === "KRW" ? 0 : 2, maximumFractionDigits: c === "JPY" || c === "KRW" ? 0 : 2,
});

// Yahoo symbol of a currency's price in THB (USD uses the app-wide THB=X)
export const thbRateSymbol = c => (c === "USD" ? "THB=X" : c + "THB=X");
// Rates fetched for every supported currency (other than THB / USD), so a newly added one is priced at once
export const EXTRA_RATE_SYMBOLS = CASH_CURRENCIES.map(x => x.code).filter(c => c !== "THB" && c !== "USD").map(thbRateSymbol);

// THB per 1 unit of each currency; null = rate not known yet
export function thbRates(quotes, usdthb) {
  const r = { THB: 1, USD: usdthb || null };
  for (const { code } of CASH_CURRENCIES) if (!(code in r)) r[code] = quotes[thbRateSymbol(code)]?.price ?? null;
  return r;
}

// Value of balances in the display currency (cv = makeConverter). Currencies without a rate count 0.
export function cashValue(balances, rates, cv) {
  let thb = 0, usd = 0;
  for (const [c, v] of Object.entries(balances || {})) {
    if (c === "USD") usd += +v || 0;
    else if (rates[c] != null) thb += (+v || 0) * rates[c];
  }
  return cv.now(usd, "USD") + cv.now(thb, "THB");
}
export const oneValue = (c, v, rates, cv) => cashValue({ [c]: v }, rates, cv);

// % of one currency given out, over every portfolio
export const sharesTotal = (shares, c) => Object.values(shares || {}).reduce((s, v) => s + (+v?.[c] || 0), 0);

// A portfolio's slice of the wallet: each balance × its share (%) of that currency
export function scaleBalances(balances, share) {
  const out = {};
  for (const [c, v] of Object.entries(balances || {})) out[c] = (+v || 0) * (+share?.[c] || 0) / 100;
  return out;
}

/** The currencies with a balance → [[code, amount]]. */
export const cashRows = balances => Object.entries(balances || {}).filter(([, v]) => Math.abs(v) > 0.005);
/** A portfolio's share of the wallet in words: "50% of the THB · 20% of the USD". */
export const shareText = share => Object.entries(share || {}).map(([c, v]) => `${+(+v).toFixed(2)}% of the ${c}`).join(" · ");
