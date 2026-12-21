import test from "node:test";
import assert from "node:assert/strict";
import { balanceTargets } from "../src/lib/targets.js";

const W = { A: 60, B: 30, C: 10, X: 0 }, start = { A: "60", B: "30", C: "10", X: "" };
const total = v => Math.round(Object.values(v).reduce((s, x) => s + (+x || 0), 0) * 10) / 10;

test("the other rows share the rest in proportion; rows without a target stay empty", () => {
  const r = balanceTargets({ ...start, A: "20" }, W, ["A"], "A");
  assert.deepEqual(r.values, { A: "20", B: "60", C: "20", X: "" });
});

test("rows edited earlier stay put until nothing else can move", () => {
  const two = balanceTargets({ A: "20", B: "50", C: "20", X: "" }, W, ["A", "B"], "B");
  assert.deepEqual(two.values, { A: "20", B: "50", C: "30", X: "" });
  const three = balanceTargets({ ...two.values, C: "40" }, W, ["A", "B", "C"], "C");
  assert.deepEqual(three, { values: { A: "10", B: "50", C: "40", X: "" }, locked: ["B", "C"] });
});

test("a row that had no target can get one; retyping does not lose the proportions", () => {
  assert.deepEqual(balanceTargets({ ...start, X: "10" }, W, ["X"], "X").values, { A: "54", B: "27", C: "9", X: "10" });
  const full = balanceTargets({ ...start, A: "100" }, W, ["A"], "A").values;
  assert.deepEqual(full, { A: "100", B: "", C: "", X: "" });
  assert.deepEqual(balanceTargets({ ...full, A: "60" }, W, ["A"], "A").values, start);
});

test("the total is always exactly 100, unless the locked rows alone are over it", () => {
  for (const v of ["0", "", "0.1", "33.3", "66.7", "99.9"]) {
    assert.equal(total(balanceTargets({ A: v, B: "", C: "", D: "" }, { A: 1, B: 1, C: 1, D: 1 }, ["A"], "A").values), 100);
  }
  assert.equal(total(balanceTargets({ ...start, A: "120" }, W, ["A"], "A").values), 120);
});

test("unlocking a row lets it move again; a single row is left alone", () => {
  assert.deepEqual(balanceTargets({ A: "20", B: "50", C: "30", X: "" }, W, ["B"], "A").values, { A: "42.9", B: "50", C: "7.1", X: "" });
  assert.deepEqual(balanceTargets({ A: "40" }, { A: 1 }, ["A"], "A").values, { A: "40" });
});
