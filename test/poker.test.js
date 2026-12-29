import { test } from "node:test";
import assert from "node:assert/strict";
import { cardName, dealCards, JOKER, RANKS } from "../src/lib/poker.js";
import { cardArt, CARD_STYLES, cardStyle } from "../src/lib/cardArt.js";
import { chipRails } from "../src/lib/chipTray.js";

const h = (ticker, assetType, value) => ({ ticker, symbol: ticker, assetType, cost: value, curValue: value, hasCur: true });

test("poker: the suit is the asset type and the rank the size within it", () => {
  const list = [h("SMALL", "stock", 10), h("BIG", "stock", 90), h("VOO", "etf", 5), h("BTC", "crypto", 7), h("K-USA", "fund", 3), h("OLD", undefined, 50)];
  const cards = dealCards(list);
  assert.deepEqual(cards.get("BIG"), { suit: "s", rank: "A" });
  assert.deepEqual(cards.get("OLD"), { suit: "s", rank: "K" }); // no type counts as a stock
  assert.deepEqual(cards.get("SMALL"), { suit: "s", rank: "Q" });
  assert.deepEqual(["VOO", "BTC", "K-USA"].map(t => cards.get(t)), ["h", "d", "c"].map(suit => ({ suit, rank: "A" })));
  assert.equal(list[0].ticker, "SMALL"); // the input keeps its order
});

test("poker: a holding without a price counts with its cost, and equal ones go by name", () => {
  const cards = dealCards([h("B", "etf", 5), h("A", "etf", 5), { ticker: "C", symbol: "C", assetType: "etf", cost: 9, curValue: null, hasCur: false }]);
  assert.deepEqual(["C", "A", "B"].map(t => cards.get(t).rank), ["A", "K", "Q"]);
});

test("poker: past the two of a suit come jokers", () => {
  const cards = dealCards(Array.from({ length: 15 }, (_, i) => h("T" + String(i).padStart(2, "0"), "stock", 100 - i)));
  assert.deepEqual([...cards.values()].map(c => c.rank), [...RANKS, JOKER, JOKER]);
});

test("poker: long names take two lines and lose nothing", () => {
  assert.deepEqual(cardName("K-USA"), ["K-USA"]);
  assert.deepEqual(cardName("SCB SEMI-UH(A)"), ["SCB SEMI-", "UH(A)"]);
  for (const t of ["KKP US500-UH-E", "SCBS&P500(A)", "ABCDEFGHIJKLMNOP", "K-USXNDQ-A(A)"]) {
    const lines = cardName(t);
    assert.equal(lines.length, 2);
    assert.equal(lines.join("").replaceAll(" ", ""), t.replaceAll(" ", ""));
  }
});

test("poker: every style draws every card", () => {
  assert.equal(CARD_STYLES.length, 8);
  assert.equal(new Set(CARD_STYLES.map(s => s.id)).size, 8);
  for (const s of CARD_STYLES) for (const suit of "shdc") for (const rank of [...RANKS, JOKER])
    assert.doesNotMatch(cardArt(s, suit, rank), /undefined|NaN/, `${s.id} ${rank}${suit}`);
  assert.equal(cardStyle("gone").id, "deco");
});

test("chip tray: 100 chips in all, and every rail has the same room", () => {
  const slices = [["A", 40.4], ["B", 33.3], ["C", 26], ["D", 0.3]].map(([name, pct]) => ({ name, pct }));
  const { room, rails } = chipRails(slices, null);
  assert.equal([...rails.values()].reduce((s, r) => s + r.chips, 0), 100);
  assert.equal(room, 41); // the fullest rail, A, got the chip left over
  assert.equal(rails.get("D").chips, 0);
  assert.equal(chipRails([{ name: "A", pct: 12 }], null).room, 20);
});

test("chip tray: chips still to buy go up to the target, also for what isn't held", () => {
  const { room, rails } = chipRails([{ name: "A", pct: 70 }, { name: "B", pct: 30 }], { A: 50, B: 32.5, NEW: 17.5, OFF: 0 });
  assert.deepEqual(rails.get("A"), { chips: 70, buy: 0, target: 50 }); // above its target: nothing to buy
  assert.deepEqual(rails.get("B"), { chips: 30, buy: 3, target: 32.5 });
  assert.deepEqual(rails.get("NEW"), { chips: 0, buy: 18, target: 17.5 });
  assert.equal(rails.has("OFF"), false);
  assert.equal(room, 70);
});
