import test from "node:test";
import assert from "node:assert/strict";
import { spreadBudget, planRebalance, moneyToReachTargets } from "../src/lib/rebalance.js";
import { dividendTotals, forecastDividends, cleanTax } from "../src/lib/dividends.js";
import { targetStatus, setPriceTarget } from "../src/lib/priceTargets.js";
import { computePerformance, attribution, filterChart } from "../src/lib/performance.js";
import { makeConverter } from "../src/lib/assets.js";
import { tx, near, weekdays, mockHistory } from "./helpers.js";

const items = o => Object.entries(o).map(([name, value]) => ({ name, value }));
const trade = (R, n) => R.rows.find(r => r.name === n).trade;

// ---------- Rebalance ----------
test("rebalance: the budget goes to what is furthest below target", () => {
  assert.deepEqual(spreadBudget([50, 30, -10], 20), [20, 0, 0]);
  assert.deepEqual(spreadBudget([50, 30, -10], 40), [30, 10, 0]);
  assert.deepEqual(spreadBudget([50, 30, -10], 0), [0, 0, 0]);
});

test("rebalance, buy only: enough new money hits the targets, less never sells", () => {
  const base = { items: items({ A: 600, B: 400 }), targets: { A: 50, B: 50 } };
  const full = planRebalance({ ...base, newMoney: 200 });
  near(assert, trade(full, "B"), 200);
  near(assert, trade(full, "A"), 0);
  near(assert, full.driftAfter, 0);
  const part = planRebalance({ ...base, newMoney: 100 });
  near(assert, trade(part, "B"), 100);
  near(assert, part.totSell, 0);
  assert.ok(part.driftAfter < part.driftBefore);
  const more = planRebalance({ ...base, newMoney: 1000 });
  near(assert, trade(more, "A"), 400);
  near(assert, trade(more, "B"), 600);
});

test("rebalance: the new money that reaches every target by buying alone", () => {
  const q = { items: items({ A: 600, B: 400, X: 50 }), targets: { A: 50, B: 50 }, cash: 70 };
  near(assert, moneyToReachTargets(q), 200); // untargeted X and cash stay out
  const R = planRebalance({ ...q, newMoney: 200 });
  near(assert, trade(R, "A"), 0); near(assert, trade(R, "B"), 200); near(assert, R.driftAfter, 0);
  // Cash above its own target sets the size: 1000 is 10% of 10000
  near(assert, moneyToReachTargets({ items: items({ A: 900 }), targets: { A: 90, CASH: 10 }, cash: 1000 }), 8100);
  near(assert, moneyToReachTargets({ items: items({ A: 50, B: 50 }), targets: { A: 50, B: 50 } }), 0);
  near(assert, moneyToReachTargets({ items: [], targets: { A: 100 } }), 0);
});

test("rebalance: fees are paid out of the budget", () => {
  const R = planRebalance({ items: items({ A: 600, B: 400 }), targets: { A: 50, B: 50 }, newMoney: 500, feePct: 1 });
  near(assert, R.totBuy + R.totFee, 500, 0.01);
  near(assert, R.cashAfter, 0, 0.01);
  near(assert, R.driftAfter, 0, 1e-4);
});

test("rebalance with selling needs no new money and leaves cash alone", () => {
  const R = planRebalance({ items: items({ A: 800, B: 200 }), targets: { A: 50, B: 50 }, cash: 70, mode: "both" });
  near(assert, trade(R, "A"), -300);
  near(assert, trade(R, "B"), 300);
  near(assert, R.cashAfter, 70);
  const used = planRebalance({ items: items({ A: 800, B: 200 }), targets: { A: 50, B: 50 }, cash: 100, useCash: true });
  near(assert, trade(used, "B"), 100);
  near(assert, used.cashAfter, 0);
});

test("rebalance: a cash target is kept or rebuilt", () => {
  const spend = planRebalance({ items: items({ A: 500 }), targets: { A: 90, CASH: 10 }, cash: 500 });
  near(assert, trade(spend, "A"), 400);
  near(assert, spend.cashAfter, 100);
  const low = { items: items({ A: 1000 }), targets: { A: 90, CASH: 10 }, cash: 0 };
  near(assert, planRebalance({ ...low, newMoney: 50 }).totBuy, 0); // all of it stays cash
  near(assert, planRebalance({ ...low, mode: "both" }).cashAfter, 100);
});

test("rebalance: rows with no target are left out; a target not held yet is bought", () => {
  const R = planRebalance({ items: items({ A: 100, X: 900 }), targets: { A: 50, NEW: 50 }, newMoney: 100 });
  assert.deepEqual(R.excluded, ["X"]);
  near(assert, trade(R, "NEW"), 100);
  near(assert, R.driftAfter, 0);
  assert.equal(planRebalance({ items: items({ A: 1 }), targets: {} }).empty, "no-targets");
});

test("rebalance, sell only: trims what is above target and buys nothing", () => {
  const R = planRebalance({ items: items({ A: 800, B: 200 }), targets: { A: 50, B: 50 }, cash: 10, mode: "sell", feePct: 1 });
  near(assert, R.totBuy, 0);
  near(assert, R.rows.find(r => r.name === "A").afterPct, 50, 1e-4);
  near(assert, trade(R, "B"), 0);
  near(assert, R.cashAfter, 10 + R.totSell * 0.99);
  // With a cash target the proceeds count towards it
  const C = planRebalance({ items: items({ A: 1000 }), targets: { A: 90, CASH: 10 }, mode: "sell" });
  near(assert, C.cashAfter, 100);
  near(assert, C.driftAfter, 0);
  near(assert, planRebalance({ items: items({ A: 50, B: 50 }), targets: { A: 50, B: 50 }, mode: "sell" }).totSell, 0);
});

test("rebalance, sell only: raising an amount sells exactly that, from what is furthest above target", () => {
  const base = { items: items({ A: 800, B: 200 }), targets: { A: 45, B: 45, CASH: 10 }, cash: 10, mode: "sell" };
  const R = planRebalance({ ...base, raise: 100 });
  near(assert, trade(R, "A"), -100);
  near(assert, trade(R, "B"), 0);
  near(assert, R.cashAfter, 110);
  const big = planRebalance({ ...base, raise: 700 }); // past the point where the targets are met
  near(assert, trade(big, "A"), -650);
  near(assert, trade(big, "B"), -50);
  near(assert, big.driftAfter, 0);
  const fee = planRebalance({ ...base, raise: 99, feePct: 1 });
  near(assert, fee.totSell, 100);
  near(assert, fee.cashAfter, 109);
  const over = planRebalance({ ...base, raise: 5000 });
  assert.equal(over.short, true);
  near(assert, over.totSell, 1000);
  assert.ok(over.rows.every(r => isFinite(r.afterPct)));
  assert.equal(R.short, false);
});

// ---------- Dividends ----------
test("withholding tax by market", () => {
  const ev = [{ d: "2024-03-01", sym: "VOO", symbol: "VOO", perShare: 1, shares: 100, amount: 100 },
    { d: "2024-04-01", sym: "PTT.BK", symbol: "PTT.BK", perShare: 1, shares: 100, amount: 100 }];
  const net = dividendTotals(ev, cleanTax({}));
  near(assert, net.divTotal, 85 + 90);
  near(assert, net.divByYear["2024"].VOO, 85);
  near(assert, dividendTotals(ev, null).divTotal, 200);
  assert.deepEqual(cleanTax({ us: "0", th: "" }), { us: 0, th: 10 });
  assert.deepEqual(cleanTax({ us: 500, th: "abc" }), { us: 100, th: 10 });
});

test("forecast: last year's payments repeated for today's units", () => {
  const cv = makeConverter("THB", [], 30);
  const F = forecastDividends({
    holdings: [{ ticker: "AAA", symbol: "AAA", shares: 10, cost: 6000, curValue: 12000, hasCur: true }], cv, tax: { us: 15, th: 10 }, today: "2024-12-15",
    divHist: { AAA: { currency: "USD", events: ["2023-12-15", "2024-02-29", "2024-06-03"].map(date => ({ date, amount: 1 })) } },
  });
  assert.deepEqual(F.events.map(e => e.d), ["2025-02-28", "2025-06-03"]); // the one due today is past
  near(assert, F.total, 2 * 10 * 30 * 0.85);
  near(assert, F.yieldCost, 510 / 6000 * 100);
  near(assert, F.yieldNow, 510 / 12000 * 100);
  assert.equal(F.rows[0].next, "2025-02-28");
});

// ---------- What moved the portfolio ----------
test("attribution adds up to the portfolio's P/L, in any range", async () => {
  const days = weekdays("2023-12-18", "2024-12-31");
  const restore = mockHistory(days, {
    // Adjusted closes sit below the traded price before the dividend
    AAA: { price: d => (d < "2024-06-03" ? 9.5 : 12), raw: d => (d < "2024-06-03" ? 10 : 12), dividends: [{ date: "2024-06-03", amount: 0.5 }] },
    BBB: { price: d => (d < "2024-09-02" ? 20 : 15) },
  });
  let P;
  try {
    P = await computePerformance([
      tx("2024-01-02", "Buy", "AAA", { shares: 10, cost: 100, amount: 100 }),
      tx("2024-02-01", "Buy", "BBB", { shares: 5, cost: 100, amount: 100 }),
      tx("2024-10-01", "Sell", "AAA", { shares: 10, cost: 119, amount: 120, fee: 1 }),
    ], "USD");
  } finally { restore(); }
  const all = attribution(P.contrib, P.chart, P.chart), row = (A, s) => A.rows.find(r => r.symbol === s);
  near(assert, row(all, "AAA").price, 19); // 20 gained, 1 fee
  near(assert, row(all, "AAA").div, 5);
  near(assert, row(all, "BBB").pl, -25);
  near(assert, all.total, P.mine.value - P.netInvested + P.divTotal);
  near(assert, all.rows.reduce((s, r) => s + r.contrib, 0), all.ret);
  const h2 = attribution(P.contrib, P.chart, P.chart.filter(p => p.d >= "2024-07-01"));
  near(assert, row(h2, "AAA").pl, -1);
  near(assert, row(h2, "BBB").own, -25);
  const nov = attribution(P.contrib, P.chart, filterChart(P.chart, "1m"));
  assert.equal(row(nov, "AAA"), undefined); // sold before the range
});

// ---------- Watchlist prices ----------
test("buy / sell price targets", () => {
  assert.deepEqual(targetStatus("buy", 90, 100), { hit: false, pct: (0.9 - 1) * 100 });
  assert.equal(targetStatus("buy", 100, 100).hit, true);
  assert.equal(targetStatus("sell", 110, 100).hit, false);
  assert.equal(targetStatus("sell", 110, 120).hit, true);
  assert.equal(targetStatus("buy", null, 100), null);
  const a = setPriceTarget({}, "VOO", "buy", "90");
  assert.deepEqual(setPriceTarget(a, "VOO", "sell", 120), { VOO: { buy: 90, sell: 120 } });
  assert.deepEqual(setPriceTarget(a, "VOO", "buy", ""), {});
});
