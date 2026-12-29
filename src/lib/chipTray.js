// The allocation as a dealer's chip tray (Poker extra, components/ChipTray.jsx): how many chips are in each rail. Pure.
import { wholeShares } from "./vending.js";

/** The cash chips are black and gold, as on the table; the yellow of the chart is also a holding's color. */
export const CASH_CHIP = "#2B2B31";
const MIN_RAIL = 20; // a rail has room for at least this many chips, so a single small holding doesn't look full

/**
 * 1 chip = 1% of the total. slices: [{ name, pct }] · targets: { name: % } or null.
 * → { room: chips a rail holds (the same for all, so the rails compare), rails: Map(name → { chips, buy, target }) }
 * buy: places still empty up to the target. A share too small for a chip has 0 chips; the rail then shows a sliver.
 */
export function chipRails(slices, targets) {
  const n = wholeShares(slices.map(s => s.pct)), rails = new Map();
  slices.forEach((s, i) => rails.set(s.name, { chips: n[i], buy: 0, target: null }));
  for (const [name, t] of Object.entries(targets || {})) {
    if (!(t > 0)) continue;
    const r = rails.get(name) || { chips: 0, buy: 0 };
    rails.set(name, { ...r, target: t, buy: Math.max(0, Math.round(t) - r.chips) });
  }
  const room = Math.max(MIN_RAIL, ...[...rails.values()].map(r => Math.max(r.chips + r.buy, Math.ceil(r.target || 0))));
  return { room, rails };
}
