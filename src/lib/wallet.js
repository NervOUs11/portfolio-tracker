// ---------- Cash wallet ----------
// All cash is kept in one wallet as plain balances per currency (no history). A portfolio's cash is
// its share (%) of the wallet: every currency pro rata, so a 40% share holds 40% of the USD, 40% of
// the THB… What no portfolio is given stays unallocated. Main (all portfolios) shows the whole wallet.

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

export const sharesTotal = shares => Object.values(shares || {}).reduce((s, v) => s + (+v || 0), 0);

// A portfolio's slice of the wallet: every balance × share %
export function scaleBalances(balances, pct) {
  const f = (+pct || 0) / 100, out = {};
  for (const [c, v] of Object.entries(balances || {})) out[c] = (+v || 0) * f;
  return out;
}
