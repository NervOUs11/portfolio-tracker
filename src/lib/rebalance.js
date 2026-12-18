// ---------- Rebalancing towards the saved target allocation (pure) ----------

/**
 * Spread `budget` over rows that need money so the result is as close to the targets as it can be
 * (least squares): buy_i = max(0, need_i − λ), with λ chosen so the buys add up to the budget.
 * The rows furthest below target are filled first. Needs a budget ≤ the sum of the positive needs;
 * with a larger one λ turns negative and the rest is spread evenly.
 */
export function spreadBudget(needs, budget) {
  if (!(budget > 0) || !needs.length) return needs.map(() => 0);
  const sorted = needs.slice().sort((a, b) => b - a);
  let sum = 0, lambda = 0;
  for (let k = 0; k < sorted.length; k++) {
    sum += sorted[k];
    lambda = (sum - budget) / (k + 1);
    if (k + 1 === sorted.length || sorted[k + 1] <= lambda) break;
  }
  return needs.map(n => Math.max(0, n - lambda));
}

/**
 * What to trade to move towards the targets.
 *   items:    [{ name, value }] current values (no cash row)
 *   targets:  { name: % } — `cashName` in it makes cash part of the plan
 *   newMoney: money added now; cash: cash already there
 *   useCash:  also spend the existing cash (only when cash has no target: with one, it always takes part)
 *   mode:     "buy" = only buy, "both" = also sell what is above target, "sell" = only sell
 *   raise:    "sell" only: the cash wanted from the sales, after fees. It is taken from what is furthest above
 *             target, and cash and its target stay out of it. 0 = just trim what is above target, the
 *             proceeds stay as cash
 *   feePct:   fee in % of every trade
 * Items without a target are left alone and stay out of the percentages.
 * → { empty } or { short (raise is more than everything held), rows: [{ name, value, target, before, trade, fee, after, afterPct, isCash? }],
 *     excluded, totBuy, totSell, totFee, cashAfter, total, driftBefore, driftAfter }
 */
export function planRebalance({ items, targets, cashName = "CASH", newMoney = 0, cash = 0, useCash = false, mode = "buy", raise = 0, feePct = 0 }) {
  const tgt = Object.fromEntries(Object.entries(targets || {}).filter(([, v]) => +v > 0).map(([k, v]) => [k, +v]));
  const selling = mode === "sell", wanted = selling ? Math.max(0, +raise || 0) : 0;
  if (wanted) delete tgt[cashName];
  const sumT = Object.values(tgt).reduce((s, v) => s + v, 0);
  if (!(sumT > 0)) return { empty: "no-targets" };
  const money = selling ? 0 : Math.max(0, +newMoney || 0), fee = Math.min(0.99, Math.max(0, +feePct || 0) / 100), have = Math.max(0, cash);
  const cashT = (tgt[cashName] || 0) / sumT;
  const cashIn = cashT > 0 || (useCash && !selling) ? have : 0; // existing cash that takes part in the plan

  const valueOf = {};
  for (const it of items) valueOf[it.name] = (valueOf[it.name] || 0) + it.value;
  const names = Object.keys(tgt).filter(n => n !== cashName);
  const excluded = Object.keys(valueOf).filter(n => !(tgt[n] > 0) && valueOf[n] > 0.005);
  const values = names.map(n => valueOf[n] || 0), shares = names.map(n => tgt[n] / sumT);
  const held = values.reduce((s, v) => s + v, 0);
  const start = held + cashIn + money;
  if (!(start > 0) || (selling && !(held > 0))) return { empty: "nothing" };
  const gross = Math.min(held, wanted / (1 - fee)); // what has to be sold to be left with `wanted`

  // Fees shrink the total the targets apply to, and the trades set the fees: iterate
  let trades = names.map(() => 0), total = start, totFee = 0;
  for (let k = 0; k < 80; k++) {
    const needs = values.map((v, i) => shares[i] * total - v);
    trades = wanted ? spreadBudget(values.map((v, i) => v - shares[i] * (held - gross)), gross).map(d => -d)
      : selling ? needs.map(d => Math.min(0, d))
      : mode === "both" ? needs
      : spreadBudget(needs, Math.max(0, cashIn + money - cashT * total) / (1 + fee));
    totFee = trades.reduce((s, d) => s + Math.abs(d), 0) * fee;
    total = start - totFee;
  }
  trades = trades.map(d => (Math.abs(d) < 0.005 ? 0 : d));
  totFee = trades.reduce((s, d) => s + Math.abs(d), 0) * fee;
  total = wanted ? held - gross : start - totFee; // money raised leaves the portfolio

  const pool = held + cashIn; // before: without the new money
  const rows = names.map((name, i) => ({
    name, value: values[i], target: shares[i] * 100, before: pool > 0 ? values[i] / pool * 100 : 0,
    trade: trades[i], fee: Math.abs(trades[i]) * fee, after: values[i] + trades[i], afterPct: total > 0.005 ? (values[i] + trades[i]) / total * 100 : 0,
  }));
  const net = trades.reduce((s, d) => s + d, 0) + totFee;
  if (cashT > 0) {
    const after = cashIn + money - net;
    rows.push({ name: cashName, isCash: true, value: cashIn, target: cashT * 100, before: pool > 0 ? cashIn / pool * 100 : 0,
      trade: after - cashIn, fee: 0, after, afterPct: after / total * 100 });
  }
  const drift = k => Math.max(...rows.map(r => Math.abs(r[k] - r.target)));
  return {
    short: wanted * (1 + 1e-9) > held * (1 - fee),
    rows: rows.sort((a, b) => (selling ? a.trade - b.trade : b.trade - a.trade) || b.target - a.target), excluded,
    totBuy: trades.reduce((s, d) => s + Math.max(0, d), 0), totSell: trades.reduce((s, d) => s + Math.max(0, -d), 0),
    totFee, cashAfter: have + money - net, total,
    driftBefore: pool > 0 ? drift("before") : null, driftAfter: drift("afterPct"),
  };
}

/**
 * The new money that makes every target reachable by buying alone: the row furthest above its target sets
 * the size the portfolio has to grow to. Cash counts only when it has a target. Same inputs as planRebalance.
 */
export function moneyToReachTargets({ items, targets, cashName = "CASH", cash = 0 }) {
  const tgt = Object.entries(targets || {}).filter(([, v]) => +v > 0).map(([k, v]) => [k, +v]);
  const sumT = tgt.reduce((s, [, v]) => s + v, 0);
  const valueOf = name => (name === cashName ? Math.max(0, cash) : items.reduce((s, it) => s + (it.name === name ? it.value : 0), 0));
  const held = tgt.reduce((s, [k]) => s + valueOf(k), 0);
  return Math.max(0, Math.max(0, ...tgt.map(([k, v]) => valueOf(k) * sumT / v)) - held);
}
