/* Smart amount: one text field that holds an exact amount, a percent, a range or "all".
   Pure functions, no DOM and no language: the words that mean "all" come from the caller (the message catalog).
   The same file runs in the prototype (window.OBSYD.amount) and in the node unit test (tools/p2/amount.test.mjs).

   Syntax (a number may use a dot or a comma; spaces are free; the dash is -, an en dash or an em dash):
     0.5            exact amount of the token
     25%            percent of the balance of that token at the source
     0.002 - 0.15   range: every wallet gets its own random amount in it
     10% - 30%      range of percents, random per wallet
     all            the whole balance (minus the gas reserve of a native token)   */
(function (root) {
  var A = {};
  var NUM = "(\\d+(?:[.,]\\d+)?)";
  var DASH = "[-–—]";
  var escRe = function (s) { return String(s).replace(/[.*+?^${}()|[\]\\]/g, "\\$&"); };

  /* the one regular expression; groups: 1 = the word for "all", 2 = from, 3 = % after from, 4 = to, 5 = % after to */
  A.regex = function (words) {
    var w = (words && words.length ? words : ["all"]).map(escRe).join("|");
    return new RegExp("^\\s*(?:(" + w + ")|" + NUM + "\\s*(%)?\\s*(?:" + DASH + "\\s*" + NUM + "\\s*(%)?)?)\\s*$", "i");
  };

  var decimalsOf = function (s) { var m = /[.,](\d+)$/.exec(s); return m ? m[1].length : 0; };
  var toNum = function (s) { return Number(String(s).replace(",", ".")); };
  var round = function (x, d) { return Number(x.toFixed(d)); };
  var floorTo = function (x, d) { var k = Math.pow(10, d); return Math.floor(x * k + 1e-9) / k; };

  /* parse(text, { words: ["all", ...], maxDecimals: 8 }) -> { ok, kind, from, to, decimals } or { ok: false, error }
     kind: exact | percent | range | range-percent | all; from and to are token amounts, or percents for the percent kinds
     error: empty | syntax | mixed | order | percent | zero | decimals */
  A.parse = function (text, opt) {
    opt = opt || {};
    var maxDec = opt.maxDecimals == null ? 8 : opt.maxDecimals;
    var s = String(text == null ? "" : text);
    if (!s.trim()) { return { ok: false, error: "empty" }; }
    var m = A.regex(opt.words).exec(s);
    if (!m) { return { ok: false, error: "syntax" }; }
    if (m[1]) { return { ok: true, kind: "all" }; }
    var range = m[4] !== undefined, p1 = !!m[3], p2 = !!m[5];
    if (range && p1 !== p2) { return { ok: false, error: "mixed" }; }
    var from = toNum(m[2]), to = range ? toNum(m[4]) : null, pct = p1;
    if (decimalsOf(m[2]) > maxDec || (range && decimalsOf(m[4]) > maxDec)) { return { ok: false, error: "decimals" }; }
    if (!(from > 0) || (range && !(to > 0))) { return { ok: false, error: "zero" }; }
    if (pct && (from > 100 || (range && to > 100))) { return { ok: false, error: "percent" }; }
    if (range && from >= to) { return { ok: false, error: "order" }; }
    return { ok: true, kind: range ? (pct ? "range-percent" : "range") : (pct ? "percent" : "exact"), from: from, to: range ? to : null, decimals: Math.max(decimalsOf(m[2]), range ? decimalsOf(m[4]) : 0) };
  };

  /* a deterministic number in [0, 1) for a seed and a key (FNV-1a hash, then one mulberry32 step): the same URL gives the same amounts */
  A.random = function (seed, key) {
    var h = 2166136261, str = String(seed) + ":" + String(key);
    for (var i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
    h = (h + 0x6D2B79F5) | 0;
    var t = Math.imul(h ^ (h >>> 15), 1 | h);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  /* the amount for one wallet: balance is what the source holds of the token; opt: { seed, key, maxDecimals, reserve } */
  A.amountFor = function (p, balance, opt) {
    opt = opt || {};
    var maxDec = opt.maxDecimals == null ? 8 : opt.maxDecimals, shown = Math.min(maxDec, 6), r = A.random(opt.seed == null ? 0 : opt.seed, opt.key == null ? "" : opt.key);
    if (p.kind === "exact") { return p.from; }
    if (p.kind === "percent") { return floorTo(balance * p.from / 100, shown); }
    if (p.kind === "all") { return floorTo(Math.max(0, balance - (opt.reserve || 0)), shown); }
    if (p.kind === "range") { return round(p.from + (p.to - p.from) * r, Math.min(maxDec, Math.max(3, p.decimals))); }
    return floorTo(balance * (p.from + (p.to - p.from) * r) / 100, shown);
  };

  /* plan(parsed, rows, opt): rows = [{ id, balance }]; opt as for amountFor plus reserve (kept for gas on a native token).
     Every row gets { id, amount, status }: ok, or low when the source cannot cover it (amount + reserve > balance), or zero when the amount rounds to nothing. */
  A.plan = function (p, rows, opt) {
    opt = opt || {};
    return rows.map(function (row) {
      var amount = A.amountFor(p, row.balance, Object.assign({}, opt, { key: row.id })), status = "ok";
      if (!(amount > 0)) { status = "zero"; } else if (amount + (p.kind === "all" ? 0 : (opt.reserve || 0)) > row.balance + 1e-12) { status = "low"; }
      return { id: row.id, amount: amount, status: status };
    });
  };

  A.total = function (plan) { return plan.reduce(function (s, x) { return x.status === "ok" ? s + x.amount : s; }, 0); };

  if (typeof module !== "undefined" && module.exports) { module.exports = A; }
  else { var O = (root.OBSYD = root.OBSYD || { screens: {}, overlays: {} }); O.amount = A; }
})(typeof window !== "undefined" ? window : globalThis);
