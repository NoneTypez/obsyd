/* OBSYD brand marks: the symbol (two interlaced ribbons) and the wordmark (letters drawn as paths on one grid).
   One source of geometry: this file builds inline SVG for the prototype, and tools/p2/brand.mjs writes the same markup to prototype/assets/brand/*.svg.
   No raster, no base64, no <text>, no font. Brand colours live only here (steel blues), the application colour tokens are untouched. */
(function (root) {
  var B = {};
  var STEEL = { light: "var(--brand-steel-light)", mid: "var(--brand-steel-mid)", deep: "var(--brand-steel-deep)" };
  /* a stop colour is written as a style so an inline mark follows the tokens; the files written by tools/p2/brand.mjs get the resolved value */
  var stop = function (offset, colour, opacity) { return '<stop offset="' + offset + '" style="stop-color:' + colour + '"' + (opacity == null ? "" : ' stop-opacity="' + opacity + '"') + "/>"; };
  var f2 = function (x) { return Number(x.toFixed(2)); };

  /* ---------- symbol: ribbons are centre lines with a width; a weave is a list of crossings, each says which ribbon is over ---------- */
  var VB = 64;
  function polar(cx, cy, fn, steps) {
    var d = "";
    for (var i = 0; i <= steps; i++) {
      var th = (i / steps) * Math.PI * 2, r = fn(th);
      d += (i ? "L" : "M") + f2(cx + r * Math.cos(th)) + " " + f2(cy + r * Math.sin(th));
    }
    return d + "Z";
  }
  /* a circular two-strand braid with n crossings (n even): the strands swap between the outer and the inner track */
  function braid(n, r0, amp, phase) {
    var k = n / 2, strands = [1, -1].map(function (s) { return polar(32, 32, function (th) { return r0 + s * amp * Math.sin(k * (th - phase)); }, 144); }), cross = [];
    for (var i = 0; i < n; i++) { var th = phase + (2 * Math.PI * i) / n; cross.push({ x: f2(32 + r0 * Math.cos(th)), y: f2(32 + r0 * Math.sin(th)), over: i % 2 }); }
    return { w: 8, strands: strands, cross: cross, cr: n === 2 ? 15 : 12 };
  }
  /* two rounded-square rings linked side by side */
  function ringPath(x, y, w, h, r) {
    return "M" + f2(x + r) + " " + y + "H" + f2(x + w - r) + "A" + r + " " + r + " 0 0 1 " + f2(x + w) + " " + f2(y + r) + "V" + f2(y + h - r) + "A" + r + " " + r + " 0 0 1 " + f2(x + w - r) + " " + f2(y + h) + "H" + f2(x + r) + "A" + r + " " + r + " 0 0 1 " + x + " " + f2(y + h - r) + "V" + f2(y + r) + "A" + r + " " + r + " 0 0 1 " + f2(x + r) + " " + y + "Z";
  }
  var SYMBOLS = {
    a: braid(2, 17, 8.5, Math.PI / 2),
    b: braid(4, 19, 7, Math.PI / 4),
    c: { w: 8, cr: 11, strands: [ringPath(9, 18, 30, 28, 11), ringPath(25, 18, 30, 28, 11)], cross: [{ x: 32, y: 19.5, over: 0 }, { x: 32, y: 44.5, over: 1 }] }
  };
  B.symbolIds = ["a", "b", "c"];
  B.symbolNames = { a: "Twist", b: "Braid", c: "Linked" };

  var seq = 0;
  /* symbol(variant, { size, mono, id, title }): inline SVG. mono paints with currentColor. id makes the markup deterministic (for files). */
  B.symbol = function (v, o) {
    o = o || {};
    var S = SYMBOLS[v] || SYMBOLS.a, id = o.id || "bm" + ++seq, mono = !!o.mono, ink = o.ink || "currentColor", g = 2.4, cr = S.cr || 11, size = o.size;
    var defs = mono ? "" : '<linearGradient id="' + id + 'g" gradientUnits="userSpaceOnUse" x1="10" y1="6" x2="54" y2="58">' + stop(0, STEEL.light) + stop(0.55, STEEL.mid) + stop(1, STEEL.deep) + '</linearGradient>' +
      '<linearGradient id="' + id + 'h" gradientUnits="userSpaceOnUse" x1="10" y1="6" x2="54" y2="58">' + stop(0, "white", 0.55) + stop(1, "white", 0) + '</linearGradient>';
    S.cross.forEach(function (c, i) { defs += '<clipPath id="' + id + "c" + i + '"><circle cx="' + c.x + '" cy="' + c.y + '" r="' + cr + '"/></clipPath>'; });
    /* a ribbon is cut where the other one passes over it: the gap is a real hole, so the background stays transparent */
    S.strands.forEach(function (d, k) {
      var cuts = "";
      S.cross.forEach(function (c, i) { if (c.over !== k) { cuts += '<g clip-path="url(#' + id + "c" + i + ')"><path d="' + S.strands[c.over] + '" fill="none" stroke="black" stroke-width="' + f2(S.w + 2 * g) + '" stroke-linejoin="round"/></g>'; } });
      defs += '<mask id="' + id + "m" + k + '" maskUnits="userSpaceOnUse" x="0" y="0" width="64" height="64"><rect width="64" height="64" fill="white"/>' + cuts + "</mask>";
    });
    var body = "";
    S.strands.forEach(function (d, k) {
      var paint = mono ? ink : "url(#" + id + "g)";
      body += '<g mask="url(#' + id + "m" + k + ')"><path d="' + d + '" fill="none" stroke="' + paint + '" stroke-width="' + S.w + '" stroke-linejoin="round" stroke-linecap="round"/>' +
        (mono ? "" : '<path d="' + d + '" fill="none" stroke="url(#' + id + 'h)" stroke-width="' + f2(S.w * 0.3) + '" stroke-linejoin="round" stroke-linecap="round" opacity="0.7"/>') + "</g>";
    });
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"' + (size ? ' width="' + size + '" height="' + size + '"' : "") + (o.title ? ' role="img" aria-label="' + o.title + '"' : ' aria-hidden="true"') + ' fill="none">' + (o.title ? "<title>" + o.title + "</title>" : "") + "<defs>" + defs + "</defs>" + body + "</svg>";
  };

  /* ---------- wordmark: five letters, each its own path on one grid (cap height 36, stroke 3.2) ---------- */
  var LETTERS = {
    1: { /* monoline, round terminals */
      O: { w: 40, d: "M16 2H26A14 14 0 0 1 40 16V24A14 14 0 0 1 26 38H16A14 14 0 0 1 2 24V16A14 14 0 0 1 16 2Z" },
      B: { w: 25, d: "M2 2V38M2 2H14A8 8 0 0 1 14 20H2M2 20H15A9 9 0 0 1 15 38H2" },
      S: { w: 24, d: "M22 4H12A8 8 0 0 0 12 20H14A9 9 0 0 1 14 38H2" },
      Y: { w: 28, d: "M2 2L14 21L26 2M14 21V38" },
      D: { w: 34, d: "M2 2V38M2 2H14A18 18 0 0 1 14 38H2" }
    },
    2: { /* monoline, flat terminals, cut corners */
      O: { w: 40, d: "M11 2H31L40 11V29L31 38H11L2 29V11Z" },
      B: { w: 25, d: "M2 2V38M2 2H15L22 9V13L15 20H2M2 20H16L24 28V30L16 38H2" },
      S: { w: 24, d: "M22 2H10L2 10V12L10 20H14L22 28V30L14 38H2" },
      Y: { w: 28, d: "M2 2L14 21L26 2M14 21V38" },
      D: { w: 34, d: "M2 2V38M2 2H17L32 17V23L17 38H2" }
    }
  };
  B.wordmarkIds = ["1", "2"];
  var GAP = 8, SW = 3.2, WORD = ["O", "B", "S", "Y", "D"];
  /* wordmark(variant, { width, mono, id, title }) */
  B.wordmark = function (v, o) {
    o = o || {};
    var L = LETTERS[v] || LETTERS[1], id = o.id || "bw" + ++seq, x = 0, paths = "", round = String(v) === "1";
    WORD.forEach(function (ch, i) { paths += '<path d="' + L[ch].d + '" transform="translate(' + f2(x) + ' 0)"/>'; x += L[ch].w + GAP; });
    var total = x - GAP + 2, h = 40, paint = o.mono ? (o.ink || "currentColor") : "url(#" + id + "g)";
    var defs = o.mono ? "" : '<defs><linearGradient id="' + id + 'g" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="' + f2(total) + '" y2="0">' + stop(0, STEEL.light) + stop(1, STEEL.mid) + '</linearGradient></defs>';
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + f2(total) + " " + h + '"' + (o.width ? ' width="' + o.width + '" height="' + f2(o.width * h / total) + '"' : "") + (o.title ? ' role="img" aria-label="' + o.title + '"' : ' aria-hidden="true"') + ' fill="none">' + (o.title ? "<title>" + o.title + "</title>" : "") + defs +
      '<g stroke="' + paint + '" stroke-width="' + SW + '" stroke-linecap="' + (round ? "round" : "butt") + '" stroke-linejoin="' + (round ? "round" : "miter") + '" fill="none">' + paths + "</g></svg>";
  };
  B.wordmarkRatio = function (v) { var L = LETTERS[v] || LETTERS[1], x = 0; WORD.forEach(function (ch) { x += L[ch].w + GAP; }); return (x - GAP + 2) / 40; };

  /* lockup(layout, { sv, wv, symbolSize, wordWidth, mono, title }): the symbol and the wordmark together */
  B.lockup = function (layout, o) {
    o = o || {};
    var vert = layout === "vertical", s = o.symbolSize || 40, w = o.wordWidth || 120;
    return '<span class="lockup lockup--' + (vert ? "vertical" : "horizontal") + '"' + (o.title ? ' role="img" aria-label="' + o.title + '"' : "") + ">" + B.symbol(o.sv || "a", { size: s, mono: o.mono }) + B.wordmark(o.wv || "1", { width: w, mono: o.mono }) + "</span>";
  };

  /* the files written to prototype/assets/brand (ids are fixed so the files are stable) */
  B.files = function () {
    var out = {};
    var INK = { "": null, "-on-dark": "var(--brand-ink-on-dark)", "-on-light": "var(--brand-ink-on-light)" };
    B.symbolIds.forEach(function (v) {
      out["obsyd-symbol-" + v + ".svg"] = B.symbol(v, { id: "s" + v, title: "OBSYD" });
      /* -mono paints with currentColor (inline use); the two ink files are ready to use as an image on a dark or a light ground */
      Object.keys(INK).forEach(function (k) { out["obsyd-symbol-" + v + "-mono" + k + ".svg"] = B.symbol(v, { id: "s" + v, mono: true, ink: INK[k], title: "OBSYD" }); });
    });
    B.wordmarkIds.forEach(function (v) {
      out["obsyd-wordmark-" + v + ".svg"] = B.wordmark(v, { id: "w" + v, title: "OBSYD" });
      Object.keys(INK).forEach(function (k) { out["obsyd-wordmark-" + v + "-mono" + k + ".svg"] = B.wordmark(v, { id: "w" + v, mono: true, ink: INK[k], title: "OBSYD" }); });
    });
    return out;
  };
  B.STEEL = STEEL;

  if (typeof module !== "undefined" && module.exports) { module.exports = B; }
  else { var O = (root.OBSYD = root.OBSYD || { screens: {}, overlays: {} }); O.brand = B; }
})(typeof window !== "undefined" ? window : globalThis);
