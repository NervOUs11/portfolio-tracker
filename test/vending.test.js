import { test } from "node:test";
import assert from "node:assert/strict";
import { fridgeStock, wholeShares, cleanPack, PACKS, SHAPES, mergePacks, packColors, packLabel, returnPct, machinePage, stock } from "../src/lib/vending.js";
import { cashRows, shareText } from "../src/lib/wallet.js";

const h = (ticker, assetType, cost, curValue) =>
  ({ ticker, symbol: ticker, assetType, cost, curValue, hasCur: curValue != null });
const LIST = [h("AAA", "stock", 100, 150), h("CCC", "etf", 100, 90), h("BBB", "stock", 400, null)];
const names = l => l.map(p => p.ticker).join(" ");

test("vending: sorting puts holdings without the figure last and leaves the input alone", () => {
  assert.equal(names(stock(LIST, "all", "value")), "BBB AAA CCC"); // no price: its cost counts, as in the totals
  assert.equal(names(stock(LIST, "all", "return")), "AAA CCC BBB");
  assert.equal(names(stock(LIST, "all", "name")), "AAA BBB CCC");
  assert.equal(names(stock(LIST, "stock", "name")), "AAA BBB");
  assert.equal(names(LIST), "AAA CCC BBB");
});

test("vending: return needs a price and a cost", () => {
  assert.equal(returnPct(LIST[0]), 50);
  assert.equal(returnPct(LIST[2]), null);
  assert.equal(returnPct(h("FREE", "stock", 0, 10)), null);
});

test("vending: a page is always 12 slots, and every holding is on exactly one page", () => {
  const many = Array.from({ length: 27 }, (_, i) => h("T" + i, "stock", 1, 1));
  const seen = [0, 1, 2].flatMap(n => machinePage(many, n).slots.filter(Boolean));
  assert.deepEqual(seen, many);
  assert.equal(machinePage(many, 0).pages, 3);
  assert.equal(machinePage(many, 9).page, 2);
  const none = machinePage([], 0);
  assert.equal(none.pages, 1);
  assert.deepEqual(none.slots, Array(12).fill(null));
});

test("vending: long tickers break into up to three lines and stay complete", () => {
  assert.deepEqual(packLabel("NVDA", 44).lines, ["NVDA"]);
  assert.deepEqual(packLabel("K-USA-A(A)", 46).lines, ["K-USA-", "A(A)"]);
  assert.deepEqual(packLabel("KKP US500-UH-E", 46).lines, ["KKP", "US500-", "UH-E"]);
  assert.deepEqual(packLabel("KKP NDQ100-UH-E", 46).lines, ["KKP", "NDQ100-", "UH-E"]);
  assert.deepEqual(packLabel("E1VFVN3001.BK", 44).lines, ["E1VFVN30", "01", ".BK"]);
  assert.equal(packLabel("ABCDEFGHIJ", 46).lines.join(""), "ABCDEFGHIJ");
  assert.ok(packLabel("K-USA-A(A)", 46).size < packLabel("TSM", 44).size);
});

test("vending: pack colours only repeat once all are used, whatever the order", () => {
  const t = Array.from({ length: 12 }, (_, i) => "T" + i);
  assert.equal(new Set(packColors(t).values()).size, 12);
  assert.deepEqual(packColors(t).get("T3"), packColors(t.slice().reverse()).get("T3"));
  assert.equal(packColors([...t, "X", "Y"]).size, 14);
});

test("change tray: a coin per currency with a balance, and the share in words", () => {
  assert.deepEqual(cashRows({ THB: 100, USD: 0, EUR: 0.004, JPY: -20 }), [["THB", 100], ["JPY", -20]]);
  assert.deepEqual(cashRows(null), []);
  assert.equal(shareText({ THB: 50, USD: 33.333 }), "50% of the THB · 33.33% of the USD");
  assert.equal(shareText(null), "");
});

test("packs: only valid parts of a look are kept", () => {
  assert.deepEqual(cleanPack({ can: "#ff8800", label: "red", ink: "url(x)", text: "  My   can", pattern: "dots", shape: "constructor", x: 1 }),
    { can: "#FF8800", text: "My can", pattern: "dots" });
  assert.equal(cleanPack({ text: "  ", pattern: "toString" }), null);
  assert.equal(cleanPack(null), null);
  assert.equal([...cleanPack({ text: "🍎".repeat(30) }).text].length, 16);
});

test("packs: saving one ticker leaves the others, null takes one away", () => {
  const a = mergePacks({}, { aapl: { text: "🍎" }, VOO: { pattern: "waves" } });
  assert.deepEqual(a, { AAPL: { text: "🍎" }, VOO: { pattern: "waves" } });
  assert.deepEqual(mergePacks(a, { AAPL: null, BTC: { shape: "fund" } }), { VOO: { pattern: "waves" }, BTC: { shape: "fund" } });
  assert.deepEqual(mergePacks(null, "nonsense"), {});
});

test("packs: emoji on a label are never cut", () => {
  assert.deepEqual(packLabel("👨‍👩‍👧‍👦", 44).lines, ["👨‍👩‍👧‍👦"]);
  assert.ok(packLabel("🍎", 44).size > packLabel("AAPL", 44).size);
});

test("packs: every shape is offered once and can be saved", () => {
  assert.deepEqual(SHAPES.map(([k]) => k).sort(), Object.keys(PACKS).sort());
  for (const [k] of SHAPES) assert.deepEqual(cleanPack({ shape: k }), { shape: k });
});

test("fridge: shares become 100 whole packs", () => {
  assert.deepEqual(wholeShares([33.4, 33.3, 33.3]), [34, 33, 33]);
  assert.equal(wholeShares([93.1, ...Array(14).fill(6.9 / 14)]).reduce((a, b) => a + b), 100);
  const { shelf, door } = fridgeStock([{ name: "A", pct: 60 }, { name: "B", pct: 40 }], null);
  assert.equal(shelf.length, 100);
  assert.equal(shelf.filter(s => s.name === "A" && !s.ghost).length, 60);
  assert.deepEqual(door, []);
});

test("fridge: with targets the shelves hold the targets and the door the rest", () => {
  const { shelf, door } = fridgeStock([{ name: "A", pct: 60 }, { name: "B", pct: 30 }, { name: "C", pct: 10 }], { A: 50, B: 45, D: 5 });
  const n = (k, ghost) => shelf.filter(s => s.name === k && s.ghost === ghost).length;
  assert.equal(shelf.length, 100);
  assert.deepEqual([n("A", false), n("B", false), n("B", true), n("D", true)], [50, 30, 15, 5]);
  assert.equal(door.join(""), "A".repeat(10) + "C".repeat(10));
});
