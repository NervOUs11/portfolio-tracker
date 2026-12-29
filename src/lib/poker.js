// The cards of the Poker extra (components/PokerTable.jsx): which holding is which card. Pure; the drawings are in cardArt.js.
import { holdingValue } from "./portfolio.js";

/** Suit of each asset type: spades, hearts, diamonds, clubs. */
export const SUIT_OF = { stock: "s", etf: "h", crypto: "d", fund: "c" };
export const RANKS = ["A", "K", "Q", "J", "10", "9", "8", "7", "6", "5", "4", "3", "2"];
export const JOKER = "joker";
export const BOARD = 5; // cards in the middle of the table; the rest of a page is the hand

/** The card of every holding → Map(symbol → { suit, rank }). In each suit the largest is the ace; past the two the rest are jokers. */
export function dealCards(holdings) {
  const out = new Map(), count = {};
  const bySize = [...holdings].sort((a, b) => holdingValue(b) - holdingValue(a) || a.ticker.localeCompare(b.ticker));
  for (const p of bySize) {
    const suit = SUIT_OF[p.assetType] || "s", i = count[suit] = (count[suit] ?? -1) + 1;
    out.set(p.symbol, { suit, rank: RANKS[i] || JOKER });
  }
  return out;
}

/** A name as one line, or two when it is long: broken after "-", before "." or at a space where the halves are most even. */
export function cardName(ticker) {
  const t = String(ticker).trim();
  if (t.length <= 9) return [t];
  let best = Math.ceil(t.length / 2), off = Infinity;
  for (let i = 2; i <= t.length - 2; i++) {
    const d = Math.abs(i - t.length / 2);
    if ((/[-\s]/.test(t[i - 1]) || /[.\s(]/.test(t[i])) && d < off && d <= t.length / 4 + 1) { best = i; off = d; }
  }
  return [t.slice(0, best).trim(), t.slice(best).trim()];
}
