import test from "node:test";
import assert from "node:assert/strict";
import { simulateTrades, solveTargets } from "../src/lib/sim.js";
import { near } from "./helpers.js";

const hold = (ticker, value, shares = value) => ({ ticker, symbol: ticker, shares, cost: value, curValue: value, hasCur: true });

test("a buy is paid from cash, the total only drops by the fee", () => {
  const R = simulateTrades([{ side: "buy", ticker: "AAA", price: "10", shares: "5", fee: "1", feeUnit: "$" }], [hold("AAA", 100)], 100);
  near(assert, R.newCash, 49);
  near(assert, R.newGrand, 199);
  near(assert, R.dilution.reduce((s, r) => s + r.after, 0), 100);
});

test("a sell is cut at what is held", () => {
  const R = simulateTrades([{ side: "sell", ticker: "AAA", price: "1", shares: "500", fee: "0", feeUnit: "$" }], [hold("AAA", 100)], 0);
  assert.equal(R.capped.length, 1);
  near(assert, R.newCash, 100);
});

test("target weights are hit together, fees included", () => {
  const R = solveTargets([
    { ticker: "AAA", pct: "50", price: "1", fee: "1", feeUnit: "%" },
    { ticker: "BBB", pct: "20", price: "1", fee: "1", feeUnit: "%" },
  ], [hold("AAA", 800), hold("BBB", 100)], 100);
  near(assert, R.dilution.find(r => r.t === "AAA").after, 50, 1e-4);
  near(assert, R.dilution.find(r => r.t === "BBB").after, 20, 1e-4);
  near(assert, R.newGrand, 1000 - R.totFee, 1e-4);
});
