// ---------- Position sizing simulator math (pure) ----------
import { holdingValue } from "./portfolio.js";

let SIM_SEQ = 0;
export const newBuyRow = () => ({ id: "b" + (SIM_SEQ++), ticker: "", price: "", shares: "", amount: "", fee: "0", feeUnit: "$" });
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

export function computeBuyRow(row) {
  const price = +row.price || 0;
  let shares = +row.shares || 0;
  const amount = +row.amount || 0;
  const feeInput = +row.fee || 0, unit = row.feeUnit;
  let buyValue, feeAmount;
  if (shares) { buyValue = shares * price; feeAmount = unit === "%" ? buyValue * feeInput / 100 : feeInput; }
  else if (amount && price) {
    if (unit === "%") { buyValue = amount / (1 + feeInput / 100); feeAmount = amount - buyValue; }
    else { buyValue = amount - feeInput; feeAmount = feeInput; }
    shares = price ? buyValue / price : 0;
  } else { buyValue = 0; feeAmount = 0; }
  return { ticker: (row.ticker || "").trim().toUpperCase(), price, shares, buyValue, feeAmount, totalPaid: buyValue + feeAmount };
}

// Weight before/after per ticker given per-ticker buy (or signed trade) values
export function dilutionRows(holdings, buyByTicker, map, grandNow, newGrand, cash, newCash) {
  const rows = [...holdings.map(p => [p.ticker, holdingValue(p)]),
    ...(cash > 0.005 ? [["CASH", cash]] : [])]
    .map(([t, v]) => {
      const after = t === "CASH" ? newCash : v + (buyByTicker[t] || 0);
      return { t, before: grandNow ? v / grandNow * 100 : 0, after: newGrand ? after / newGrand * 100 : 0, isTarget: !!buyByTicker[t] };
    });
  for (const t in buyByTicker) if (!map[t] && t !== "CASH")
    rows.push({ t, before: 0, after: newGrand ? buyByTicker[t] / newGrand * 100 : 0, isTarget: true, isNew: true });
  return rows.sort((a, b) => b.after - a.after);
}

// Mode 1: new buys → resulting weights
export function simulateBuys(rows, holdings, cash) {
  const { map, total } = currentPositionValues(holdings, cash);
  const grandNow = total + cash;
  const buys = rows.map(computeBuyRow).filter(b => b.ticker && b.price > 0 && b.shares > 0 && b.buyValue > 0);
  if (!buys.length) return { empty: "Enter a ticker, price, and shares (or total paid)" };

  const buyByTicker = {};
  let totInvested = 0, totFee = 0, totPaid = 0;
  for (const b of buys) {
    buyByTicker[b.ticker] = (buyByTicker[b.ticker] || 0) + b.buyValue;
    totInvested += b.buyValue; totFee += b.feeAmount; totPaid += b.totalPaid;
  }
  const newCash = Math.max(0, cash - totPaid);
  const shortfall = Math.max(0, totPaid - cash);
  const newGrand = grandNow - totFee + shortfall;
  return {
    buyByTicker, totInvested, totFee, totPaid, cash, newCash, shortfall, grandNow, newGrand,
    dilution: dilutionRows(holdings, buyByTicker, map, grandNow, newGrand, cash, newCash),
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

  if (!targets.length) return { empty: "Enter a ticker, target %, and buy price" };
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
