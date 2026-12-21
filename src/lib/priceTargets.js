// ---------- Buy / sell prices on the Watchlist (pure) ----------
// { <quote symbol>: { buy?, sell? } } in the asset's own currency, shared by all portfolios.

/** How far the price has to move to reach a target. side "buy": reached at or below it; "sell": at or above. */
export function targetStatus(side, target, price) {
  if (!(target > 0) || !(price > 0)) return null;
  const hit = side === "buy" ? price <= target : price >= target;
  return { hit, pct: (target / price - 1) * 100 };
}

/** New map with one price set (null, 0 or "" clears it; a symbol with none left is dropped). */
export function setPriceTarget(all, symbol, side, value) {
  const { [symbol]: cur = {}, ...rest } = all;
  const { [side]: _, ...other } = cur;
  const next = +value > 0 ? { ...other, [side]: +value } : other;
  return Object.keys(next).length ? { ...rest, [symbol]: next } : rest;
}
