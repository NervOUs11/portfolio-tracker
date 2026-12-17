// ---------- Position sizing simulator math (pure) ----------
import { holdingValue } from "./portfolio.js";

let SIM_SEQ = 0;
export const newBuyRow = () => ({ id: "b" + (SIM_SEQ++), side: "buy", ticker: "", price: "", shares: "", amount: "", fee: "0", feeUnit: "$" });
export const newTgtRow = () => ({ id: "t" + (SIM_SEQ++), ticker: "", pct: "", price: "", fee: "0", feeUnit: "$" });

// Current value per ticker plus cash (the "% of portfolio" denominator)
export function currentPositionValues(holdings, cash) {
  const map = {};
  let total = 0;
  for (const p of holdings) {
    const v = holdingValue(p);
    map[p.ticker] = (map[p.ticker] || 0) + v;
    total += v;
  }
  return { map, total, cash };
}

/** One row → a trade. `amount` is the cash that moves: paid incl. fee for a buy, received after fee for a sell. */
export function computeTrade(row) {
  const side = row.side === "sell" ? "sell" : "buy", sign = side === "sell" ? -1 : 1;
  const price = +row.price || 0, amount = +row.amount || 0, feeInput = +row.fee || 0;
  let shares = +row.shares || 0;
  if (!shares && amount && price) shares = (row.feeUnit === "%" ? amount / (1 + sign * feeInput / 100) : amount - sign * feeInput) / price;
  const value = shares * price;
  return { ticker: (row.ticker || "").trim().toUpperCase(), side, price, shares, value, fee: row.feeUnit === "%" ? value * feeInput / 100 : feeInput };
}

// Weight before/after per ticker given per-ticker buy (or signed trade) values
export function dilutionRows(holdings, deltaByTicker, map, grandNow, newGrand, cash, newCash) {
  const rows = [...holdings.map(p => [p.ticker, holdingValue(p)]),
    ...(cash > 0.005 || newCash > 0.005 ? [["CASH", cash]] : [])]
    .map(([t, v]) => {
      const after = t === "CASH" ? newCash : v + (deltaByTicker[t] || 0);
      return { t, before: grandNow ? v / grandNow * 100 : 0, after: newGrand ? after / newGrand * 100 : 0, isTarget: !!deltaByTicker[t] };
    });
  for (const t in deltaByTicker) if (!map[t] && t !== "CASH")
    rows.push({ t, before: 0, after: newGrand ? deltaByTicker[t] / newGrand * 100 : 0, isTarget: true, isNew: true });
  return rows.sort((a, b) => b.after - a.after);
}

// Mode 1: new buys and sells → resulting weights. A sell can't exceed what is held (`capped` says where it was cut).
// Bought units count at the price paid; sold units leave at their current value, so selling away from the
// live price changes the total by the difference.
export function simulateTrades(rows, holdings, cash) {
  const { map, total } = currentPositionValues(holdings, cash);
  const grandNow = total + cash;
  const held = {};
  for (const p of holdings) held[p.ticker] = (held[p.ticker] || 0) + p.shares;
  const left = { ...held };

  const trades = [], capped = [];
  for (const row of rows) {
    let t = computeTrade(row);
    if (!t.ticker || !(t.price > 0) || !(t.shares > 0)) continue;
    if (t.side === "sell") {
      const have = left[t.ticker] || 0;
      if (t.shares > have * (1 + 1e-9)) {
        capped.push({ ticker: t.ticker, wanted: t.shares, have });
        if (!(have > 0)) continue;
        t = computeTrade({ ...row, shares: have });
      }
      left[t.ticker] = Math.max(0, have - t.shares);
    }
    trades.push(t);
  }
  if (!trades.length) return { empty: capped.length
    ? `You don't hold ${[...new Set(capped.map(c => c.ticker))].join(", ")}, so there is nothing to sell.`
    : "Enter a ticker, price, and shares (or the total)" };

  const deltaByTicker = {}; // change of each position's value
  let totBuy = 0, totSell = 0, totFee = 0, sumDelta = 0;
  for (const t of trades) {
    const d = t.side === "buy" ? t.value : -map[t.ticker] * t.shares / held[t.ticker];
    deltaByTicker[t.ticker] = (deltaByTicker[t.ticker] || 0) + d;
    sumDelta += d; totFee += t.fee;
    if (t.side === "buy") totBuy += t.value; else totSell += t.value;
  }
  const netOut = totBuy - totSell + totFee;
  const newCash = Math.max(0, cash - netOut), shortfall = Math.max(0, netOut - cash);
  const newGrand = total + sumDelta + newCash;
  return {
    trades, capped, deltaByTicker, totBuy, totSell, totFee, netOut, cash, newCash, shortfall, grandNow, newGrand,
    dilution: dilutionRows(holdings, deltaByTicker, map, grandNow, newGrand, cash, newCash),
  };
}

// Mode 2: multi-ticker reverse solver — how much to buy/sell so each ticker reaches its target %.
// Trades settle through cash, so the total is ~conserved (minus fees); iterate on the shared
// newGrand: delta_i = f_i·newGrand − existing_i (signed: + buy, − sell), fees fed back.
export function solveTargets(rows, holdings, cash) {
  const { map, total } = currentPositionValues(holdings, cash);
  const grandNow = total + cash;
  const targets = rows.map(r => ({
    ticker: (r.ticker || "").trim().toUpperCase(), pct: +r.pct, price: +r.price || 0,
    feeInput: +r.fee || 0, unit: r.feeUnit,
  })).filter(t => t.ticker && t.pct > 0 && t.price > 0);

  if (!targets.length) return { empty: "Enter a ticker, target %, and price" };
  const sumPct = targets.reduce((s, t) => s + t.pct, 0);
  if (sumPct >= 100) return { empty: "Combined targets must be under 100% — you can't out-buy the rest of the portfolio." };
  targets.forEach(t => { t.existing = map[t.ticker] || 0; t.f = t.pct / 100; });

  let newGrand = grandNow, D = targets.map(() => 0), feeA = targets.map(() => 0), netOut = 0, totFee = 0, shortfall = 0;
  for (let iter = 0; iter < 60; iter++) {
    D = targets.map(t => t.f * newGrand - t.existing);
    feeA = targets.map((t, i) => Math.abs(D[i]) <= 0.005 ? 0 : (t.unit === "%" ? Math.abs(D[i]) * t.feeInput / 100 : t.feeInput));
    totFee = feeA.reduce((s, x) => s + x, 0);
    netOut = D.reduce((s, x) => s + x, 0) + totFee;   // buys − sell proceeds + fees
    shortfall = Math.max(0, netOut - cash);
    newGrand = grandNow - totFee + shortfall;
  }
  const plan = targets.map((t, i) => ({
    ...t, D: D[i], fee: feeA[i], shares: t.price ? Math.abs(D[i]) / t.price : 0,
    act: Math.abs(D[i]) <= 0.005 ? "hold" : (D[i] > 0 ? "buy" : "sell"),
  }));
  const deltaByTicker = {};
  let totBuy = 0, totSell = 0;
  for (const p of plan) if (p.act !== "hold") {
    deltaByTicker[p.ticker] = (deltaByTicker[p.ticker] || 0) + p.D;
    if (p.D > 0) totBuy += p.D; else totSell += -p.D;
  }
  if (!Object.keys(deltaByTicker).length)
    return { empty: "Every ticker is already at its target weight — nothing to trade." };
  const newCash = Math.max(0, cash - netOut);
  return {
    plan, map, deltaByTicker, totBuy, totSell, totFee, netOut, cash, newCash, shortfall, grandNow, newGrand,
    dilution: dilutionRows(holdings, deltaByTicker, map, grandNow, newGrand, cash, newCash),
  };
}
