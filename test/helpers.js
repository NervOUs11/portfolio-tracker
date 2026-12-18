// Shared helpers for the calculation tests (no network, no data/ folder).
let seq = 0;
export const day = iso => new Date(iso + "T00:00:00Z");
export const tx = (date, action, ticker, o = {}) => ({
  id: "x" + seq++, date: day(date), action, ticker, assetType: "stock", currency: "USD", fx: null,
  price: null, shares: null, amount: null, fee: null, cost: null, note: "", ...o,
});
export const near = (assert, got, want, eps = 1e-6, msg) =>
  assert.ok(Math.abs(got - want) <= eps, `${msg ? msg + ": " : ""}expected ${want}, got ${got}`);

/** Weekdays from..to (ISO, inclusive). */
export function weekdays(from, to) {
  const out = [];
  for (let d = day(from); d <= day(to); d = new Date(+d + 86400000)) {
    if (d.getUTCDay() % 6) out.push(d.toISOString().slice(0, 10));
  }
  return out;
}

/**
 * Replace fetch with canned history. hist: { SYM: { price: iso => number, raw?, currency?, dividends? } }.
 * VOO, QQQ and THB=X are flat unless given. Returns a function that restores the real fetch.
 */
export function mockHistory(days, hist) {
  const all = { VOO: { price: () => 100 }, QQQ: { price: () => 100 }, "THB=X": { price: () => 30, currency: "THB" }, ...hist };
  const real = globalThis.fetch;
  globalThis.fetch = async url => {
    const u = new URL(url, "http://x");
    if (u.pathname === "/api/quotes") return { ok: false, status: 502, json: async () => ({}) }; // last closes are used
    const h = all[u.searchParams.get("symbol")];
    if (!h) return { ok: false, status: 502, json: async () => ({}) };
    return { ok: true, status: 200, json: async () => ({
      currency: h.currency || "USD", dividends: h.dividends || [], splits: [],
      series: days.map(d => ({ date: d, close: h.price(d), ...(h.raw ? { raw: h.raw(d) } : {}) })),
    }) };
  };
  return () => { globalThis.fetch = real; };
}
