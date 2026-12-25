import test from "node:test";
import assert from "node:assert/strict";
import { dcf, implied, yearly, dcfDefaults, firmDcf, firmDefaults, firmGrowth, HORIZONS } from "../src/lib/dcf.js";
import { getRates, normalizeInsight } from "../insight.js";

const near = (a, b, tol = 1e-6) => assert.ok(Math.abs(a - b) <= tol * Math.max(1, Math.abs(b)), `${a} ≠ ${b}`);

test("dcf: every year's EPS and the terminal value, discounted, less the margin of safety", () => {
  const r = dcf({ eps: 10, growth: 0.1, pe: 15, years: 3, rate: 0.08, margin: 0.25 });
  near(r.future, 10 * 1.1 ** 3 * 15);
  near(r.terminal, r.future / 1.08 ** 3);
  near(r.earned, 11 / 1.08 + 12.1 / 1.08 ** 2 + 13.31 / 1.08 ** 3);
  near(r.fair, r.earned + r.terminal);
  near(r.price, r.fair * 0.75);
  assert.equal(dcf({ eps: 10, growth: 0.1, pe: 15, years: 5, rate: 0.1 }).rows.length, 5);
  near(dcf({ eps: 10, growth: 0.1, pe: 15, years: 5, rate: 0.1 }).fair, 200); // growth = return: today's EPS × (P/E + years)
});

test("dcf: growth holds five years, then fades to the long-run rate", () => {
  assert.deepEqual(dcf({ eps: 1, growth: 0.125, pe: 10, years: 10, rate: 0.1 }).rows.map(r => +r.growth.toFixed(4)),
    [0.125, 0.125, 0.125, 0.125, 0.125, 0.105, 0.085, 0.065, 0.045, 0.025]);
});

test("dcf: no value from a loss", () => {
  assert.equal(dcf({ eps: -2, growth: 0.1, pe: 10, years: 5, rate: 0.1 }), null);
});

test("dcf: what the price implies gives the assumptions back", () => {
  for (const years of HORIZONS) {
    const input = { eps: 5, growth: 0.12, pe: 18, years, rate: 0.1 };
    near(implied(input, dcf({ ...input, rate: 0.07 }).fair).rate, 0.07);
    near(implied(input, dcf({ ...input, growth: 0.18 }).fair).growth, 0.18);
    assert.ok(implied(input, 400).rate < 0);
    assert.equal(implied(input, 1e9).growth, null);
    assert.deepEqual(implied({ ...input, eps: -1 }, 100), { rate: null, growth: null });
  }
});

test("dcf: growth a year between fiscal years, not from a loss", () => {
  const rows = [["2022-12-31", 100, -5], ["2024-12-31", null, 3], ["2025-12-31", 133.1, 8]].map(([date, revenue, netIncome]) => ({ date, revenue, netIncome }));
  const g = yearly(rows, "revenue");
  near(g.rate, 0.1, 1e-3);
  assert.equal(g.years, 3);
  assert.equal(yearly(rows, "netIncome"), null);
});

const summary = (price, detail) => normalizeInsight("X", { summary: { price: { regularMarketPrice: { raw: price } }, summaryDetail: detail } });
test("dcf defaults: EPS is in the price's own unit; a loss falls back to the expected EPS", () => {
  const x = summary(300, { currency: "GBp", trailingPE: { raw: 15 }, forwardPE: { raw: 12 } });
  assert.deepEqual([x.valuation.eps, x.valuation.forwardEps], [20, 25]);
  assert.deepEqual([dcfDefaults(x).eps, dcfDefaults(x).growth], [20, 0.05]);
  assert.equal(dcfDefaults(summary(300, { forwardPE: { raw: 100 } })).eps, 3);
  assert.equal(dcfDefaults(summary(300, { forwardPE: { raw: -10 } })).eps, null);
  assert.equal(dcfDefaults(summary(300, { trailingPE: { raw: 2000 }, forwardPE: { raw: 150 } })).eps, 2); // hardly any profit yet
  // P/E: today's, at most 20; the expected one after a loss
  assert.deepEqual([x, summary(300, { trailingPE: { raw: 38 } }), summary(300, { forwardPE: { raw: 12 } }), summary(300, {})].map(v => dcfDefaults(v).pe), [15, 20, 12, 15]);
});

test("textbook dcf: enterprise value, less debt, per share", () => {
  const input = { fcf: 100, growth: 0.1, forever: 0.02, years: 3, wacc: 0.09, debt: 300, cash: 50, minority: 20, shares: 10, fx: 2, margin: 0.25 };
  const r = firmDcf(input), f = [110, 121, 133.1];
  near(r.earned, f[0] / 1.09 + f[1] / 1.09 ** 2 + f[2] / 1.09 ** 3);
  near(r.future, (133.1 * 1.02) / 0.07);
  near(r.terminal, r.future / 1.09 ** 3);
  near(r.equity, r.earned + r.terminal - 270);
  near(r.share.fair, (r.equity * 2) / 10);
  near(r.share.fair, r.share.earned + r.share.terminal + r.share.net);
  near(r.share.price, r.share.fair * 0.75);
  near(firmGrowth(input, firmDcf({ ...input, growth: 0.17 }).share.fair), 0.17);
  // growing at one rate throughout is the plain perpetuity, however many years are written out
  for (const years of HORIZONS) near(firmDcf({ ...input, growth: 0.02, years }).enterprise, 102 / 0.07);
  assert.equal(firmDcf({ ...input, wacc: 0.02 }), null);
  assert.equal(firmDcf({ ...input, fcf: -1 }), null);
});

test("textbook dcf defaults: cash flow before interest and the WACC", () => {
  const row = (type, ...v) => ({ meta: { type: [type] }, [type]: v.map(([asOfDate, raw]) => ({ asOfDate, currencyCode: "EUR", reportedValue: { raw } })) });
  const d = normalizeInsight("X", {
    series: [row("annualTotalRevenue", ["2024-12-31", 900], ["2025-12-31", 1000]), row("annualFreeCashFlow", ["2024-12-31", 60], ["2025-12-31", 92]),
      row("annualInterestExpense", ["2025-12-31", 10]), row("annualTotalDebt", ["2025-12-31", 125]), row("quarterlyTotalDebt", ["2026-03-31", 200]),
      row("annualTaxRateForCalcs", ["2025-12-31", 0.2]), row("quarterlyCashAndCashEquivalents", ["2026-03-31", 40])],
    summary: { price: { currency: "GBp" }, summaryDetail: { currency: "GBp", marketCap: { raw: 640 }, beta: { raw: 1.2 } },
      defaultKeyStatistics: { impliedSharesOutstanding: { raw: 100 } }, financialData: { financialCurrency: "EUR" } },
  });
  const s = firmDefaults({ ...d, rates: { riskFree: 0.04, major: 0.8, fx: 80 } });
  assert.deepEqual([s.fcf, s.average, s.debt, s.cash, s.minority, s.shares], [100, 84, 200, 40, 0, 100]);
  near(s.costEquity, 0.1); near(s.costDebt, 0.08); near(s.debtShare, 0.2); // 200 EUR = 160 GBP of 800
  near(s.wacc, 0.093); // 0.8 × 10% + 0.2 × 8% × 0.8 = 9.28%
  assert.equal(firmDefaults({ ...d, rates: { riskFree: 0.04, major: null, fx: null } }), null); // no exchange rate
});

test("rates: pence and another reporting currency", async () => {
  const rate = async s => ({ "^TNX": 4.5, "EURGBP=X": 0.8 })[s] ?? null;
  assert.deepEqual(await getRates({ currency: "GBp", financialCurrency: "EUR" }, rate), { riskFree: 0.045, major: 0.8, fx: 80 });
  assert.deepEqual(await getRates({ currency: "USD", financialCurrency: "USD" }, rate), { riskFree: 0.045, major: 1, fx: 1 });
  assert.deepEqual(await getRates({ currency: "USD", financialCurrency: "TWD" }, rate), { riskFree: 0.045, major: null, fx: null });
});
