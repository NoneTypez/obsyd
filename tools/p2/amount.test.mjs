// Unit test of the smart amount parser and planner (prototype/amount.js, pure functions).
import { createRequire } from "node:module";
import assert from "node:assert/strict";
const A = createRequire(import.meta.url)("../../prototype/amount.js");
const WORDS = ["all", "max", "\u0432\u0441\u0451", "\u0432\u0441\u0435"]; // all, max, and the two Russian words, escaped on purpose
const p = (s, o) => A.parse(s, Object.assign({ words: WORDS }, o));
const ok = (m) => console.log("ok  " + m);

// 1. every accepted form
assert.deepEqual(p("0.5"), { ok: true, kind: "exact", from: 0.5, to: null, decimals: 1 });
assert.equal(p("0,5").from, 0.5, "a comma is a decimal separator");
assert.equal(p("  12  ").kind, "exact", "spaces around are free");
assert.equal(p("25%").kind, "percent");
assert.equal(p("25 %").from, 25, "a space before % is free");
assert.equal(p("100%").ok, true, "100% is allowed");
assert.deepEqual(p("0.002 - 0.15"), { ok: true, kind: "range", from: 0.002, to: 0.15, decimals: 3 });
assert.equal(p("0.002-0.15").kind, "range", "no spaces");
assert.equal(p("0.002–0.15").kind, "range", "an en dash");
assert.equal(p("0.002 — 0.15").kind, "range", "an em dash");
assert.equal(p("0,002 - 0,15").to, 0.15, "commas in a range");
assert.deepEqual([p("10% - 30%").kind, p("10% - 30%").from, p("10% - 30%").to], ["range-percent", 10, 30]);
assert.equal(p("10-30%").ok, false, "a percent on one side only is mixed");
for (const w of ["all", "ALL", "max", "\u0432\u0441\u0451", "\u0412\u0421\u0415"]) { assert.equal(p(w).kind, "all", w + " means all"); }
ok("accepted forms");

// 2. every error, with its code
const err = (s, code, o) => { const r = p(s, o); assert.equal(r.ok, false, JSON.stringify(s) + " must fail"); assert.equal(r.error, code, JSON.stringify(s) + " -> " + r.error); };
err("", "empty"); err("   ", "empty");
err("abc", "syntax"); err("1..2", "syntax"); err("1 2", "syntax"); err("0.5 eth", "syntax"); err("-5", "syntax"); err("1-", "syntax"); err("1 - 2 - 3", "syntax"); err("%", "syntax"); err("5%%", "syntax"); err(".5", "syntax");
err("5 - 10%", "mixed"); err("5% - 10", "mixed");
err("0.15 - 0.002", "order"); err("5 - 5", "order"); err("30% - 10%", "order");
err("101%", "percent"); err("10% - 150%", "percent");
err("0", "zero"); err("0%", "zero"); err("0 - 5", "zero");
err("0.123456789", "decimals", { maxDecimals: 8 }); err("1 - 2.123", "decimals", { maxDecimals: 2 });
assert.equal(p("0.12345678", { maxDecimals: 8 }).ok, true, "exactly the token precision is fine");
ok("errors");

// 3. what a wallet gets
const opt = { seed: 1, maxDecimals: 8 };
assert.equal(A.amountFor(p("0.5"), 3, opt), 0.5, "exact");
assert.equal(A.amountFor(p("25%"), 4, opt), 1, "25% of 4");
assert.equal(A.amountFor(p("33%"), 1, opt), 0.33, "percent");
assert.equal(A.amountFor(p("all"), 3.25, Object.assign({ reserve: 0.002 }, opt)), 3.248, "all keeps the gas reserve");
assert.equal(A.amountFor(p("all"), 0.001, Object.assign({ reserve: 0.002 }, opt)), 0, "all never goes negative");
for (let i = 0; i < 200; i++) {
  const v = A.amountFor(p("0.002 - 0.15"), 5, { seed: 3, key: "w" + i, maxDecimals: 8 });
  assert.ok(v >= 0.002 && v <= 0.15, "range value " + v + " stays inside");
  assert.ok(Math.abs(Number(v.toFixed(3)) - v) < 1e-12, "range value is rounded to the finest decimals typed (3)");
  const q = A.amountFor(p("10% - 30%"), 5, { seed: 3, key: "w" + i, maxDecimals: 8 });
  assert.ok(q >= 0.5 && q <= 1.5, "percent range value " + q + " stays inside 10%..30% of 5");
}
assert.ok(A.amountFor(p("1 - 2"), 9, { seed: 3, key: "w1", maxDecimals: 8 }).toString().split(".")[1]?.length <= 3, "at least three decimals, at most what was typed or three");
ok("amounts");

// 4. random but reproducible; reroll changes them
const rows = Array.from({ length: 100 }, (_, i) => ({ id: "w" + i, balance: 10 }));
const run = (seed) => A.plan(p("0.002 - 0.15"), rows, { seed, maxDecimals: 8 }).map((x) => x.amount);
assert.deepEqual(run(1), run(1), "the same seed gives the same amounts");
assert.notDeepEqual(run(1), run(2), "another seed gives other amounts");
assert.ok(new Set(run(1)).size > 60, "100 wallets get mostly different amounts");
const mean = run(1).reduce((s, x) => s + x, 0) / 100;
assert.ok(mean > 0.05 && mean < 0.1, "the mean is near the middle of the range, got " + mean);
assert.equal(A.random(1, "a"), A.random(1, "a")); assert.notEqual(A.random(1, "a"), A.random(1, "b"));
ok("random and reproducible");

// 5. plan statuses and totals
const pl = A.plan(p("5"), [{ id: "a", balance: 10 }, { id: "b", balance: 3 }, { id: "c", balance: 5 }], { seed: 1, maxDecimals: 8 });
assert.deepEqual(pl.map((x) => x.status), ["ok", "low", "ok"], "a wallet that cannot cover the amount is low");
assert.equal(A.total(pl), 10, "the total counts only the wallets that can pay");
const native = A.plan(p("5"), [{ id: "a", balance: 5 }], { seed: 1, maxDecimals: 8, reserve: 0.002 });
assert.equal(native[0].status, "low", "a native token needs the gas reserve on top");
assert.equal(A.plan(p("all"), [{ id: "a", balance: 5 }], { seed: 1, maxDecimals: 8, reserve: 0.002 })[0].status, "ok", "all fits by construction");
assert.equal(A.plan(p("all"), [{ id: "a", balance: 0 }], { seed: 1 })[0].status, "zero", "nothing to send is zero");
ok("plan and total");

console.log("amount tests passed");
