import test from "node:test";
import assert from "node:assert/strict";
import { normalizeInsight, createInsight } from "../insight.js";
import { watchRows } from "../src/lib/assets.js";
import { highlights, fmtBig, growthOf, axisSteps, dateTicks, sessionTicks, spreadLabels, viewOf, viewsFor, fcfYield, marginRows, peStats } from "../src/lib/insight.js";

const row = (type, ...xs) => ({ meta: { type: [type] }, [type]: xs.map(([asOfDate, raw]) => ({ asOfDate, currencyCode: "USD", reportedValue: { raw } })) });
const v = raw => ({ raw });

test("insight: statements merge by date and fall back to operating revenue", () => {
  const d = normalizeInsight("X", { series: [
    { meta: { type: ["annualTotalRevenue"] } },
    row("annualOperatingRevenue", ["2025-12-31", 120], ["2024-12-31", 100]),
    row("annualNetIncome", ["2025-12-31", -5]),
  ] });
  assert.deepEqual(d.annual.map(r => [r.date, r.revenue, r.netIncome]), [["2024-12-31", 100, null], ["2025-12-31", 120, -5]]);
  assert.equal(d.name, "X");
  assert.equal(d.valuation.pe, null);
});

test("insight: ratios that mix two currencies are left out", () => {
  const summary = fin => ({ summaryDetail: { currency: "USD", priceToSalesTrailing12Months: v(0.36), trailingPE: v(23) },
    defaultKeyStatistics: { priceToBook: v(66), enterpriseToEbitda: v(3) }, financialData: { financialCurrency: fin, debtToEquity: v(84) } });
  const mixed = normalizeInsight("TSM", { summary: summary("TWD") }).valuation;
  assert.deepEqual([mixed.pb, mixed.ps, mixed.evEbitda, mixed.pe], [null, null, null, 23]);
  const same = normalizeInsight("AAPL", { summary: summary("USD") });
  assert.deepEqual([same.valuation.pb, same.valuation.ps, same.health.debtToEquity], [66, 0.36, 0.84]);
});

test("insight: unknown symbol is null, news is only about the ticker and only web links", () => {
  assert.equal(normalizeInsight("ZZZ", { series: [], summary: null, search: { quotes: [{ symbol: "ZZZA" }] } }), null);
  const n = (title, link, relatedTickers) => ({ title, link, relatedTickers });
  const d = normalizeInsight("X", { search: { quotes: [{ symbol: "X", longname: "X Corp" }], news: [
    n("ok", "https://a.b/c", ["X"]), n("other", "https://a.b/d", ["Y"]), n("bad", "javascript:alert(1)", ["X"])] } });
  assert.deepEqual(d.news.map(x => x.title), ["ok"]);
  assert.equal(d.name, "X Corp");
});

test("insight: big numbers and growth", () => {
  assert.equal(fmtBig(4962812690432, "USD"), "$4.96T");
  assert.equal(fmtBig(-1500000, "THB"), "-฿1.50M");
  assert.equal(fmtBig(2.5e9, "TWD"), "TWD 2.50B");
  assert.equal(fmtBig(999999999, "USD"), "$1.00B");
  assert.equal(fmtBig(null, "USD"), "–");
  assert.equal(growthOf(150, 100), 50);
  assert.equal(growthOf(50, -10), null); // from a loss: a percentage would mislead
});

test("insight: highlights say only what the data supports", () => {
  const empty = normalizeInsight("X", { search: { quotes: [{ symbol: "X" }] } });
  assert.deepEqual(highlights(empty, null), []);
  const d = { ...empty, growth: { revenue: 0.117, eps: -0.2 }, trading: { low52: 50, high52: 100, ma200: 80 },
    analysts: { mean: 110, count: 12, votes: {} } };
  const tone = Object.fromEntries(highlights(d, 100).map(h => [h.id, h.tone]));
  assert.equal(tone.revenue, "good");
  assert.equal(tone.eps, "bad");
  assert.equal(tone.range, "info");
  assert.equal(tone.target, "info");
});

test("insight: an ETF's depositary receipt drops the issuer's company figures", () => {
  const d = normalizeInsight("E1VFVN3001.BK", { series: [row("annualNetIncome", ["2025-12-31", 5])],
    search: { quotes: [{ symbol: "E1VFVN3001.BK", longname: "DCVFMVN30 ETF", quoteType: "EQUITY", sector: "Financial Services" }] },
    summary: { summaryDetail: { trailingPE: v(59), fiftyTwoWeekHigh: v(45.5) } } });
  assert.deepEqual([d.etfReceipt, d.annual.length, d.valuation.pe, d.profile.sector, d.trading.high52], [true, 0, null, null, 45.5]);
  assert.equal(normalizeInsight("VOO", { search: { quotes: [{ symbol: "VOO", longname: "Vanguard S&P 500 ETF", quoteType: "ETF" }] } }).etfReceipt, false);
});

test("insight cache: each source has its own age, answers are saved, and an old one covers a failure", async () => {
  const H = 3600e3, saved = {}, calls = { series: 0, summary: 0, search: 0 };
  let time = 1e12, down = false;
  const source = (name, data) => async () => { calls[name]++; if (down) throw new Error("429"); return data; };
  const make = () => createInsight({ read: s => saved[s] || null, write: (s, e) => { saved[s] = e; }, now: () => time, sources: {
    series: source("series", []), summary: source("summary", { price: { longName: "X Corp" } }), search: source("search", { quotes: [] }) } });
  let get = make();
  await Promise.all([get("X"), get("X")]); // at the same time: one download
  assert.deepEqual(calls, { series: 1, summary: 1, search: 1 });
  get = make(); // restarted
  assert.equal((await get("X")).name, "X Corp");
  assert.deepEqual(calls, { series: 1, summary: 1, search: 1 });
  time += 2 * H; await get("X");
  assert.deepEqual(calls, { series: 1, summary: 1, search: 2 });
  time += 5 * H; down = true;
  const old = await get("X");
  assert.deepEqual([old.name, old.partial, old.fetchedAt], ["X Corp", false, new Date(1e12).toISOString()]);
  const n = calls.summary; await get("X");
  assert.equal(calls.summary, n); // a failure isn't retried at once
  down = false; await get("X", { fresh: true });
  assert.equal(calls.series, 2);
});

test("insight cache: unknown symbols aren't saved; nothing saved and nothing reachable is an error", async () => {
  const saved = {}, none = async () => null, fail = async () => { throw new Error("429"); };
  const make = f => createInsight({ read: () => null, write: (s, e) => { saved[s] = e; }, sources: { series: f, summary: f, search: f } });
  assert.equal(await make(none)("ZZZ"), null);
  assert.deepEqual(saved, {});
  await assert.rejects(make(fail)("X"), /429/);
});

test("price chart: clock labels follow the exchange and get finer with more room", () => {
  const at = s => Date.parse(s), ny = { start: at("2026-12-23T14:30Z"), end: at("2026-12-23T21:00Z") };
  assert.deepEqual(sessionTicks(ny, "America/New_York", 7).map(x => x.label), ["10:00", "11:00", "12:00", "13:00", "14:00", "15:00", "16:00"]);
  assert.equal(sessionTicks(ny, "America/New_York", 14)[0].label, "09:30");
  assert.equal(sessionTicks({ start: at("2026-12-23T03:45Z"), end: at("2026-12-23T10:00Z") }, "Asia/Kolkata", 7)[0].label, "10:00");
});

test("price chart: date labels start at a new day or month, and January carries its year", () => {
  const days = (from, n) => Array.from({ length: n }, (_, i) => ({ t: Date.parse(from) + i * 864e5 }));
  const year = dateTicks(days("2025-12-23", 366), "1y", "UTC", 12);
  assert.deepEqual(year.map(x => x.label).slice(0, 3), ["2026", "Feb", "Mar"]);
  assert.ok(dateTicks(days("2021-12-23", 1826), "all", "UTC", 6).every(x => /^20/.test(x.label)));
  assert.deepEqual([...new Set(dateTicks(days("2021-12-23", 1826), "all", "UTC", 10).map(x => x.label.replace(/^20../, "Jan")))], ["Jan", "Jul"]);
  assert.ok(dateTicks(days("2025-12-23", 366), "1y", "UTC", 5).length <= 5);
  assert.deepEqual(dateTicks(days("2026-12-21", 3), "5d", "UTC", 9).map(x => x.label), ["Mon 21", "Tue 22", "Wed 23"]);
  // 01:00 UTC is still the day before in New York
  assert.equal(dateTicks([{ t: Date.parse("2026-12-22T01:00Z") }], "5d", "America/New_York", 9)[0].label, "Mon 21");
});

test("price chart: price steps are round", () => {
  assert.deepEqual(axisSteps(0, 480, 4), [0, 100, 200, 300, 400, 500]);
  assert.ok(axisSteps(38.1, 38.7, 5).length >= 4);
  assert.ok(axisSteps(5, 5).every(isFinite));
});

test("watchlist rows: held first, then watched ones that aren't held", () => {
  const held = [{ ticker: "AAPL", symbol: "AAPL", assetType: "stock" }, { ticker: "BTC", symbol: "BTC-USD", assetType: "crypto" }];
  const rows = watchRows(held, [{ ticker: "ASML", type: "stock" }, { ticker: "AAPL", type: "stock" }]);
  assert.deepEqual(rows.map(r => [r.symbol, r.held, r.watched]), [["AAPL", true, true], ["BTC-USD", true, false], ["ASML", false, true]]);
});

test("labels on the price scale stay inside it and apart", () => {
  assert.deepEqual(spreadLabels([100, 300, 500], [80, 80, 80], 600, 20), [60, 260, 460]); // room for all: centred
  assert.deepEqual(spreadLabels([0, 5, 600], [80, 80, 80], 600, 20), [0, 100, 520]);      // pushed right, held at the end
  assert.deepEqual(spreadLabels([590, 595, 600], [80, 80, 80], 600, 20), [320, 420, 520]); // pushed left
  assert.equal(spreadLabels([10, 20, 30], [80, 80, 80], 270, 20), null);
});

test("insight pages: a fund and a company have different ones", () => {
  assert.deepEqual(viewsFor(true).map(([id]) => id), ["insight", "figures", "holdings", "news", "compare"]);
  assert.ok(!viewsFor(false).some(([id]) => id === "holdings"));
  assert.deepEqual([viewOf("news", true), viewOf("financials", true), viewOf("holdings", false), viewOf("valuation", false)], ["news", "holdings", "financials", "valuation"]);
});

test("free cash flow yield: in one currency, or not at all", () => {
  const d = (more = {}) => ({ health: { freeCashflow: 50 }, valuation: { marketCap: 1000 }, currency: "USD", financialCurrency: "USD", ...more });
  assert.equal(fcfYield(d()), 0.05);
  assert.equal(fcfYield(d({ currency: "GBp", financialCurrency: "GBP" })), 0.05);
  assert.equal(fcfYield(d({ financialCurrency: "TWD", rates: { major: 0.5 } })), 0.025);
  assert.equal(fcfYield(d({ financialCurrency: "TWD", rates: null })), null);
  assert.equal(fcfYield(d({ valuation: { marketCap: null } })), null);
});

test("past P/E: years and quarters once each, without losses; the middle value", () => {
  const d = normalizeInsight("X", { series: [row("annualTotalRevenue", ["2025-12-31", 1]),
    row("annualPeRatio", ["2023-12-31", 1500], ["2024-12-31", 20], ["2025-12-31", 30]), row("quarterlyPeRatio", ["2025-12-31", 30], ["2026-03-31", -4], ["2026-06-30", 24])] });
  assert.deepEqual(d.peHistory.map(p => p.pe), [1500, 20, 30, 24]);
  assert.deepEqual(peStats(d.peHistory), { median: 27, low: 20, high: 1500, since: "2023" });
  assert.equal(peStats(d.peHistory.slice(0, 2)), null);
});

test("margins are shares of revenue", () => {
  assert.deepEqual(marginRows([{ date: "a", revenue: 200, grossProfit: 100, operatingIncome: null, netIncome: -20, freeCashFlow: 10 }, { date: "b", revenue: null, netIncome: 1 }]),
    [{ date: "a", gross: 0.5, operating: null, net: -0.1, fcf: 0.05 }, { date: "b", gross: null, operating: null, net: null, fcf: null }]);
});
