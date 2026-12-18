import test from "node:test";
import assert from "node:assert/strict";
import { xirr, computePerformance, rangeTWR, rangeMWR, drawdownStats, streakStats, filterChart } from "../src/lib/performance.js";
import { day, tx, near, weekdays, mockHistory } from "./helpers.js";

const days = weekdays("2023-12-18", "2024-12-31");
const run = async (txs, hist, base) => {
  const restore = mockHistory(days, hist);
  try { return await computePerformance(txs, base); } finally { restore(); }
};

test("XIRR", () => {
  near(assert, xirr([{ date: day("2023-01-01"), amount: -100 }, { date: day("2024-01-01"), amount: 110 }]), Math.pow(1.1, 365.25 / 365) - 1, 1e-6);
  near(assert, xirr([{ date: day("2023-01-01"), amount: -100 }, { date: day("2024-01-01"), amount: 50 }]), Math.pow(0.5, 365.25 / 365) - 1, 1e-6);
  // Solution makes the net present value zero with several flows
  const flows = [["2022-01-01", -100], ["2022-07-01", -50], ["2023-03-01", 30], ["2024-01-01", 150]].map(([d, amount]) => ({ date: day(d), amount }));
  const r = xirr(flows);
  near(assert, flows.reduce((s, f) => s + f.amount / Math.pow(1 + r, (f.date - flows[0].date) / (365.25 * 86400000)), 0), 0, 1e-5);
  assert.equal(xirr([{ date: day("2023-01-01"), amount: -1 }]), null);
  assert.equal(xirr([{ date: day("2023-01-01"), amount: -1 }, { date: day("2024-01-01"), amount: -1 }]), null);
});

test("TWR ignores the size and timing of deposits", async () => {
  // 10 → 12 on 1 March, → 9 on 1 June
  const price = d => (d < "2024-03-01" ? 10 : d < "2024-06-03" ? 12 : 9);
  const P = await run([
    tx("2024-01-02", "Buy", "AAA", { shares: 10, cost: 100, amount: 100 }),
    tx("2024-04-01", "Buy", "AAA", { shares: 100, cost: 1200, amount: 1200 }),
  ], { AAA: { price } });
  near(assert, P.twr, 0.9);
  near(assert, P.yearTWR["2024"], 0.9);
  near(assert, P.maxDD, 9 / 12 - 1);
  near(assert, P.mine.value, 990);
  near(assert, P.netInvested, 1300);
  near(assert, rangeTWR(P.chart).mine, -0.1);
  near(assert, rangeMWR(P.chart, null).mine.profit, -310);
  assert.ok(P.mine.mwr < P.twrAnnual); // the big deposit came just before the fall
});

test("benchmarks mirror every flow", async () => {
  const P = await run([
    tx("2024-01-02", "Buy", "AAA", { shares: 10, cost: 100, amount: 100 }),
    tx("2024-07-01", "Sell", "AAA", { shares: 5, cost: 50, amount: 50 }),
  ], { AAA: { price: () => 10 }, VOO: { price: d => (d < "2024-07-01" ? 100 : 200) } });
  near(assert, P.bench.find(b => b.name === "VOO").value, (1 - 0.25) * 200);
  near(assert, P.bench.find(b => b.name === "QQQ").value, 50);
});

test("a split is no gain: history is already split-adjusted", async () => {
  const P = await run([
    tx("2024-01-02", "Buy", "AAA", { shares: 10, cost: 400, amount: 400 }),
    tx("2024-06-03", "Split", "AAA", { splitTo: 4, splitFrom: 1 }),
  ], { AAA: { price: () => 10 } }); // traded at 40 before the split
  near(assert, P.twr, 1);
  near(assert, P.mine.value, 400);
});

test("dividends: units held on the ex-date × amount", async () => {
  const P = await run([
    tx("2024-01-02", "Buy", "AAA", { shares: 10, cost: 100, amount: 100 }),
    tx("2024-05-01", "Sell", "AAA", { shares: 4, cost: 40, amount: 40 }),
  ], { AAA: { price: () => 10, dividends: [{ date: "2023-12-20", amount: 9 }, { date: "2024-03-01", amount: 0.5 }, { date: "2024-06-03", amount: 0.5 }] } });
  near(assert, P.divTotal, 5 + 3);
  assert.equal(P.divEvents.length, 2);
});

test("in THB the return includes the currency move", async () => {
  const P = await run([tx("2024-01-02", "Buy", "AAA", { shares: 10, cost: 100, amount: 100 })],
    { AAA: { price: () => 10 }, "THB=X": { price: d => (d < "2024-06-03" ? 30 : 33), currency: "THB" } }, "THB");
  near(assert, P.twr, 1.1);
  near(assert, P.mine.value, 3300);
});

test("drawdown, streaks and range filter", () => {
  const rets = [["2024-01-02", 0.1], ["2024-01-03", -0.2], ["2024-01-04", -0.1], ["2024-01-05", 0], ["2024-01-08", 0.5]].map(([d, r]) => ({ d, r }));
  const dd = drawdownStats(rets);
  near(assert, dd.worst.dd, 0.8 * 0.9 - 1);
  assert.equal(dd.worst.recovered, "2024-01-08");
  const s = streakStats(rets);
  assert.equal(s.down.days, 2);
  assert.equal(s.current.days, 1);
  const chart = days.map(d => ({ d }));
  assert.equal(filterChart(chart, "ytd")[0].d, "2024-01-01");
  assert.equal(filterChart(chart, "y:2023").at(-1).d, "2023-12-29");
});
