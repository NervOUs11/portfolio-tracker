import test from "node:test";
import assert from "node:assert/strict";
import { computeHoldings, computeRealized, computeSummary, applyLivePrices, totalPaid, investedOf, netProceeds } from "../src/lib/portfolio.js";
import { makeConverter } from "../src/lib/assets.js";
import { convertSplitPairs, niceFraction } from "../src/lib/splits.js";
import { day, tx, near } from "./helpers.js";

const usd = makeConverter("USD", [], 30);

test("average cost: a sale takes out its share of the basis and leaves the average unchanged", () => {
  const txs = [
    tx("2024-01-02", "Buy", "AAA", { shares: 10, cost: 100, amount: 101, fee: 1 }),
    tx("2024-02-01", "Buy", "AAA", { shares: 10, cost: 200, amount: 202, fee: 2 }),
    tx("2024-03-01", "Sell", "AAA", { shares: 5, amount: 130, fee: 1, cost: 129 }),
  ];
  const [h] = computeHoldings(txs, usd);
  near(assert, h.shares, 15);
  near(assert, h.cost, 225);
  near(assert, h.cost / h.shares, 15);
  const r = computeRealized(txs, usd);
  near(assert, r.total, 129 - 75);
  near(assert, r.byYear[0].pl, 54);
  // Net invested counts the fee on both sides
  near(assert, computeSummary(txs, [h], usd).netInvested, 101 + 202 - 129);
});

test("a position sold completely disappears; selling more than is held only uses the held basis", () => {
  const txs = [tx("2024-01-02", "Buy", "AAA", { shares: 10, cost: 100 }), tx("2024-02-01", "Sell", "AAA", { shares: 12, cost: 150 })];
  assert.equal(computeHoldings(txs, usd).length, 0);
  const { sales } = computeRealized(txs, usd);
  near(assert, sales[0].basis, 100);
  assert.equal(sales[0].oversold, true);
});

test("split: units are multiplied, the basis stays, no money moves", () => {
  const txs = [
    tx("2024-01-02", "Buy", "AAA", { shares: 10, cost: 100 }),
    tx("2024-02-01", "Split", "AAA", { splitTo: 4, splitFrom: 1 }),
    tx("2024-03-01", "Split", "AAA", { splitTo: 1, splitFrom: 2 }),
  ];
  const [h] = computeHoldings(txs, usd);
  near(assert, h.shares, 20);
  near(assert, h.cost, 100);
  near(assert, computeSummary(txs, [h], usd).netInvested, 100);
});

test("an old Sell + Split pair becomes one ratio row", () => {
  const { txs, converted } = convertSplitPairs([
    tx("2024-01-02", "Buy", "AAA", { shares: 10, cost: 100 }),
    tx("2024-02-01", "Sell", "AAA", { shares: 10, cost: 120 }),
    tx("2024-02-01", "Split", "AAA", { shares: 40, cost: 120 }),
  ]);
  assert.equal(txs.length, 2);
  assert.deepEqual([converted[0].splitTo, converted[0].splitFrom], [4, 1]);
  near(assert, computeHoldings(txs, usd)[0].shares, 40);
  assert.deepEqual(niceFraction(0.1), [1, 10]);
  assert.deepEqual(niceFraction(1.5), [3, 2]);
});

test("missing money columns are filled in", () => {
  const t = tx("2024-01-02", "Buy", "AAA", { shares: 10, price: 5, fee: 2 });
  near(assert, totalPaid(t), 50);
  near(assert, investedOf(t), 48);
  near(assert, totalPaid(tx("2024-01-02", "Buy", "AAA", { cost: 48, fee: 2 })), 50);
  near(assert, netProceeds(tx("2024-01-02", "Sell", "AAA", { shares: 10, price: 5, fee: 2 })), 48);
});

test("currency: trades use the trade-date rate (or their own), live prices today's", () => {
  const cv = makeConverter("THB", [{ date: "2024-01-02", close: 30 }, { date: "2024-02-01", close: 33 }], 36);
  assert.equal(cv.rateOn("2024-01-20"), 30);   // carried forward
  assert.equal(cv.rateOn("2023-01-01"), 30);   // before the series: the first rate
  near(assert, cv.tx({ date: day("2024-02-01"), currency: "USD" }, 10), 330);
  near(assert, cv.tx({ date: day("2024-02-01"), currency: "USD", fx: 34 }, 10), 340);
  near(assert, cv.tx({ date: day("2024-02-01"), currency: "THB" }, 10), 10);
  const hs = applyLivePrices(computeHoldings([tx("2024-01-02", "Buy", "AAA", { shares: 10, cost: 100 })], cv), { AAA: { price: 12, currency: "USD" } }, cv);
  near(assert, hs[0].cost, 3000);
  near(assert, hs[0].curValue, 12 * 36 * 10);
});
